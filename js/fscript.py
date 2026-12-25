"""Local CapCrush preview generator for Node.js spawn (CEP Plugin).

Reads JSON payload from stdin, generates timeline-accurate WAV / VP8 WebM
previews in the OS temp directory, and outputs JSON result to stdout.

Required Modules:
- Standard Library ONLY (No FastAPI, no Pydantic, no external pip installs needed):
  * sys, os, json, hashlib, shutil, subprocess, tempfile, pathlib
- Optional Fallback Module:
  * imageio_ffmpeg (only used if 'ffmpeg' is not found in system PATH)
"""

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

# OS ke native temp folder mein cache store karega (Windows/Linux/macOS safe)
PREVIEW_DIR = Path(tempfile.gettempdir()) / "capcrush_previews"
PREVIEW_DIR.mkdir(parents=True, exist_ok=True)

_ALLOWED_MEDIA = {
    ".wav", ".mp3", ".aac", ".flac", ".m4a", ".wma", ".ogg",
    ".mp4", ".mov", ".mkv", ".mxf", ".avi", ".webm", ".mts", ".m2ts",
}


class PreviewError(Exception):
    """Custom exception for clean JSON error reporting to Node.js."""

    pass


def ffmpeg_binary() -> str:
    """Use the user's FFmpeg install, bundled plugin binary, or imageio-ffmpeg."""
    binary = os.getenv("CAPCRUSH_FFMPEG") or shutil.which("ffmpeg")

    if binary and Path(binary).is_file():
        return binary

    # Optional fallback agar system PATH mein ffmpeg na ho
    try:
        import imageio_ffmpeg  # Optional external package

        binary = imageio_ffmpeg.get_ffmpeg_exe()
        if Path(binary).is_file():
            return binary
    except (ImportError, OSError):
        pass

    raise PreviewError(
        "FFmpeg not found. Install FFmpeg and add its bin folder to PATH "
        "(or set CAPCRUSH_FFMPEG)."
    )


def validate_source(raw: str) -> Path:
    if not raw:
        raise PreviewError("No Premiere source media path was provided")

    source = Path(raw).expanduser().resolve()

    if not source.is_file():
        raise PreviewError(f"Media file does not exist: {source}")

    if source.suffix.lower() not in _ALLOWED_MEDIA:
        raise PreviewError(f"Unsupported source extension: {source.suffix}")

    return source


def validate_clips(clips: list) -> list:
    """Validate clip timing and source paths, then sort by timeline position."""
    validated = []

    for clip in clips:
        path_str = clip.get("path", "")
        start = float(clip.get("start", 0))
        end = float(clip.get("end", 0))
        in_point = float(clip.get("inPoint", 0))

        if start < 0 or end <= 0 or in_point < 0:
            raise PreviewError(f"Invalid negative/zero timing in clip: {path_str}")

        if end <= start:
            raise PreviewError(
                f"Invalid clip range: end ({end}) must be greater than start ({start}) for {path_str}"
            )

        source = validate_source(path_str)

        validated.append({
            "path": source,
            "start": start,
            "end": end,
            "inPoint": in_point,
            "duration": end - start,
        })

    validated.sort(key=lambda item: item["start"])
    return validated


def clip_cache_digest(clips: list, kind: str) -> str:
    """Cache key includes clip timing and source file modification details."""
    identity = []

    for clip in clips:
        source = clip["path"]
        stat = source.stat()

        identity.append({
            "path": str(source),
            "size": stat.st_size,
            "mtime": stat.st_mtime_ns,
            "start": clip["start"],
            "end": clip["end"],
            "inPoint": clip["inPoint"],
        })

    raw = json.dumps(
        {"kind": kind, "clips": identity, "version": "timeline-v1"},
        sort_keys=True,
    )

    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


