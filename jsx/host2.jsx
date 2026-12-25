#target premierepro

function ccProbeAddVideoTracks(count) {
    var seq = app.project && app.project.activeSequence;
    if (!seq) return "FAIL: No activeSequence";
    var before = seq.videoTracks.numTracks;
    var n = Math.max(0, parseInt(count, 10) || 0);
    if (n === 0) return "SUCCESS: 0 added";

    if (typeof addVideoTracks === "function") {
        try {
            var r = addVideoTracks(n);
            if (seq.videoTracks.numTracks >= before + n) return String(r);
        } catch (eHost) {}
    }

    if (typeof qe !== "undefined" && qe && qe.project && typeof qe.project.getActiveSequence === "function") {
        try {
            var qSeq = qe.project.getActiveSequence();
            if (qSeq && typeof qSeq.addTracks === "function") {
                qSeq.addTracks(n, 0);
            }
        } catch (eQe) {}
    }

    var after = seq.videoTracks.numTracks;
    return (after >= before + n)
        ? ("SUCCESS: added " + (after - before))
        : ("WARN: before=" + before + " after=" + after);
}

function ccProbeSetItemEnd(trackItem, endSec) {
    if (!trackItem) return false;
    if (typeof capCrushSetItemEnd === "function") {
        try {
            if (capCrushSetItemEnd(trackItem, endSec)) return true;
        } catch (eHost) {}
    }
    try {
        var endTime = new Time();
        endTime.seconds = Math.max(0, Number(endSec) || 0);
        trackItem.end = endTime;
        return true;
    } catch (e) {
        return false;
    }
}

function ccProbeFindItemAtTime(track, sec) {
    if (!track || !track.clips) return null;
    var target = Math.max(0, Number(sec) || 0);
    var best = null;
    for (var i = 0; i < track.clips.numItems; i++) {
        var clip = track.clips[i];
        if (!clip) continue;
        var s = (clip.start && typeof clip.start.seconds === "number") ? clip.start.seconds : 0;
        var e = (clip.end && typeof clip.end.seconds === "number") ? clip.end.seconds : 0;
        if (target >= s - 0.05 && target <= e + 0.05) {
            return clip;
        }
        if (Math.abs(s - target) < 0.25) {
            best = clip;
        }
    }
    return best;
}

function ccProbeImportMogrt(seq, mogrtFile, startSec, vTrackIndex, aTrackIndex, pLog) {
    var t = new Time();
    t.seconds = Math.max(0, Number(startSec) || 0);
    var ticks = String(t.ticks);
    var aIdx = (typeof aTrackIndex === "number") ? aTrackIndex : 0;

    if (typeof seq.importMGT === "function") {
        var clipMgt = seq.importMGT(mogrtFile.fsName, ticks, vTrackIndex, aIdx);
        if (clipMgt) {
            if (pLog) pLog("INFO", "S05_IMPORT_MOGT", "via seq.importMGT clip=" + clipMgt.name);
            return clipMgt;
        }
    }

    if (typeof seq.importMOGT === "function") {
        var clipMogrt = seq.importMOGT(mogrtFile.fsName, ticks, vTrackIndex, aIdx);
        if (clipMogrt) {
            if (pLog) pLog("INFO", "S05_IMPORT_MOGT", "via seq.importMOGT clip=" + clipMogrt.name);
            return clipMogrt;
        }
    }

    throw new Error(
        "MOGRT import failed: seq.importMGT=" + typeof seq.importMGT +
        ", seq.importMOGT=" + typeof seq.importMOGT +
        " (do not use app.project.importFiles for .mogrt)"
    );
}