def run_ffmpeg(command: list, temporary: Path, destination: Path, kind: str) -> Path:
    try:
        # Windows par CEP se spawn karte waqt console window popup rokne ke liye
        creationflags = 0
        if os.name == "nt":
            creationflags = subprocess.CREATE_NO_WINDOW

        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=900,
            creationflags=creationflags,
        )

        if result.returncode != 0:
            reason = (result.stderr or "Unknown media decoding error").strip()[-1200:]
            raise PreviewError(f"FFmpeg {kind} preview failed: {reason}")

        if not temporary.exists() or temporary.stat().st_size < 100:
            raise PreviewError(f"FFmpeg produced an empty {kind} preview")

        os.replace(str(temporary), str(destination))
        return destination

    except subprocess.TimeoutExpired:
        raise PreviewError(f"{kind.title()} conversion timed out after 15 minutes")

    finally:
        try:
            temporary.unlink(missing_ok=True)
        except OSError:
            pass


def prepare_file(ffmpeg: str, source: Path, kind: str) -> Path:
    """Legacy conversion for a single complete source file."""
    st = source.stat()
    identity = f"{source}|{st.st_size}|{st.st_mtime_ns}|{kind}|v2"
    digest = hashlib.sha256(identity.encode("utf-8")).hexdigest()[:32]

    suffix = "wav" if kind == "audio" else "webm"
    destination = PREVIEW_DIR / f"{digest}.{suffix}"

    if destination.exists() and destination.stat().st_size > 100:
        return destination

    temporary = PREVIEW_DIR / f"{digest}.partial.{suffix}"

    if kind == "audio":
        codec_args = [
            "-map", "0:a:0", "-vn",
            "-ac", "1", "-ar", "16000",
            "-c:a", "pcm_s16le", "-f", "wav",
        ]
    else:
        codec_args = [
            "-map", "0:v:0",
            "-vf", "scale=960:540:force_original_aspect_ratio=decrease:force_divisible_by=2",
            "-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "6",
            "-b:v", "900k", "-an", "-f", "webm",
        ]

    command = [
        ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(source),
    ] + codec_args + [str(temporary)]

    return run_ffmpeg(command, temporary, destination, kind)


def prepare_timeline_audio(ffmpeg: str, clips: list) -> Path:
    """Create one WAV with each audio clip placed at its Premiere timeline time."""
    digest = clip_cache_digest(clips, "timeline-audio")
    destination = PREVIEW_DIR / f"{digest}.wav"

    if destination.exists() and destination.stat().st_size > 100:
        return destination

    temporary = PREVIEW_DIR / f"{digest}.partial.wav"
    command = [
        ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-y"
    ]

    for clip in clips:
        command += ["-i", str(clip["path"])]

    filters = []
    audio_labels = []

    for index, clip in enumerate(clips):
        duration = clip["duration"]
        delay_ms = round(clip["start"] * 1000)

        label = f"a{index}"
        filters.append(
            f"[{index}:a:0]"
            f"atrim=start={clip['inPoint']}:duration={duration},"
            f"asetpts=PTS-STARTPTS,"
            f"aresample=16000,"
            f"aformat=sample_fmts=s16:channel_layouts=mono,"
            f"adelay={delay_ms}:all=1"
            f"[{label}]"
        )
        audio_labels.append(f"[{label}]")

    total_duration = max(clip["end"] for clip in clips)

    filters.append(
        "".join(audio_labels)
        + f"amix=inputs={len(clips)}:duration=longest:dropout_transition=0,"
        + f"atrim=duration={total_duration},"
        + "asetpts=PTS-STARTPTS[out]"
    )

    command += [
        "-filter_complex", ";".join(filters),
        "-map", "[out]",
        "-ar", "16000",
        "-ac", "1",
        "-c:a", "pcm_s16le",
        "-t", str(total_duration),
        "-f", "wav",
        str(temporary),
    ]

    return run_ffmpeg(command, temporary, destination, "timeline audio")


def prepare_timeline_video(ffmpeg: str, clips: list) -> Path:
    """Compose timeline clips over a black 960x540 canvas at their timeline times."""
    digest = clip_cache_digest(clips, "timeline-video")
    destination = PREVIEW_DIR / f"{digest}.webm"

    if destination.exists() and destination.stat().st_size > 100:
        return destination

    temporary = PREVIEW_DIR / f"{digest}.partial.webm"
    total_duration = max(clip["end"] for clip in clips)

    command = [
        ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi",
        "-i", f"color=c=black:s=960x540:r=30:d={total_duration}",
    ]

    for clip in clips:
        command += ["-i", str(clip["path"])]

    filters = []
    previous = "base"

    for index, clip in enumerate(clips):
        duration = clip["duration"]
        start = clip["start"]
        end = clip["end"]

        video_label = f"v{index}"
        output_label = f"mix{index}"

        filters.append(
            f"[{index + 1}:v:0]"
            f"trim=start={clip['inPoint']}:duration={duration},"
            f"setpts=PTS-STARTPTS+{start}/TB,"
            "scale=960:540:force_original_aspect_ratio=decrease,"
            "pad=960:540:(ow-iw)/2:(oh-ih)/2:black,"
            "fps=30,format=yuv420p"
            f"[{video_label}]"
        )

        filters.append(
            f"[{previous}][{video_label}]"
            f"overlay=0:0:eof_action=pass:shortest=0:"
            f"enable='between(t,{start},{end})'"
            f"[{output_label}]"
        )

        previous = output_label

    filters.append(f"[{previous}]format=yuv420p[out]")

    command += [
        "-filter_complex", ";".join(filters),
        "-map", "[out]",
        "-t", str(total_duration),
        "-an",
        "-c:v", "libvpx",
        "-deadline", "realtime",
        "-cpu-used", "6",
        "-b:v", "900k",
        "-f", "webm",
        str(temporary),
    ]

    return run_ffmpeg(command, temporary, destination, "timeline video")


def process_preview(payload: dict) -> dict:
    need_audio = bool(payload.get("needAudio", True))
    need_video = bool(payload.get("needVideo", False))

    if not need_audio and not need_video:
        raise PreviewError("Choose audio and/or video preview")

    ffmpeg = ffmpeg_binary()
    result = {
        "ok": True,
        "audioPath": "",
        "audioUrl": "",  # Direct file:/// URI for HTML5 <audio> src
        "videoPath": "",
        "videoUrl": "",  # Direct file:/// URI for HTML5 <video> src
    }

    audio_clips_raw = payload.get("audioClips") or []
    video_clips_raw = payload.get("videoClips") or []
    video_path_raw = payload.get("videoPath") or ""
    audio_path_raw = payload.get("audioPath") or ""

    if need_audio:
        if audio_clips_raw:
            audio_clips = validate_clips(audio_clips_raw)
            out_audio = prepare_timeline_audio(ffmpeg, audio_clips)
            result["audioPath"] = str(out_audio)
            result["audioUrl"] = out_audio.as_uri()
        else:
            audio_source = validate_source(audio_path_raw or video_path_raw)
            try:
                out_audio = prepare_file(ffmpeg, audio_source, "audio")
                result["audioPath"] = str(out_audio)
                result["audioUrl"] = out_audio.as_uri()
            except PreviewError as exc:
                if not need_video:
                    raise
                result["audioError"] = str(exc)

    if need_video:
        if video_clips_raw:
            video_clips = validate_clips(video_clips_raw)
            out_video = prepare_timeline_video(ffmpeg, video_clips)
            result["videoPath"] = str(out_video)
            result["videoUrl"] = out_video.as_uri()
        elif video_path_raw:
            video_source = validate_source(video_path_raw)
            out_video = prepare_file(ffmpeg, video_source, "video")
            result["videoPath"] = str(out_video)
            result["videoUrl"] = out_video.as_uri()

    return result


def main():
    try:
        # Node.js se stdin par JSON payload read karein
        raw_input = sys.stdin.read()
        if not raw_input.strip():
            raise PreviewError("Empty JSON payload received on stdin")

        payload = json.loads(raw_input)
        result = process_preview(payload)

        # Sirf clean JSON stdout par print karein (Node.js isay parse karega)
        print(json.dumps(result))
        sys.exit(0)

    except Exception as exc:
        # Error ko bhi structured JSON mein stdout par bhej kar exit code 1 dein
        error_payload = {"ok": False, "error": str(exc)}
        print(json.dumps(error_payload))
        sys.exit(1)


if __name__ == "__main__":
    main()