function ccRunMogrtProbe(opts) {
    opts = opts || {};

    var mogrtPath = opts.mogrtPath ||
        "C:\\Program Files (x86)\\Common Files\\Adobe\\CEP\\extensions\\CapCrush-CEP\\assets\\modele-1920x1080-texte.mogrt";
    var audioPath = opts.audioPath ||
        "C:\\Program Files (x86)\\Common Files\\Adobe\\CEP\\extensions\\CapCrush-CEP\\sounds\\Bubble_Pop_5.wav";
    var videoPath = opts.videoPath || "";
    var startSec  = (typeof opts.startSec === "number") ? opts.startSec : 0;
    var durSec    = (typeof opts.durSec === "number") ? opts.durSec : 2;
    var testText  = opts.testText || "hoinh";

    var logs = [];
    var step = "INIT";
    var seq = null;
    var mogrtProjectItem = null;
    var importedClip = null;
    var targetVTrackIndex = 0;

    function pLog(level, s, msg) {
        var line = "[PROBE][" + level + "][" + s + "] " + msg;
        logs.push(line);
        try {
            if (typeof cclog === "function") cclog(line);
        } catch (e) {}
        try {
            if (typeof $.writeln === "function") $.writeln(line);
        } catch (e2) {}
    }

    function runStep(stepId, fn) {
        step = stepId;
        try {
            var res = fn();
            pLog("OK", stepId, "passed");
            return res;
        } catch (err) {
            var ln = (err && err.line) ? err.line : "n/a";
            pLog("FAIL", stepId, "line=" + ln + " err=" + err.toString());
            throw { step: stepId, line: ln, message: err.toString() };
        }
    }

    try {
        seq = runStep("S01_ACTIVE_SEQ", function () {
            var s = app.project && app.project.activeSequence;
            if (!s) throw new Error("No activeSequence");
            pLog("INFO", "S01_ACTIVE_SEQ",
                "name=" + s.name +
                " vTracks=" + s.videoTracks.numTracks +
                " aTracks=" + s.audioTracks.numTracks);
            return s;
        });

        var mogFile = runStep("S02_MOGRT_FILE", function () {
            var f = new File(mogrtPath);
            if (!f.exists) throw new Error("MOGRT missing: " + mogrtPath);
            pLog("INFO", "S02_MOGRT_FILE", "exists=true size=" + f.length + " path=" + f.fsName);
            return f;
        });

        targetVTrackIndex = runStep("S03_ALLOC_VTRACK", function () {
            var before = seq.videoTracks.numTracks;
            var r = ccProbeAddVideoTracks(1);
            var after = seq.videoTracks.numTracks;
            var idx = (after > before) ? (after - 1) : Math.max(0, before - 1);
            var tr = seq.videoTracks[idx];
            if (!tr) throw new Error("Video track missing at index " + idx);
            if (tr.isLocked && tr.isLocked()) throw new Error("Video track locked at V" + (idx + 1));
            pLog("INFO", "S03_ALLOC_VTRACK", r + " -> using V" + (idx + 1) + " (idx=" + idx + ")");
            return idx;
        });

        var startTicks = runStep("S04_TIME_TICKS", function () {
            var t = new Time();
            t.seconds = startSec;
            if (typeof t.ticks !== "string" && typeof t.ticks !== "number") {
                throw new Error("Invalid t.ticks");
            }
            pLog("INFO", "S04_TIME_TICKS", "sec=" + startSec + " ticks=" + t.ticks);
            return String(t.ticks);
        });

        importedClip = runStep("S05_IMPORT_MOGT", function () {
            var clip = ccProbeImportMogrt(seq, mogFile, startSec, targetVTrackIndex, 0, pLog);
            if (!clip) throw new Error("MOGRT import returned null/undefined");
            mogrtProjectItem = clip.projectItem || null;
            pLog("INFO", "S05_IMPORT_MOGT",
                "clip=" + clip.name + " hasProjItem=" + (!!mogrtProjectItem) + " ticks=" + startTicks);
            return clip;
        });

        runStep("S06_SET_END", function () {
            var endSec = startSec + durSec;
            var ok = ccProbeSetItemEnd(importedClip, endSec);
            pLog("INFO", "S06_SET_END", "setEnd(" + endSec + "s) -> " + ok);
        });

        var mgt = runStep("S07_GET_MGT_COMP", function () {
            if (!importedClip.getMGTComponent) throw new Error("getMGTComponent missing");
            var comp = importedClip.getMGTComponent();
            if (!comp) throw new Error("getMGTComponent returned null");
            var count = (comp.properties && comp.properties.numItems) ? comp.properties.numItems : -1;
            pLog("INFO", "S07_GET_MGT_COMP", "propCount=" + count);
            return comp;
        });

        runStep("S08_PROPS_INSPECT", function () {
            var props = mgt.properties;
            if (!props) throw new Error("mgt.properties missing");
            var names = [];
            for (var i = 0; i < props.numItems; i++) {
                var p = props[i];
                names.push(i + ":" + (p ? p.displayName : "?"));
            }
            pLog("INFO", "S08_PROPS_INSPECT", names.join(" | "));
            for (var j = 0; j < props.numItems; j++) {
                var prop = props[j];
                if (!prop) continue;
                var dn = String(prop.displayName || "").toLowerCase();
                if (dn.indexOf("source text") !== -1 || dn === "text") {
                    prop.setValue(testText, true);
                    var afterVal = "";
                    try { afterVal = String(prop.getValue()); } catch (eGet) {}
                    pLog("INFO", "S08_PROPS_INSPECT", "setValue text -> " + testText + " (readback=" + afterVal + ")");
                    break;
                }
            }
        });

        runStep("S09_OVERWRITE_MOGT", function () {
            if (!mogrtProjectItem) {
                pLog("WARN", "S09_OVERWRITE_MOGT", "skipped: no cached projectItem from S05");
                return;
            }
            var tr = seq.videoTracks[targetVTrackIndex];
            var overwriteTime = new Time();
            overwriteTime.seconds = startSec + durSec + 0.25;
            tr.overwriteClip(mogrtProjectItem, overwriteTime);
            var secondClip = ccProbeFindItemAtTime(tr, overwriteTime.seconds);
            if (secondClip && durSec > 0) {
                ccProbeSetItemEnd(secondClip, overwriteTime.seconds + durSec);
            }
            pLog("INFO", "S09_OVERWRITE_MOGT", "overwriteClip OK");
        });

        runStep("S10_AUDIO_IMPORT", function () {
            var af = new File(audioPath);
            if (!af.exists) {
                pLog("WARN", "S10_AUDIO_IMPORT", "skipped, missing: " + audioPath);
                return;
            }
            if (typeof capCrushImportMedia === "function") {
                var item = capCrushImportMedia(af.fsName);
                pLog("INFO", "S10_AUDIO_IMPORT", "imported via capCrushImportMedia: " + (item && item.name));
            } else {
                app.project.importFiles([af.fsName], true, app.project.getInsertionBin(), false);
                pLog("INFO", "S10_AUDIO_IMPORT", "imported via project.importFiles");
            }
        });

        runStep("S11_VIDEO_IMPORT", function () {
            if (!videoPath) {
                pLog("WARN", "S11_VIDEO_IMPORT", "skipped (no videoPath passed)");
                return;
            }
            var vf = new File(videoPath);
            if (!vf.exists) throw new Error("videoPath missing: " + videoPath);
            app.project.importFiles([vf.fsName], true, app.project.getInsertionBin(), false);
            pLog("INFO", "S11_VIDEO_IMPORT", "imported video OK");
        });

        return { ok: true, failedStep: null, logs: logs };
    } catch (caught) {
        return {
            ok: false,
            failedStep: (caught && caught.step) ? caught.step : step,
            line: (caught && caught.line) ? caught.line : "n/a",
            error: (caught && caught.message) ? caught.message : String(caught),
            logs: logs
        };
    }
}

$.global.ccProbeAddVideoTracks = ccProbeAddVideoTracks;
$.global.ccProbeSetItemEnd = ccProbeSetItemEnd;
$.global.ccProbeFindItemAtTime = ccProbeFindItemAtTime;
$.global.ccProbeImportMogrt = ccProbeImportMogrt;
$.global.ccRunMogrtProbe = ccRunMogrtProbe;