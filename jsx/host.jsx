//#include "json2.js"
var CAPCRUSH_PREVIEW_PRESET="";
var CAPCRUSH_MOGRT_PATH = "C:\\Program Files (x86)\\Common Files\\Adobe\\CEP\\extensions\\CapCrush-CEP\\assets\\modele-1920x1080-texte.mogrt";
// Page3 CEP JavaScript prepares B-Roll media and emoji PNGs before sending JSON.
var CAPCRUSH_LAST_FINAL_JSON=null;
var CAPCRUSH_LOG_FILE=null;// DIAGNOSTIC: When false, keep page3.js exported X/Y unchanged.
// When true, enable the previous host-side row grouping / ink-height correction.
// This isolates host Y recalculation from the MOGRT's own text positioning.
var CAPCRUSH_VISUAL_INK_CENTER_FIX=false;
// Per-word vertical compensation for MOGRTs whose text anchors on the INK box center
// (descender words like g/y/p ride up, ascender-only words drop). Needs page3.js inkRef.
// Test: set DEGRADE=true first; if plain TEXT mogrt also shifts, set TEXT=true too.
var CAPCRUSH_INK_FIX_TEXT=false;
var CAPCRUSH_INK_FIX_DEGRADE=false;

var CAPCRUSH_IMPORTANT_SOUND_PATH ="C:\\Program Files (x86)\\Common Files\\Adobe\\CEP\\extensions\\CapCrush-CEP\\sounds\\Bubble_Pop_5.wav";

//function capCrushJson(value){try{return JSON.stringify(value);}catch(e){return '{"ok":false,"error":"JSON stringify failed"}';}}
function capCrushJson(value, seen) {
    seen = seen || [];
    try {
        if (value === null || value === undefined) return "null";

        var t = typeof value;
        if (t === "number") return isFinite(value) ? String(value) : "null";
        if (t === "boolean") return value ? "true" : "false";
        if (t === "string") {
            return '"' + value
                .replace(/\\/g, "\\\\")
                .replace(/"/g, '\\"')
                .replace(/\r/g, "\\r")
                .replace(/\n/g, "\\n")
                .replace(/\t/g, "\\t")
                .replace(/\u2028/g, "\\u2028")
                .replace(/\u2029/g, "\\u2029") + '"';
        }

        if (t === "object") {
            // Circular reference protection
            for (var i = 0; i < seen.length; i++) {
                if (seen[i] === value) return '"[Circular]"';
            }
            seen.push(value);

            // Handle Premiere Time objects automatically if passed directly
            if (typeof value.seconds === "number" && typeof value.ticks === "string") {
                return String(value.seconds);
            }

            // Array check (ES3 safe)
            if (value instanceof Array || (typeof value.length === "number" && typeof value.splice === "function")) {
                var arr = [];
                for (var j = 0; j < value.length; j++) {
                    arr.push(capCrushJson(value[j], seen.slice()));
                }
                return "[" + arr.join(",") + "]";
            }

            // Plain Object
            var pairs = [];
            for (var k in value) {
                try {
                    if (value.hasOwnProperty(k)) {
                        var v = value[k];
                        if (typeof v !== "function" && typeof v !== "undefined") {
                            pairs.push(capCrushJson(String(k)) + ":" + capCrushJson(v, seen.slice()));
                        }
                    }
                } catch (propErr) {
                    // Skip unreadable Premiere native properties
                }
            }
            return "{" + pairs.join(",") + "}";
        }

        return "null";
    } catch (e) {
        return '{"ok":false,"error":"JSON stringify failed: ' + String(e.message || e).replace(/"/g, "'") + '"}';
    }
}

function capCrushNum(v,fallback){var n=parseFloat(v);return isNaN(n)?fallback:n;}
function capCrushClamp(v,min,max){return Math.max(min,Math.min(max,v));}


// Bubble SFX helpers: import/reuse the WAV without changing caption or MOGRT logic.
function capCrushFindImportantSoundItem(parent, mediaPath) {
    if (!parent) return null;
    try {
        if (typeof parent.getMediaPath === "function" &&
            String(parent.getMediaPath()).toLowerCase() === String(mediaPath).toLowerCase()) {
            return parent;
        }
    } catch (e1) {}
    try {
        if (parent.children) {
            for (var i = 0; i < parent.children.numItems; i++) {
                var found = capCrushFindImportantSoundItem(parent.children[i], mediaPath);
                if (found) return found;
            }
        }
    } catch (e2) {}
    return null;
}
// ===== CAPCRUSH TERMINATION & COMPLETION SIGNAL =====
function capCrushSendTerminationSignal(status, details) {
    try {
        var signalData = {
            signal: "TERMINATION_SIGNAL",
            status: status || "SUCCESS",
            timestamp: new Date().toString(),
            details: details || {}
        };
        log("[JSX][host.jsx:capCrushSendTerminationSignal] All tasks completed. Termination signal dispatched.", "INFO");
        return capCrushJson(signalData);
    } catch (e) {
        log("[JSX][host.jsx:capCrushSendTerminationSignal][ERROR] " + e.toString(), "ERROR");
        return capCrushJson({
            signal: "TERMINATION_SIGNAL",
            status: "ERROR",
            error: e.toString()
        });
    }
}
function capCrushInspectFondMogrt() {
	 log("[FOND_INSPECT] fond mogrt inspection start" , "info");
    var mogrtPath = "C:\\Program Files (x86)\\Common Files\\Adobe\\CEP\\extensions\\CapCrush-CEP\\assets\\modele-3840x2160-fond.mogrt";

    function dump(label, data) {
        log("[FOND_INSPECT][" + label + "] " + JSON.stringify(data), "INFO");
    }

    var seq = app.project.activeSequence;

    if (!seq) {
        log("[FOND_INSPECT] No active sequence", "ERROR");
        return "ERROR: No active sequence";
    }

    try {
       
        var targetIndex = seq.videoTracks.numTracks - 1;
	log("targetIndex"+targetIndex,"info");
if (targetIndex < 0) {
    log("[FOND_INSPECT] No video track", "ERROR");
    return "ERROR: No video track";
}

var t = new Time();
t.seconds = 0; // Empty test sequence mein use karo

log("[FOND_INSPECT] Import starting", "INFO");

var item = seq.importMGT(
    mogrtPath,
    t.ticks,
    targetIndex,
    0
);

if (!item) {
    log("[FOND_INSPECT] Import failed", "ERROR");
    return "ERROR: Import failed";
}

log("[FOND_INSPECT] MOGRT imported successfully", "INFO");

var comp = item.getMGTComponent();

if (!comp) {
    log("[FOND_INSPECT] MGT Component NULL", "ERROR");
    return "ERROR: MGT Component NULL";
}

        dump("COMPONENT", {
            name: comp.displayName,
            propertyCount: comp.properties.numItems
        });

        for (var i = 0; i < comp.properties.numItems; i++) {

            var p = comp.properties[i];
            var name = "";
            var value = null;

            try {
                name = p.displayName;
            } catch (e1) {
                name = "Unknown";
            }

            try {
                value = p.getValue();
            } catch (e2) {
                value = "READ ERROR: " + e2.toString();
            }

            dump("PROPERTY_" + i, {
                index: i,
                name: name,
                value: value
            });

            // Parse nested JSON properties
            if (typeof value === "string") {
                try {
                    var parsed = JSON.parse(value);

                    dump("PROPERTY_JSON_" + i, {
                        name: name,
                        data: parsed
                    });

                } catch (e3) {}
            }
        }

        dump("INSPECTION_COMPLETE", {
            totalProperties: comp.properties.numItems
        });

        return "SUCCESS: Fond MOGRT properties logged";

    } catch (e) {
        log("[FOND_INSPECT] ERROR: " + e.toString(), "ERROR");
        return "ERROR: " + e.toString();
    }
}

function capCrushGetImportantSoundProjectItem() {
    var sound = new File(CAPCRUSH_IMPORTANT_SOUND_PATH);
    if (!sound.exists) throw new Error("Bubble sound file missing: " + sound.fsName);

    var item = capCrushFindImportantSoundItem(app.project.rootItem, sound.fsName);
    if (item) return item;

    var imported = app.project.importFiles([sound.fsName], true, app.project.rootItem, false);
    if (imported === false) throw new Error("Premiere failed to import bubble sound: " + sound.fsName);

    item = capCrushFindImportantSoundItem(app.project.rootItem, sound.fsName);
    if (!item) throw new Error("Bubble sound imported but not found in Project panel: " + sound.fsName);
    log("Bubble sound imported: " + sound.fsName);
    return item;
}

function capCrushGetAudioDuration(projectItem) {
    var duration = 0;
    try {
        if (typeof projectItem.getMediaDuration === "function") {
            var mediaDuration = projectItem.getMediaDuration();
            duration = capCrushNum(mediaDuration.seconds, 0);
        }
    } catch (e1) {}
    if (duration <= 0) {
        try { duration = capCrushNum(projectItem.getOutPoint().seconds, 0); } catch (e2) {}
    }
    if (duration <= 0) throw new Error("Could not determine bubble sound duration");
    return duration;
}

function capCrushAudioTrackIsFree(track, start, duration) {
    try {
        for (var i = 0; i < track.clips.numItems; i++) {
            var clip = track.clips[i];
            if (start < clip.end.seconds - 0.001 &&
                start + duration > clip.start.seconds + 0.001) return false;
        }
    } catch (e) { return false; }
    return true;
}

function capCrushAddImportantAudioTrack() {
    var seq = app.project.activeSequence;

    if (!seq) {
        throw new Error("No active sequence");
    }

    // A2 = index 1 (zero-based)
    if (seq.audioTracks.numTracks < 2) {
        throw new Error("Audio Track A2 does not exist");
    }

    var track = seq.audioTracks[1];

    log("Bubble sound target: A2");

    return track;
}

function capCrushInsertImportantWordSound(context,startSeconds,wordText){
    if(!context) return false;
    try{
        // Always target A2; never create tracks or overwrite existing A2 clips.
        var track=capCrushAddImportantAudioTrack();
        if(!capCrushAudioTrackIsFree(track,startSeconds,context.duration)){
            throw new Error("A2 is occupied at " + startSeconds + "s; bubble sound skipped to protect existing audio");
        }
        track.overwriteClip(context.projectItem,startSeconds);
        var inserted=findItemAtTime(track,startSeconds);
        if(!inserted) throw new Error("SFX clip not found after insertion on A2");
        context.created++;
        log("IMPORTANT SFX | "+wordText+" | "+startSeconds+"s | A2");
        return true;
    }catch(e){
        context.failed++;
        context.errors.push("SFX '"+wordText+"' at "+startSeconds+"s: "+e.toString());
        log("Important SFX insertion failed: "+e.toString(),"WARN");
        return false;
    }
}

function capCrushCreateImportantAudioContext(soundOverride){
    if(soundOverride&&new File(soundOverride).exists)CAPCRUSH_IMPORTANT_SOUND_PATH=soundOverride;
    var projectItem=capCrushGetImportantSoundProjectItem();
    var duration=capCrushGetAudioDuration(projectItem);
    return {
        projectItem:projectItem,
        duration:duration,
        tracks:[],
        created:0,
        failed:0,
        errors:[]
    };
}

function initLogger(){
    try{
        var folder=new Folder(Folder.userData.fsName+"/CapCrush");
        if(!folder.exists) folder.create();
        CAPCRUSH_LOG_FILE=new File(folder.fsName+"/capcrush.log");
        // Important: never truncate old diagnostics. 'w' was clearing the file on export.
        if(!CAPCRUSH_LOG_FILE.exists){
            if(CAPCRUSH_LOG_FILE.open("a")){
                CAPCRUSH_LOG_FILE.writeln("CapCrush position diagnostics initialized");
                CAPCRUSH_LOG_FILE.close();
            }
        }
        return CAPCRUSH_LOG_FILE.fsName;
    }catch(e){return "LOGGER INIT ERROR: "+e.toString();}
}

function log(message,level){
    try{
        if(!CAPCRUSH_LOG_FILE) initLogger();
        if(!level) level="INFO";
        if(CAPCRUSH_LOG_FILE.open("a")){
            CAPCRUSH_LOG_FILE.writeln("["+new Date().toString()+"] ["+level+"] "+message);
            CAPCRUSH_LOG_FILE.close();
        }
    }catch(e){}
}


// Shared logger: page3.js sends events here through the existing CEP evalScript bridge.
// Neither mouse events nor hover/drag/render events are logged.
function capCrushPositionDiagnostic(jsonText){
    try{
        var entry=JSON.parse(jsonText);
        log("[JS]["+entry.file+":"+entry.function+"]["+entry.action+"] "+capCrushJson(entry.details||{}));
        return "OK";
    }catch(e){
        log("[JSX][host.jsx:capCrushPositionDiagnostic][ERROR] "+e.toString(),"ERROR");
        return "ERROR: "+e.toString();
    }
}

function capCrushTracePosition(func,action,data,level){
    log("[JSX][host.jsx:"+func+"]["+action+"] "+capCrushJson(data||{}),level||"INFO");
}

function capCrushInspectValue(value){
    try{ return capCrushJson(value); }
    catch(e){return String(value);}
}

function capCrushGetSequenceInfo(){
    try{
        if(!app.project) return capCrushJson({ok:false,error:"No Premiere project open."});
        var seq=app.project.activeSequence;
        if(!seq) return capCrushJson({ok:false,error:"No active sequence."});

        var duration=0,width=1920,height=1080;
        try{var endTime=new Time();endTime.ticks=seq.end;duration=parseFloat(endTime.seconds)||0;}catch(e1){}
        try{var settings=seq.getSettings();width=parseInt(settings.videoFrameWidth,10)||width;height=parseInt(settings.videoFrameHeight,10)||height;}catch(e2){}

        return capCrushJson({ok:true,name:seq.name,duration:duration||30,width:width,height:height});
    }catch(e){return capCrushJson({ok:false,error:e.toString(),line:e.line});}
}

function capCrushClipInfo(track){
    var out={path:"",start:0,end:0,inPoint:0};
    try{
        if(!track||!track.clips||track.clips.numItems<1) return out;
        var item=track.clips[0];
        if(!item) return out;
        try{out.start=capCrushNum(item.start.seconds,0);}catch(e1){}
        try{
            out.end=capCrushNum(item.end.seconds,0);
            log("===============================>"+item.end.seconds,"warn");
        }catch(e2){}
        try{out.inPoint=capCrushNum(item.inPoint.seconds,0);}catch(e3){}
        try{if(item.projectItem&&typeof item.projectItem.getMediaPath==="function") out.path=item.projectItem.getMediaPath()||"";}catch(e4){}
        return out;
    }catch(e){return out;}
}

function capCrushAllClipInfo(track){
    var result=[];
    try{
        if(!track||!track.clips)return result;
        for(var i=0;i<track.clips.numItems;i++){
            var item=track.clips[i],info={start:0,end:0,inPoint:0,path:""};
            try{info.start=capCrushNum(item.start.seconds,0);}catch(e){}
            try{info.end=capCrushNum(item.end.seconds,0);}catch(e2){}
            try{info.inPoint=capCrushNum(item.inPoint.seconds,0);}catch(e3){}
            try{if(item.projectItem)info.path=item.projectItem.getMediaPath()||"";}catch(e4){}
            if(info.path)result.push(info);
        }
    }catch(ex){}
    return result;
}

function capCrushGetActiveMedia(){
    try{
        var seq=app.project&&app.project.activeSequence;
        if(!seq) return capCrushJson({ok:false,error:"No active sequence."});

        var v=seq.videoTracks.numTracks>0?capCrushClipInfo(seq.videoTracks[0]):{path:"",start:0,end:0,inPoint:0};
        var a=seq.audioTracks.numTracks>0?capCrushClipInfo(seq.audioTracks[0]):{path:"",start:0,end:0,inPoint:0};
       /* log("========================================>"+JSON.stringify({
    ok: true,
    videoPath: v.path,
    audioPath: a.path || v.path,
    videoStart: v.start,
    videoEnd: v.end,
    videoIn: v.inPoint,
    audioStart: a.start,
    audioEnd: a.end,
    audioIn: a.inPoint,
    videoClips: seq.videoTracks.numTracks > 0
        ? capCrushAllClipInfo(seq.videoTracks[0])
        : [],
    audioClips: seq.audioTracks.numTracks > 0
        ? capCrushAllClipInfo(seq.audioTracks[0])
        : []
}, null, 4), "warn");*/
        log("================================================>eheo","warn");
        if(!v.path&&!a.path) return capCrushJson({ok:false,error:"No playable media found on V1 or A1."});
        
        return capCrushJson({
            ok:true,
            videoPath:v.path,audioPath:a.path||v.path,
            videoStart:v.start,videoEnd:v.end,videoIn:v.inPoint,
            audioStart:a.start,audioEnd:a.end,audioIn:a.inPoint,
            videoClips:seq.videoTracks.numTracks>0?capCrushAllClipInfo(seq.videoTracks[0]):[],
            audioClips:seq.audioTracks.numTracks>0?capCrushAllClipInfo(seq.audioTracks[0]):[]
        });
    }catch(e){return capCrushJson({ok:false,error:e.toString(),line:e.line});}
}

function capCrushPreparePreview(){
    try{
        var seq=app.project&&app.project.activeSequence;
        if(!seq) return capCrushJson({ok:false,error:"No active sequence."});
        if(!CAPCRUSH_PREVIEW_PRESET) return capCrushJson({ok:false,error:"CAPCRUSH_PREVIEW_PRESET is empty."});

        var preset=new File(CAPCRUSH_PREVIEW_PRESET);
        if(!preset.exists) return capCrushJson({ok:false,error:"Preview preset not found: "+CAPCRUSH_PREVIEW_PRESET});

        var folder=new Folder(Folder.userData.fsName+"/CapCrush");
        if(!folder.exists) folder.create();
        var output=folder.fsName+"/capcrush_preview.mp4",old=new File(output);
        if(old.exists) old.remove();

        app.encoder.launchEncoder();
        var jobId=app.encoder.encodeSequence(seq,output,preset.fsName,0,1);
        if(!jobId||jobId===0) return capCrushJson({ok:false,error:"Adobe Media Encoder could not queue the preview."});
        app.encoder.startBatch();
        return capCrushJson({ok:true,queued:true,jobId:String(jobId),previewPath:output});
    }catch(e){return capCrushJson({ok:false,error:e.toString(),line:e.line});}
}

function addVideoTracks(count){
    try{
        count=parseInt(count,10)||0;
        if(count<=0) return "SUCCESS | Added 0 video tracks";

        var seq=app.project.activeSequence;
        if(!seq) return "NO ACTIVE SEQUENCE";

        app.enableQE();
        var qeSeq=qe.project.getActiveSequence();
        if(!qeSeq) return "QE SEQUENCE NOT FOUND";

        var currentTracks=seq.videoTracks.numTracks;
        qeSeq.addTracks(count,currentTracks-1,0);
        return "SUCCESS | Added "+count+" video tracks";
    }catch(e){return "ERROR: "+e.toString()+"\nLine: "+e.line;}
}

function findItemAtTime(track,startSeconds){
    try{
        for(var i=0;i<track.clips.numItems;i++){
            var item=track.clips[i];
            if(Math.abs(item.start.seconds-startSeconds)<0.03) return item;
        }
    }catch(e){}
    return null;
}

function capCrushSetItemEnd(item,endSeconds){
    try{
        var t=new Time();t.seconds=endSeconds;item.end=t;return true;
    }catch(e1){
        try{item.end.seconds=endSeconds;return true;}
        catch(e2){log("Could not set TrackItem end: "+e2.toString(),"WARN");return false;}
    }
}

function capCrushHex(hex){
    hex=(""+(hex||"#FFFFFF")).replace("#","");
    if(hex.length===3) hex=hex.charAt(0)+hex.charAt(0)+hex.charAt(1)+hex.charAt(1)+hex.charAt(2)+hex.charAt(2);
    var r=parseInt(hex.substring(0,2),16),g=parseInt(hex.substring(2,4),16),b=parseInt(hex.substring(4,6),16);
    if(isNaN(r)) r=255;if(isNaN(g)) g=255;if(isNaN(b)) b=255;
    return {r:r,g:g,b:b};
}

function capCrushTextColor(template,current){
    var tx=template&&template.text?template.text:{},style=current&&current.style?current.style:{};
    var hex=style.color||(current&&current.important?(template.importantColor||template.highlightColor||tx.highlightColor||"#FFD400"):(tx.color||"#FFFFFF"));
    return capCrushHex(hex);
}

// Stroke is opt-in. Existing text JSON keys are edited, never invented.
// When MOGRT exposes a distinct stroke control, change it as well.
function capCrushStrokeConfig(template,current){
    var t=template||{},style=current&&current.style?current.style:{};
    // No stroke config: preserve the original MOGRT settings unchanged.
    if(!t.stroke&&!style.stroke)return null;
    var parent=t.stroke||{},override=style.stroke||{},result={};
    result.enabled=override.enabled!==undefined?!!override.enabled:!!parent.enabled;
    result.color=override.color||parent.color||"#000000";
    result.width=Math.max(0,capCrushNum(override.width,capCrushNum(parent.width,0)));
    return result;
}
function capCrushStrokeTextJSON(obj,stroke){
    if(!obj||!stroke)return false;
    var rgb=capCrushHex(stroke.color),changed=false;
    var norm=[rgb.r/255,rgb.g/255,rgb.b/255];
    if(obj.applyStroke!==undefined){obj.applyStroke=stroke.enabled;changed=true;}
    if(obj.strokeWidth!==undefined){obj.strokeWidth=stroke.enabled?stroke.width:0;changed=true;}
    if(obj.strokeColor!==undefined){
        if(obj.strokeColor&&obj.strokeColor.length===4){
            obj.strokeColor=[norm[0],norm[1],norm[2],obj.strokeColor[3]];
        }else if(obj.strokeColor&&obj.strokeColor.length===3){
            obj.strokeColor=norm;
        }else if(typeof obj.strokeColor==="number"){
            obj.strokeColor=rgb.r*65536+rgb.g*256+rgb.b;
        }
        changed=true;
    }
    // Some Premiere-generated MOGRTs use an mStyleSheet format.
    var sheet=obj.mTextParam&&obj.mTextParam.mStyleSheet;
    if(sheet){
        var fields=[
            ["mStrokeVisible",!!stroke.enabled],
            ["mStrokeWidth",stroke.width],
            ["mStrokeColor",rgb.r*65536+rgb.g*256+rgb.b]
        ];
        for(var i=0;i<fields.length;i++){
            var param=sheet[fields[i][0]];
            if(param&&param.mParamValues&&param.mParamValues.length){
                // Preserve existing text runs and keys.
                for(var r=0;r<param.mParamValues.length;r++){
                    if(param.mParamValues[r]&&param.mParamValues[r].length>1){
                        param.mParamValues[r][1]=fields[i][1];changed=true;
                    }
                }
            }
        }
    }
    return changed;
}
function capCrushSetExposedStrokeControl(p,dn,stroke){
    if(dn.indexOf("stroke")<0&&dn.indexOf("contour")<0&&dn.indexOf("trait")<0)return false;
    var rgb=capCrushHex(stroke.color),v=null;
    if(dn.indexOf("rouge")>=0||dn.indexOf("red")>=0)v=rgb.r;
    else if(dn.indexOf("vert")>=0||dn.indexOf("green")>=0)v=rgb.g;
    else if(dn.indexOf("bleu")>=0||dn.indexOf("blue")>=0)v=rgb.b;
    else if(dn.indexOf("width")>=0||dn.indexOf("taille")>=0||dn.indexOf("épaisseur")>=0||dn.indexOf("epaisseur")>=0)v=stroke.enabled?stroke.width:0;
    else if(dn.indexOf("enable")>=0||dn.indexOf("visible")>=0||dn.indexOf("activer")>=0)v=stroke.enabled?1:0;
    else return false;
    return capCrushSafeSet(p,v);
}

function capCrushSafeSet(property,value){
    try{property.setValue(value,true);return true;}
    catch(e){log("setValue failed | "+property.displayName+" | "+e.toString(),"WARN");return false;}
}

/* Position safety: this host intentionally does not keyframe intrinsic
   Motion Position, Motion Scale, or Opacity. The imported MOGRT handles
   its own animations using exposed "anim ..." properties below.
   This preserves the working static positioning from host_prevvv.jsx. */

function capCrushApplyMogrt(comp,current,template){
    if(!comp||!comp.properties) return false;

    template=template||{};
    var tx=template.text||{},style=current.style||{},glow=template.glow||{},shadow=template.shadow||{},anim=template.animation||{};
    var color=capCrushTextColor(template,current),glowColor=capCrushHex(glow.color||"#FFFFFF"),shadowColor=capCrushHex(shadow.color||"#000000");
    var important=!!current.important;
    var secondaryHex=style.color2||(important?(template.importantColor2||template.importantColor||tx.color2||tx.color):(tx.color2||tx.color))||"#FFFFFF";
    var primaryHex=style.color||(important?(template.importantColor||"#FFD400"):(tx.color||"#FFFFFF"));
    // Both primary and secondary are explicitly written, even in solid mode.
    // The AE gradient template can therefore show an exact solid color when equal.
    if(!style.color&&primaryHex)color=capCrushHex(primaryHex);
    var secondary=capCrushHex(secondaryHex);
    var enableGradient=!(current.skipTextColor||current.isEmoji)&&String(primaryHex).toLowerCase()!==String(secondaryHex).toLowerCase();
    var gradientAngle=capCrushNum(style.gradientAngle,capCrushNum(current.gradientAngle,capCrushNum(tx.gradientAngle,90)));
    var font=style.font||tx.font||"Poppins-Bold";
    var size=capCrushNum(style.size,capCrushNum(tx.size,100));
    var tracking=capCrushNum(style.tracking,capCrushNum(tx.tracking,0));
    var glowOn=!!glow.enabled,shadowOn=!!shadow.enabled;
    var stroke=capCrushStrokeConfig(template,current),strokeJSONFound=false,strokeControlFound=false;
    var positionFound=false,positionSetOk=false,positionCandidates=[];
    var traceContext={parentId:current.parentId,wordIndex:current.wordIndex,text:current.text,
        normalized:{x:current.posX,y:current.posY},font:font,fontSize:size,tracking:tracking};

    for(var i=0;i<comp.properties.numItems;i++){
        var p=comp.properties[i],name="";
        try{name=""+p.displayName;}catch(e0){}
        var dn=name.toLowerCase();
        if(dn.indexOf("position")>=0) positionCandidates.push(name);

        try{
            if(dn==="text"||dn==="texte"||dn==="source text"){
                var value=p.getValue(),obj=null;
                try{obj=JSON.parse(value);}catch(e1){}

                if(obj){
                    // Preserve UTF-16 surrogate pairs (emoji, non-Latin words) without ANSI conversion.
                    obj.textEditValue=current.text;
                    obj.fontTextRunLength=[current.text.length];
                    obj.fontEditValue=[font];
                    obj.fontSizeEditValue=[size];
                    obj.capPropFontEdit=true;
                    obj.capPropFontSizeEdit=true;
                    obj.capPropFontFauxStyleEdit=true;
                    if(stroke&&capCrushStrokeTextJSON(obj,stroke))strokeJSONFound=true;
                    capCrushSafeSet(p,JSON.stringify(obj));
                }else{
                    capCrushSafeSet(p,current.text);
                }
            }
            else if (
            dn === "ombre" ||
            dn === "ombre text" ||
            dn === "text ombre" ||
            dn === "shadow text" ||
            dn === "text shadow"
        ) {
            var ombreRaw = p.getValue();
            var ombreObj = null;

            if (typeof ombreRaw === "string") {
                try {
                    ombreObj = JSON.parse(ombreRaw);
                } catch (eOmbre) {}
            } else if (ombreRaw && typeof ombreRaw === "object") {
                ombreObj = ombreRaw;
            }

            if (ombreObj && typeof ombreObj === "object") {
                ombreObj.textEditValue = current.text;
                ombreObj.fontTextRunLength = [current.text.length];
                ombreObj.fontEditValue = [font];
                ombreObj.fontSizeEditValue = [size];

                ombreObj.capPropFontEdit = true;
                ombreObj.capPropFontSizeEdit = true;
                ombreObj.capPropFontFauxStyleEdit = true;

                if (stroke && capCrushStrokeTextJSON(ombreObj, stroke)) {
                    strokeJSONFound = true;
                }

                capCrushSafeSet(p, JSON.stringify(ombreObj));
            }
            else if (typeof ombreRaw === "string") {
                capCrushSafeSet(p, current.text);
            }
            else {
                log("OMBRE TEXT: Unsupported property value | " + name, "WARN");
            }
        }
            else if(dn.indexOf("text position")>=0){
                positionFound=true;
                var oldPosition,afterPosition,oldReadable=false,afterReadable=false;
                try{oldPosition=p.getValue();oldReadable=true;}
                catch(readBeforeError){oldPosition="READ_ERROR: "+readBeforeError.toString();}
                var sentPosition=[current.posX,current.posY];
                positionSetOk=capCrushSafeSet(p,sentPosition);
                try{afterPosition=p.getValue();afterReadable=true;}
                catch(readAfterError){afterPosition="READ_ERROR: "+readAfterError.toString();}
                capCrushTracePosition("capCrushApplyMogrt","TEXT_POSITION_READBACK",{
                    context:traceContext,propertyName:name,
                    before:oldPosition,readBeforeOk:oldReadable,
                    sent:sentPosition,setValueOk:positionSetOk,
                    after:afterPosition,readAfterOk:afterReadable
                },positionSetOk?"INFO":"ERROR");
                // Diagnostic only. Do NOT change units until the MOGRT's actual coordinate contract is verified.
                if(oldReadable&&oldPosition&&oldPosition.length>=2&&
                   (Math.abs(Number(oldPosition[0]))>10||Math.abs(Number(oldPosition[1]))>10)){
                    capCrushTracePosition("capCrushApplyMogrt","POSSIBLE_UNIT_MISMATCH",{
                        context:traceContext,controlBefore:oldPosition,
                        sentNormalized:sentPosition,
                        explanation:"Property default looks pixel-valued but host sends 0..1 normalized values. Verify MOGRT coordinate units."
                    },"WARN");
                }
            }
            else if(stroke&&capCrushSetExposedStrokeControl(p,dn,stroke))strokeControlFound=true;
            else if(dn.indexOf("interlettrage")>=0) capCrushSafeSet(p,tracking);
            // SECOND GRADIENT COLOR
                else if (
                    dn.indexOf("texte2 rouge") >= 0 ||
                    dn.indexOf("text2 red") >= 0
                ) {
                    capCrushSafeSet(p, secondary.r);
                }
                else if (
                    dn.indexOf("texte2 vert") >= 0 ||
                    dn.indexOf("text2 green") >= 0
                ) {
                    capCrushSafeSet(p, secondary.g);
                }
                else if (
                    dn.indexOf("texte2 bleu") >= 0 ||
                    dn.indexOf("text2 blue") >= 0
                ) {
                    capCrushSafeSet(p, secondary.b);
                }

                // GRADIENT ANGLE
                else if (
                    dn.indexOf("dégradé angle") >= 0 ||
                    dn.indexOf("degrade angle") >= 0 ||
                    dn.indexOf("gradient angle") >= 0
                ) {
                    capCrushSafeSet(p, gradientAngle);
                }
            else if(dn.indexOf("texte rouge")>=0) capCrushSafeSet(p,color.r);
            else if(dn.indexOf("texte vert")>=0||dn==="text green") capCrushSafeSet(p,color.g);
            else if(dn.indexOf("texte bleu")>=0||dn==="text blue") capCrushSafeSet(p,color.b);

            else if(dn.indexOf("glow")>=0&&dn.indexOf("rouge")>=0) capCrushSafeSet(p,glowColor.r);
            else if(dn.indexOf("glow")>=0&&dn.indexOf("vert")>=0) capCrushSafeSet(p,glowColor.g);
            else if(dn.indexOf("glow")>=0&&dn.indexOf("bleu")>=0) capCrushSafeSet(p,glowColor.b);
            else if(dn.indexOf("glow")>=0&&dn.indexOf("opacit")>=0) capCrushSafeSet(p,glowOn?capCrushNum(glow.opacity,0):0);
            else if(dn.indexOf("glow")>=0&&dn.indexOf("taille")>=0) capCrushSafeSet(p,glowOn?capCrushNum(glow.size,0):0);
            else if(dn.indexOf("glow")>=0&&dn.indexOf("dilat")>=0) capCrushSafeSet(p,glowOn?capCrushNum(glow.spread,0):0);

            else if(dn.indexOf("fond ombre")>=0&&dn.indexOf("rouge")>=0) capCrushSafeSet(p,shadowColor.r);
            else if(dn.indexOf("fond ombre")>=0&&dn.indexOf("vert")>=0) capCrushSafeSet(p,shadowColor.g);
            else if(dn.indexOf("fond ombre")>=0&&dn.indexOf("bleu")>=0) capCrushSafeSet(p,shadowColor.b);
            else if(dn.indexOf("fond ombre")>=0&&dn.indexOf("opacit")>=0) capCrushSafeSet(p,shadowOn?capCrushNum(shadow.opacity,0):0);
            else if(dn.indexOf("fond ombre")>=0&&dn.indexOf("angle")>=0) capCrushSafeSet(p,shadowOn?capCrushNum(shadow.angle,0):0);
            else if(dn.indexOf("fond ombre")>=0&&dn.indexOf("distance")>=0) capCrushSafeSet(p,shadowOn?capCrushNum(shadow.distance,0):0);
            else if(dn.indexOf("fond ombre")>=0&&dn.indexOf("dilat")>=0) capCrushSafeSet(p,shadowOn?capCrushNum(shadow.spread,0):0);
            else if(dn.indexOf("fond ombre")>=0&&dn.indexOf("flou")>=0) capCrushSafeSet(p,shadowOn?capCrushNum(shadow.blur,0):0);

            else if(dn.indexOf("anim fondu")>=0&&dn.indexOf("dur")>=0) capCrushSafeSet(p,capCrushNum(anim.fadeDuration,0));
            else if(dn.indexOf("anim glisser")>=0&&dn.indexOf("rebond")>=0) capCrushSafeSet(p,capCrushNum(anim.slideBounce,0));
            else if(dn.indexOf("anim glisser")>=0&&dn.indexOf("dur")>=0) capCrushSafeSet(p,capCrushNum(anim.slideDuration,0));
            else if(dn.indexOf("anim glisser")>=0&&dn.indexOf(" x")>=0) capCrushSafeSet(p,capCrushNum(anim.slideX,0));
            else if(dn.indexOf("anim glisser")>=0&&dn.indexOf(" y")>=0) capCrushSafeSet(p,capCrushNum(anim.slideY,0));
            else if(dn.indexOf("anim zoom")>=0&&dn.indexOf("rebond")>=0) capCrushSafeSet(p,capCrushNum(anim.zoomBounce,0));
            else if(dn.indexOf("anim zoom")>=0&&dn.indexOf("dur")>=0) capCrushSafeSet(p,capCrushNum(anim.zoomDuration,0));
            else if(dn.indexOf("anim zoom")>=0) capCrushSafeSet(p,capCrushNum(anim.zoom,0)>0?Math.max(1,capCrushNum(anim.zoom,100)):100);
            else if(dn.indexOf("anim flou")>=0&&dn.indexOf("dur")>=0) capCrushSafeSet(p,capCrushNum(anim.blurDuration,0));
            else if(dn.indexOf("anim flou")>=0) capCrushSafeSet(p,capCrushNum(anim.blur,0));

        }catch(e2){log("Property error | "+name+" | "+e2.toString(),"WARN");}
    }

    if(stroke&&stroke.enabled&&!strokeJSONFound&&!strokeControlFound){
        log("STROKE: No editable stroke field found; existing MOGRT outline preserved", "WARN");
    }
    if(!positionFound){
        capCrushTracePosition("capCrushApplyMogrt","TEXT_POSITION_PROPERTY_NOT_FOUND",{
            context:traceContext,positionLikeProperties:positionCandidates
        },"WARN");
    }
    return positionFound&&positionSetOk;
}

function capCrushBuildRenderItems(data){
    if(data&&data.renderItems&&data.renderItems.length) return data.renderItems;

    var out=[],captions=data&&data.captions?data.captions:[],mode=data&&data.mode?data.mode:"line";

    for(var i=0;i<captions.length;i++){
        var c=captions[i]||{},words=c.words||[],edits=c.wordEdits||{};

        // Fallback only: if page3 did not send renderItems, still create WORD items, never one line item.
        if(!words.length){
            var parts=String(c.text||"").replace(/^\s+|\s+$/g,"").split(/\s+/),count=Math.max(1,parts.length);
            words=[];
            for(var x=0;x<parts.length;x++){
                var ws=capCrushNum(c.start,0)+(capCrushNum(c.end,0)-capCrushNum(c.start,0))*(x/count);
                var we=capCrushNum(c.start,0)+(capCrushNum(c.end,0)-capCrushNum(c.start,0))*((x+1)/count);
                words.push({id:String(c.id||"c")+"_w"+x,text:parts[x],start:ws,end:we});
            }
        }

        for(var j=0;j<words.length;j++){
            var w=words[j]||{},e=edits[String(j)]||{},style=e.style||c.style||{},pos=e.position||w.position||c.position||{x:.5,y:.82};
            var important=e.important!==undefined?!!e.important:!!c.important;

            out.push({
                id:w.id||String(c.id||"c")+"_w"+j,
                parentId:c.id,
                wordIndex:j,
                text:String(w.text||""),
                important:important,
                start:mode==="line"?capCrushNum(c.start,0):capCrushNum(w.start,capCrushNum(c.start,0)),
                end:mode==="line"?capCrushNum(c.end,0):capCrushNum(w.end,capCrushNum(c.end,0)),
                position:pos,
                style:style,
                timingMode:mode
            });
        }
    }

    return out;
}


// Scale each imported 1920x1080 MOGRT to the actual sequence frame.
// Premiere TrackItem Motion settings (NOT the internal MOGRT Text Position).
function capCrushFitMogrtToSequence(item,seq,designWidth,designHeight,ctx){
    var result={ok:false,scaleSet:false,positionSet:false};
    try{
        var settings=seq.getSettings();
        var sw=capCrushNum(settings.videoFrameWidth,0),sh=capCrushNum(settings.videoFrameHeight,0);
        if(sw<=0||sh<=0) throw new Error("Sequence dimensions unavailable");
        designWidth=capCrushNum(designWidth,1920);
        designHeight=capCrushNum(designHeight,1080);
        if(designWidth<=0||designHeight<=0) throw new Error("Invalid MOGRT design dimensions");
        var scale=Math.min(sw/designWidth,sh/designHeight)*100;
        // Motion Position is already set by Premiere on insertion; never write pixel values to its normalized API.
        result.sequence=[sw,sh];result.design=[designWidth,designHeight];
        result.targetScale=scale;result.positionPolicy="preserve Premiere insertion value";
        if(!item||!item.components) throw new Error("TrackItem.components unavailable");
        var foundMotion=false;
        for(var i=0;i<item.components.numItems;i++){
            var comp=item.components[i],name="";
            try{name=String(comp.displayName).toLowerCase();}catch(e0){}
            if(name!=="motion"&&name!=="transform"&&name!=="bewegung") continue;
            foundMotion=true;
            for(var j=0;j<comp.properties.numItems;j++){
                var prop=comp.properties[j],pn="";
                try{pn=String(prop.displayName).toLowerCase();}catch(e1){}
                if(pn==="scale"||pn==="uniform scale"){
                    // 'Uniform Scale' is a boolean control, not the numeric Scale parameter.
                    if(pn!=="scale") continue;
                    try{result.beforeScale=prop.getValue();}catch(e2){}
                    try{prop.setValue(scale,true);result.scaleSet=true;}catch(e3){result.scaleError=e3.toString();}
                    try{result.afterScale=prop.getValue();}catch(e4){}
                }else if(pn==="position"){
                    try{result.beforePosition=prop.getValue();}catch(e5){}
                    // DO NOT call setValue on Motion Position: previously [sw/2,sh/2] caused 32767 saturation.
                    result.positionSet=true;
                    try{result.afterPosition=prop.getValue();}catch(e7){}
                }
            }
            break;
        }
        result.foundMotion=foundMotion;
        result.ok=result.scaleSet;
        capCrushTracePosition("capCrushFitMogrtToSequence",result.ok?"MOGRT_MOTION_FIT_APPLIED":"MOGRT_MOTION_FIT_FAILED",{
            context:ctx,result:result
        },result.ok?"INFO":"WARN");
    }catch(e){
        result.error=e.toString();
        capCrushTracePosition("capCrushFitMogrtToSequence","MOGRT_MOTION_FIT_EXCEPTION",{
            context:ctx,error:result.error
        },"ERROR");
    }
    return result;
}

function capCrushPickMogrt(template,seq){
    template=template||{};
    var s=seq.getSettings(),sw=capCrushNum(s.videoFrameWidth,1920),sh=capCrushNum(s.videoFrameHeight,1080);
    var explicit=template.mogrtPath?new File(template.mogrtPath):null;
    if(explicit&&explicit.exists){
        var matched=/modele-(\d+)x(\d+)-texte\.mogrt$/i.exec(explicit.name);
        return {path:explicit.fsName,width:matched?Number(matched[1]):1920,height:matched?Number(matched[2]):1080};
    }
    var known=[[1080,1080],[1080,1920],[1920,1080],[1920,1920],[2160,2160],[2160,3840],[3840,2160],[3840,3840]];
    var folders=[];
    if(template.mogrtFolder)folders.push(new Folder(template.mogrtFolder));
    folders.push(new File(CAPCRUSH_MOGRT_PATH).parent);
    try{var ext=new File($.fileName).parent.parent;folders.push(new Folder(ext.fsName+"/assets"));folders.push(new Folder(ext.fsName+"/assets/mogrt"));}catch(e){}
    var best=null,score=1e10;
    for(var d=0;d<folders.length;d++){
        if(!folders[d].exists)continue;
        for(var i=0;i<known.length;i++){
            var w=known[i][0],h=known[i][1];
            var file=new File(folders[d].fsName+"/modele-"+w+"x"+h+"-texte.mogrt");
            if(!file.exists)continue;
            var ratioDifference=Math.abs(Math.log((w/h)/(sw/sh)));
            var scaleDifference=Math.abs(Math.log((w*h)/(sw*sh)));
            var rank=ratioDifference*1000+scaleDifference;
            if(rank<score){score=rank;best={path:file.fsName,width:w,height:h};}
        }
    }
    if(best)return best;
    var fallback=new File(CAPCRUSH_MOGRT_PATH);
    return {path:fallback.fsName,width:1920,height:1080};
}

// ===== CapCrush layer planner + media handoff (keeps word X/Y untouched) =====
function capCrushIsEmojiOnly(text){
    text=String(text||"").replace(/\s/g,"");if(!text)return false;
    // Emoji surrogates, symbols, variation selectors, keycaps and ZWJ.
    return /[\uD83C-\uDBFF\u2600-\u27BF\u00A9\u00AE]/.test(text)&&
           !/[a-zA-Z\u0600-\u06FF]/.test(text);
}
function capCrushReadUtf8Json(file){
    if(!file||!file.exists)return null;
    file.encoding="UTF-8";if(!file.open("r"))return null;
    var text=file.read();file.close();
    text=String(text).replace(/^\uFEFF/,"");return JSON.parse(text);
}
function capCrushWriteUtf8Json(file,obj){
    file.encoding="UTF-8";
    if(!file.open("w"))throw new Error("Cannot write "+file.fsName);
    file.write("\uFEFF"+capCrushJson(obj));file.close();
}
function capCrushSafeMediaPath(b){
    var candidate=b.localPath||b.downloadedPath||b.filePath||b.mediaPath||"";
    if(!candidate&&b.selectedContent){var c=b.selectedContent;candidate=c.localPath||c.filePath||c.downloadedPath||"";}
    return candidate&&new File(candidate).exists?new File(candidate).fsName:"";
}
function capCrushBrollSelectedURL(b){
    if(b.selectedUrl)return String(b.selectedUrl);
    var content=(b.contents||[])[capCrushNum(b.selectedContentIndex,0)]||b.selectedContent||{};
    if(typeof content==="string")return content;
    var v=content.videos||{},s=v.medium||v.small||v.large||{};
    return content.videourl||content.videoUrl||content.video_url||content.imgurl||
           content.imageUrl||content.largeImageURL||content.url||s.url||"";
}
function capCrushActiveBrolls(data){
    var source=data&&data.brolls&&data.brolls.length?data.brolls:data&&data.apiBrolls||[];
    var active=[];
    for(var i=0;i<source.length;i++){
        var b=source[i];if(!b||b.enabled!==true)continue;
        var a=capCrushNum(b.start,NaN),z=capCrushNum(b.end,NaN);
        if(!(a>=0&&z>a)){log("Invalid B-roll interval: "+String(b.id),"WARN");continue;}
        active.push({key:String(b.id!=null?b.id:"broll_"+i)+"_"+i,original:b,start:a,end:z,
            url:capCrushBrollSelectedURL(b),localPath:capCrushSafeMediaPath(b),slot:0});
    }
    active.sort(function(a,b){return a.start-b.start;});
    var ends=[];
    for(var j=0;j<active.length;j++){
        var slot=0;while(slot<ends.length&&active[j].start<ends[slot]-.001)slot++;
        if(slot===ends.length)ends.push(active[j].end);else ends[slot]=active[j].end;
        active[j].slot=slot;
    }
    return {items:active,slots:Math.max(1,ends.length)};
}
// The CEP Page3 JavaScript has already saved the selected B-Rolls and emoji
// images to disk and writes their localPath into the final JSON. No Python or
// shell process is launched by Premiere ExtendScript.
function capCrushPrepareMedia(data,brollPlan,items,design){
    var result={broll:{},emoji:{},errors:[]};
    for(var i=0;i<brollPlan.items.length;i++){
        var b=brollPlan.items[i];
        var file=capCrushSafeMediaPath(b.original);
        if(file){result.broll[b.key]=file;}
        else result.errors.push("B-Roll "+b.key+" is not prepared; use Page3 Apply to Timeline to download selected media first.");
    }
    for(var j=0;j<items.length;j++){
        var w=items[j]||{};
        if(!w.isEmoji&&!w.skipTextColor&&!capCrushIsEmojiOnly(w.text))continue;
        var asset=String(w.localPath||w.emojiPath||"");
        if(asset&&new File(asset).exists)result.emoji[String(j)]=new File(asset).fsName;
        else result.errors.push("Emoji "+j+" has no local PNG. Page3 Canvas rendering may have failed: "+String(w.text||""));
    }
    return result;
}
function capCrushFindProjectMedia(parent,path){
    if(!parent)return null;
    try{if(parent.getMediaPath&&String(parent.getMediaPath()).toLowerCase()===String(path).toLowerCase())return parent;}catch(ignore){}
    try{if(parent.children)for(var i=0;i<parent.children.numItems;i++){
        var match=capCrushFindProjectMedia(parent.children[i],path);if(match)return match;
    }}catch(ignore2){}
    return null;
}
function capCrushImportMedia(path){
    var file=new File(path);if(!file.exists)throw new Error("Media file missing: "+path);
    var item=capCrushFindProjectMedia(app.project.rootItem,file.fsName);if(item)return item;
    if(app.project.importFiles([file.fsName],true,app.project.rootItem,false)===false)
        throw new Error("Media import failed: "+file.fsName);
    item=capCrushFindProjectMedia(app.project.rootItem,file.fsName);
    if(!item)throw new Error("Imported media not found in Project panel: "+file.fsName);
    return item;
}
function capCrushRenameClip(item,name){
    if(!item)return false;
    try{item.name=String(name||"").substr(0,150);return String(item.name)===String(name||"").substr(0,150);}
    catch(e){log("Timeline clip name not writable: "+e.toString(),"WARN");return false;}
}
function capCrushSetScale(item,percent){
    try{if(!item||!item.components)return false;
        for(var i=0;i<item.components.numItems;i++){
            var c=item.components[i];
            if(String(c.displayName).toLowerCase()!=="motion")continue;
            for(var j=0;j<c.properties.numItems;j++){
                var p=c.properties[j];if(String(p.displayName).toLowerCase()==="scale"){
                    p.setValue(Math.max(1,capCrushNum(percent,100)),true);return true;
                }
            }
        }
    }catch(e){log("Scale not applied: "+e.toString(),"WARN");}
    return false;
}
function capCrushPickNamedMogrt(variant,seq,template){
    var settings=seq.getSettings(),sw=capCrushNum(settings.videoFrameWidth,1920),sh=capCrushNum(settings.videoFrameHeight,1080);
    var explicit=variant==="degrade"?(template.gradientMogrtPath||template.degradeMogrtPath):template.backgroundMogrtPath;
    if(explicit&&new File(explicit).exists){
        var match=/(\d+)x(\d+)/i.exec(String(explicit));
        return {path:new File(explicit).fsName,width:match?Number(match[1]):sw,height:match?Number(match[2]):sh};
    }
    var folder=new File(CAPCRUSH_MOGRT_PATH).parent,dirs=[folder];
    try{var root=new File($.fileName).parent.parent;dirs.push(new Folder(root.fsName+"/assets"));dirs.push(new Folder(root.fsName+"/assets/mogrt"));}catch(ignore){}
    if(template.mogrtFolder)dirs.unshift(new Folder(template.mogrtFolder));
    var sizes=[[1080,1080],[1080,1920],[1920,1080],[1920,1920],[2160,2160],[2160,3840],[3840,2160],[3840,3840]];
    var endings=variant==="degrade"?["degrade","gradient","dégradé"]:["fond"];
    var best=null,score=1e30;
    for(var d=0;d<dirs.length;d++)if(dirs[d].exists)for(var k=0;k<sizes.length;k++){
        var w=sizes[k][0],h=sizes[k][1];
        for(var e=0;e<endings.length;e++){
            var file=new File(dirs[d].fsName+"/modele-"+w+"x"+h+"-"+endings[e]+".mogrt");
            if(!file.exists)continue;
            var rank=Math.abs(Math.log((w/h)/(sw/sh)))*1000+Math.abs(Math.log((w*h)/(sw*sh)));
            if(rank<score){score=rank;best={path:file.fsName,width:w,height:h};}
        }
    }
    return best;
}
function capCrushApplyFondMogrt(component,current,template){
    if(!component||!component.properties)return false;
    var bg=template.background||{},color=capCrushHex(bg.color||"#000000");
    var pos=[current.posX,current.posY],size=capCrushNum(current.style.size,100);
    var padding=capCrushNum(bg.padding,size*.18);
    var approximateWidth=capCrushNum(current.wordWidth,0);
    if(approximateWidth<=0)approximateWidth=Math.max(size*.5,String(current.text||"").length*size*.57);
    var dims=[Math.max(1,approximateWidth+2*padding),Math.max(1,size*1.12+2*padding)];
    for(var i=0;i<component.properties.numItems;i++){
        var p=component.properties[i],dn=String(p.displayName||"").toLowerCase();
        if(dn.indexOf("fond position")>=0||dn==="background position")capCrushSafeSet(p,pos);
        else if(dn==="largeur"||dn==="width")capCrushSafeSet(p,dims[0]);
        else if(dn==="hauteur"||dn==="height")capCrushSafeSet(p,dims[1]);
        else if(dn.indexOf("fond 1 opacit")>=0||dn==="background opacity")capCrushSafeSet(p,capCrushNum(bg.opacity,75));
        else if(dn.indexOf("arrondi")>=0||dn==="corner radius")capCrushSafeSet(p,capCrushNum(bg.cornerRadius,capCrushNum(bg.radius,12)));
        else if((dn==="fond rouge"||dn==="background red"))capCrushSafeSet(p,color.r);
        else if((dn==="fond vert"||dn==="background green"))capCrushSafeSet(p,color.g);
        else if((dn==="fond bleu"||dn==="background blue"))capCrushSafeSet(p,color.b);
        // Keep the separate FOND anchored beneath its text, without adding
        // the template's default slide/zoom animation to the background.
        else if(dn.indexOf("anim glisser")>=0&&dn.indexOf("dur")>=0)capCrushSafeSet(p,0);
        else if(dn.indexOf("anim zoom")>=0&&dn.indexOf("dur")>=0)capCrushSafeSet(p,0);
        else if(dn.indexOf("anim flou")>=0&&dn.indexOf("dur")>=0)capCrushSafeSet(p,0);
    }
    return true;
}
function capCrushUniqueBackgroundItems(items){
    var seen={},out=[];
    for(var i=0;i<items.length;i++){
        var item=items[i],key=String(item.parentId||"")+"|"+String(item.wordIndex);
        if(seen[key])continue;
        seen[key]=true;out.push(item);
    }
    return out;
}
function ccKeys(obj) {
    var out = [];
    if (!obj || typeof obj !== "object") return out;
    for (var k in obj) {
        if (obj.hasOwnProperty(k)) out.push(k);
    }
    return out;
}

function addCaptions(inputList, template, data) {
    var ccStage = "INIT";
    var exportStartMs = (new Date()).getTime();
    var notes = [];
    var errors = [];
    var created = 0, failed = 0, brollCreated = 0, bgCreated = 0, emojiCreated = 0;
    var sfxContext = null;
    var total = 0;

    function ccLogSafe(msg, level) {
        try {
            if (typeof log === "function") {
                log(msg, level || "INFO");
            } else if (typeof cclog === "function") {
                cclog("[" + (level || "INFO") + "] " + msg);
            }
        } catch (eLog) {}
        try {
            if (typeof $.writeln === "function") {
                $.writeln("[CapCrush][" + (level || "INFO") + "] " + msg);
            }
        } catch (eWr) {}
    }

    // Estimate an ink box only if page3 did not supply its exact dimensions.
    function capCrushApproxInkShape(txt) {
        txt = String(txt || "");
        if (/[^\x00-\x7F]/.test(txt)) return { rise: 0.72, descend: 0 };
        var rise = /[A-Z0-9]/.test(txt) ? 0.73 :
                 /[bdfhklt]/.test(txt) ? 0.72 :
                 /[ij]/.test(txt) ? 0.68 : 0.53;
        var descend = /[gjpqyQ]/.test(txt) ? 0.22 : 0;
        return { rise: rise, descend: descend };
    }

    // Get each word's visible glyph height in MOGRT design pixels.
    function capCrushWordInkHeight(item, defaultSize) {
        var style = item && item.style ? item.style : {};
        var designFontSize = Math.max(1, capCrushNum(style.size, defaultSize));
        var m = item && item.inkMetrics ? item.inkMetrics : null;
        var measureFontSize = m ? capCrushNum(m.fontSizePx, 0) : 0;
        var scale = measureFontSize > 0 ? designFontSize / measureFontSize : 1;
        var h = NaN, source = "";
        if (m) {
            var keys = ["inkHeightPx", "glyphHeightPx", "actualBoundingBoxHeight", "heightPx"];
            for (var k = 0; k < keys.length; k++) {
                var v = capCrushNum(m[keys[k]], NaN);
                if (isFinite(v) && v > 0) { h = v; source = keys[k]; break; }
            }
            if (!isFinite(h)) {
                var a = capCrushNum(m.ascentPx, capCrushNum(m.actualBoundingBoxAscent, NaN));
                var d = capCrushNum(m.descentPx, capCrushNum(m.actualBoundingBoxDescent, NaN));
                if (isFinite(a) && isFinite(d) && a >= 0 && d >= 0) {
                    h = a + d; source = "ascent+descent";
                }
            }
            if (isFinite(h)) return { height: h * scale, source: source };

            var above = capCrushNum(m.aboveBaselinePx, NaN);
            if (isFinite(above)) {
                var shape = capCrushApproxInkShape(item.text);
                var estimate = 2 * (shape.rise * designFontSize - above * scale);
                estimate = capCrushClamp(estimate, designFontSize * 0.3, designFontSize * 1.5);
                return { height: estimate, source: "aboveBaselinePx+approxAscent" };
            }
        }

        var approx = capCrushApproxInkShape(item && item.text);
        return { height: designFontSize * (approx.rise + approx.descend), source: "font-shape-fallback" };
    }

    try {
        ccStage = "VALIDATE_SEQ_AND_INPUT";
        var seq = app.project && app.project.activeSequence;
        if (!seq) {
            ccLogSafe("addCaptions aborted: No active sequence.", "ERROR");
            return { ok: false, error: "No active sequence." };
        }
        if (!inputList || !inputList.length) {
            ccLogSafe("addCaptions aborted: No word render items in final JSON.", "ERROR");
            return { ok: false, error: "No word render items in final JSON." };
        }

        template = template || {};
        data = data || {};

        ccStage = "PICK_MOGRTS";
        var chosenMogrt = capCrushPickMogrt(template, seq);
        ccLogSafe("PICK_TEXT_MOGRT | path=" + (chosenMogrt && chosenMogrt.path) +
            " size=" + (chosenMogrt && chosenMogrt.width) + "x" + (chosenMogrt && chosenMogrt.height), "INFO");
        if (!chosenMogrt || !new File(chosenMogrt.path).exists) {
            var missingTextErr = "TEXT MOGRT missing: " + (chosenMogrt && chosenMogrt.path);
            ccLogSafe(missingTextErr, "ERROR");
            return { ok: false, error: missingTextErr };
        }

        var brollPlan = capCrushActiveBrolls(data);
        ccLogSafe("BROLL_PLAN | slots=" + (brollPlan && brollPlan.slots) +
            " items=" + (brollPlan && brollPlan.items ? brollPlan.items.length : 0), "INFO");

        var background = template.background || {};
        var backgroundOn = (background.mode === "solid" || (!background.mode && background.enabled === true)) && background.enabled !== false;
        var fondMogrt = backgroundOn ? capCrushPickNamedMogrt("fond", seq, template) : null;
        ccLogSafe("BACKGROUND_PLAN | enabled=" + backgroundOn +
            " fondPath=" + (fondMogrt ? fondMogrt.path : "none"), "INFO");

        // One template-level decision for the entire export. Do not switch MOGRT
        // per word based on color1/color2: mixed TEXT/DEGRADE anchors break spacing.
        var useDegrade = (template.gradient === true);
        var maxWordIndex = 0, hasHighlight = false;
        for (var j = 0; j < inputList.length; j++) {
            var raw = inputList[j] || {}, wi = parseInt(raw.wordIndex, 10);
            if (isNaN(wi) || wi < 0) wi = 0;
            if (wi > maxWordIndex) maxWordIndex = wi;
            if (raw.layer === "highlight") hasHighlight = true;
        }

        var gradientMogrt = useDegrade ? capCrushPickNamedMogrt("degrade", seq, template) : null;
        ccLogSafe("TEMPLATE_FLAGS | useDegrade=" + useDegrade +
            " degradePath=" + (gradientMogrt ? gradientMogrt.path : "none") +
            " maxWordIndex=" + maxWordIndex + " hasHighlight=" + hasHighlight, "INFO");

        if (useDegrade && !gradientMogrt) {
            var degErr = "Template gradient=true but DEGRADE MOGRT missing. Set template.gradientMogrtPath or add modele-WxH-degrade.mogrt.";
            ccLogSafe(degErr, "ERROR");
            return { ok: false, error: degErr };
        }
        if (backgroundOn && !fondMogrt) {
            var fondErr = "Background enabled but FOND MOGRT missing. Set template.backgroundMogrtPath or add modele-WxH-fond.mogrt.";
            ccLogSafe(fondErr, "ERROR");
            return { ok: false, error: fondErr };
        }

        ccStage = "PREPARE_MEDIA";
        var prepared = capCrushPrepareMedia(data, brollPlan, inputList, chosenMogrt) || {};
        notes = prepared.errors ? prepared.errors.slice(0) : [];
        ccLogSafe("MEDIA_PREPARE_DONE | brolls=" + ccKeys(prepared.broll).length +
    " emojis=" + ccKeys(prepared.emoji).length +
    " warnings=" + notes.length, "INFO");
        for (j = 0; j < notes.length; j++) ccLogSafe("MEDIA_PREPARE: " + notes[j], "WARN");

        var textSlots = (maxWordIndex + 1) * (hasHighlight ? 2 : 1);
        var bgSlots = backgroundOn ? maxWordIndex + 1 : 0;

        // Track order from bottom up: existing content | B-roll | FOND | caption / DEGRADE.
        // Reserve at least one empty new track immediately ABOVE the original highest track.
        ccStage = "ALLOCATE_TRACKS";
        var base = seq.videoTracks.numTracks;
        total = brollPlan.slots + bgSlots + textSlots;
        ccLogSafe("TRACK_ALLOC_REQ | seq=" + seq.name +
            " pproVersion=" + (app.version || "unknown") +
            " originalTracks=" + base + " totalNew=" + total +
            " (broll=" + brollPlan.slots + ", bg=" + bgSlots + ", text=" + textSlots + ")", "INFO");

        var creation = addVideoTracks(total);
        ccLogSafe("TRACK_ALLOC_RES | " + creation, creation.indexOf("SUCCESS") === 0 ? "INFO" : "ERROR");
        if (creation.indexOf("SUCCESS") !== 0) return { ok: false, error: creation };
        if (seq.videoTracks.numTracks < base + total) {
            var mismatchErr = "Track allocation mismatch; expected " + total + " new tracks, got " + (seq.videoTracks.numTracks - base);
            ccLogSafe(mismatchErr, "ERROR");
            return { ok: false, error: mismatchErr };
        }

        var brollBase = base, bgBase = base + brollPlan.slots, captionBase = bgBase + bgSlots;
        var tracks = seq.videoTracks;
        var mediaCache = {}, mogrtItems = {};

        capCrushTracePosition("addCaptions", "LAYER_PLAN", {
            originalTracks: base, newTracks: total,
            brollBase: brollBase, backgroundBase: bgBase, captionBase: captionBase,
            brollSlots: brollPlan.slots, backgroundSlots: bgSlots, captionSlots: textSlots,
            existingTrackSafety: "Only new tracks are writable"
        });

        // 1. B-rolls FIRST. Protect all existing tracks.
        ccStage = "BROLL_LOOP";
        for (var b = 0; b < brollPlan.items.length; b++) {
            var roll = brollPlan.items[b];
            var filePath = (prepared.broll && prepared.broll[roll.key]) || roll.localPath || "";
            ccLogSafe("BROLL_START | idx=" + b + " key=" + roll.key + " slot=" + roll.slot + " path=" + filePath, "INFO");
            if (!filePath || !new File(filePath).exists) {
                failed++;
                var bMiss = "B-roll " + roll.key + " localPath missing; prepare assets in Page3 first";
                errors.push(bMiss);
                ccLogSafe("BROLL_SKIP | " + bMiss, "WARN");
                continue;
            }
            try {
                var projectMedia = capCrushImportMedia(filePath);
                var ti = brollBase + roll.slot, track = tracks[ti];
                track.overwriteClip(projectMedia, roll.start);
                var inserted = findItemAtTime(track, roll.start);
                if (!inserted) throw new Error("B-roll TrackItem not found on V" + (ti + 1));
                if (!capCrushSetItemEnd(inserted, roll.end)) {
                    ccLogSafe("B-roll duration could not be trimmed precisely: " + roll.key, "WARN");
                }
                capCrushSetScale(inserted, capCrushNum(roll.original && roll.original.scale, 100));
                capCrushRenameClip(inserted, String((roll.original && roll.original.id) || roll.key));
                brollCreated++;
                ccLogSafe("BROLL inserted | " + roll.key + " | V" + (ti + 1) + " | " + roll.start + "-" + roll.end, "INFO");
            } catch (rollError) {
                failed++;
                var rErr = "B-roll " + roll.key + " (line=" + (rollError && rollError.line) + "): " + rollError.toString();
                errors.push(rErr);
                ccLogSafe("BROLL_ERROR | " + rErr, "ERROR");
            }
        }

        // 2. Background graphics BELOW captions, ABOVE B-roll.
        ccStage = "BACKGROUND_LOOP";
        if (backgroundOn) {
            var backgrounds = capCrushUniqueBackgroundItems(inputList);
            ccLogSafe("BG_COUNT | " + backgrounds.length, "INFO");
            for (b = 0; b < backgrounds.length; b++) {
                var bgRaw = backgrounds[b] || {}, bgi = parseInt(bgRaw.wordIndex, 10);
                if (isNaN(bgi) || bgi < 0) bgi = 0;
                var bgTrackIndex = bgBase + bgi, bgItem = null;
                var bgCurrent = {
                    text: String(bgRaw.text || ""),
                    start: capCrushNum(bgRaw.start, 0),
                    end: capCrushNum(bgRaw.end, 0),
                    posX: capCrushClamp(capCrushNum(bgRaw.position && bgRaw.position.x, 0.5), 0, 1),
                    posY: capCrushClamp(capCrushNum(bgRaw.position && bgRaw.position.y, 0.82), 0, 1),
                    style: bgRaw.style || {},
                    wordWidth: bgRaw.wordWidth
                };
                try {
                    var bgKey = fondMogrt.path;
                    if (!mogrtItems[bgKey]) {
                        var bgTime = new Time();
                        bgTime.seconds = bgCurrent.start;
                        ccLogSafe("BG_IMPORT_MGT | idx=" + b + " V" + (bgTrackIndex + 1) + " ticks=" + bgTime.ticks + " path=" + bgKey, "INFO");
                        bgItem = seq.importMGT(bgKey, bgTime.ticks, bgTrackIndex, 0);
                        if (bgItem && bgItem.projectItem) mogrtItems[bgKey] = bgItem.projectItem;
                    } else {
                        ccLogSafe("BG_OVERWRITE_CACHED | idx=" + b + " V" + (bgTrackIndex + 1) + " start=" + bgCurrent.start, "INFO");
                        tracks[bgTrackIndex].overwriteClip(mogrtItems[bgKey], bgCurrent.start);
                        bgItem = findItemAtTime(tracks[bgTrackIndex], bgCurrent.start);
                    }
                    if (!bgItem) throw new Error("FOND insert failed");
                    capCrushSetItemEnd(bgItem, bgCurrent.end);
                    capCrushFitMogrtToSequence(bgItem, seq, fondMogrt.width, fondMogrt.height, { text: bgCurrent.text, kind: "background" });
                    if (bgItem.getMGTComponent) capCrushApplyFondMogrt(bgItem.getMGTComponent(), bgCurrent, template);
                    capCrushRenameClip(bgItem, bgCurrent.text + "_background");
                    bgCreated++;
                    ccLogSafe("BG inserted | " + bgCurrent.text + " | V" + (bgTrackIndex + 1) + " | " + bgCurrent.start + "-" + bgCurrent.end, "INFO");
                } catch (bgError) {
                    failed++;
                    var bErr = "Background '" + bgCurrent.text + "' (line=" + (bgError && bgError.line) + "): " + bgError.toString();
                    errors.push(bErr);
                    ccLogSafe("BG_ERROR | " + bErr, "ERROR");
                }
            }
        }

        // 3. Important word sounds: use Page3 selected sound, fallback original Bubble Pop.
        ccStage = "SFX_INIT";
        var hasImportant = false;
        for (j = 0; j < inputList.length; j++) {
            if (inputList[j] && inputList[j].important) { hasImportant = true; break; }
        }
        ccLogSafe("SFX_CHECK | hasImportant=" + hasImportant +
            " soundPath=" + (data.selectedSound && data.selectedSound.path ? data.selectedSound.path : "default"), "INFO");
        if (hasImportant) {
            try {
                sfxContext = capCrushCreateImportantAudioContext(data.selectedSound && data.selectedSound.path);
                ccLogSafe("SFX_INIT_OK", "INFO");
            } catch (sfxError) {
                ccLogSafe("SFX initialization failed: " + sfxError.toString(), "WARN");
            }
        }

        // Diagnostic bypass: no host-side Y calculation when the flag is false.
        ccStage = "VISUAL_INK_CENTER_FIX";
        if (typeof CAPCRUSH_VISUAL_INK_CENTER_FIX !== "undefined" && CAPCRUSH_VISUAL_INK_CENTER_FIX) {
            var ccRows = {};
            var ccHeight = Math.max(1, capCrushNum(chosenMogrt.height, 1080));
            var ccDefaultFontSize = capCrushNum(template.text && template.text.size, 100);

            for (var ai = 0; ai < inputList.length; ai++) {
                var aw = inputList[ai];
                if (!aw || !aw.position) continue;
                var key = String(aw.parentId || aw.id || ai);
                var y = capCrushNum(aw.position.y, 0.82);
                var size = capCrushNum(aw.style && aw.style.size, ccDefaultFontSize);
                var tolerance = Math.max(0.008, Math.min(0.03, size * 0.25 / ccHeight));
                if (!ccRows[key]) ccRows[key] = [];
                var groups = ccRows[key], group = null;
                for (var ri = 0; ri < groups.length; ri++) {
                    if (Math.abs(groups[ri].anchor - y) <= tolerance) { group = groups[ri]; break; }
                }
                if (!group) { group = { anchor: y, items: [] }; groups.push(group); }
                group.items.push(aw);
            }
            ccLogSafe("INK_GROUP_DONE | keys=" + ccKeys(ccRows).length, "INFO");
        } else {
            capCrushTracePosition("addCaptions", "PAGE3_POSITION_PASSTHROUGH", {
                itemCount: inputList.length,
                explanation: "Host Y grouping and ink compensation skipped; X/Y from page3 renderItems passed unchanged."
            });
        }

        // 4. Caption MOGRTs above all backgrounds; don't alter precomputed Page3 positions.
        ccStage = "CAPTION_LOOP";
        for (j = 0; j < inputList.length; j++) {
            var rawItem = inputList[j] || {};
            var wordIndex = parseInt(rawItem.wordIndex, 10);
            if (isNaN(wordIndex) || wordIndex < 0) wordIndex = 0;
            var current = {
                text: String(rawItem.text || ""),
                start: Math.max(0, capCrushNum(rawItem.start, 0)),
                end: Math.max(0, capCrushNum(rawItem.end, 0)),
                important: !!rawItem.important,
                posX: rawItem.position && rawItem.position.x !== undefined ? capCrushClamp(capCrushNum(rawItem.position.x, 0.5), 0, 1) : 0.5,
                posY: rawItem.position && rawItem.position.y !== undefined ? capCrushClamp(capCrushNum(rawItem.position.y, 0.82), 0, 1) : 0.82,
                style: rawItem.style || {},
                wordIndex: wordIndex,
                parentId: rawItem.parentId,
                timingMode: rawItem.timingMode || "line",
                skipTextColor: !!rawItem.skipTextColor,
                isEmoji: !!rawItem.isEmoji,
                gradientAngle: rawItem.gradientAngle
            };
            if (current.end <= current.start) current.end = current.start + 0.05;

            ccStage = "WORD_" + j + "_INK_FIX";
            var inkFixOn = useDegrade
                ? (typeof CAPCRUSH_INK_FIX_DEGRADE !== "undefined" && CAPCRUSH_INK_FIX_DEGRADE)
                : (typeof CAPCRUSH_INK_FIX_TEXT !== "undefined" && CAPCRUSH_INK_FIX_TEXT);
            if (inkFixOn && !current.isEmoji && !current.skipTextColor && !capCrushIsEmojiOnly(current.text) &&
                rawItem.inkMetrics && rawItem.inkRef &&
                isFinite(Number(rawItem.inkMetrics.aboveBaselinePx)) && isFinite(Number(rawItem.inkRef.aboveBaselinePx))) {
                var inkH = capCrushNum((useDegrade ? gradientMogrt : chosenMogrt).height, 1080);
                var inkFs = capCrushNum(rawItem.inkMetrics.fontSizePx, 0);
                var inkScale = inkFs > 0 ? capCrushNum(current.style.size, inkFs) / inkFs : 1;
                var inkShift = (Number(rawItem.inkRef.aboveBaselinePx) - Number(rawItem.inkMetrics.aboveBaselinePx)) * inkScale / inkH;
                current.posY = capCrushClamp(current.posY + inkShift, 0, 1);
                ccLogSafe("INK_FIX | " + current.text + " | shiftY=" + inkShift.toFixed(5), "INFO");
            }

            var layerOffset = (hasHighlight && rawItem.layer === "highlight") ? (maxWordIndex + 1) : 0;
            var targetIndex = captionBase + wordIndex + layerOffset;
            var targetTrack = tracks[targetIndex], item = null;

            ccLogSafe("WORD_START | j=" + j + " text='" + current.text + "' V" + (targetIndex + 1) +
                " start=" + current.start + " end=" + current.end +
                " isEmoji=" + current.isEmoji + " layer=" + (rawItem.layer || "base"), "INFO");

            try {
                var emojiFile = prepared.emoji && prepared.emoji[String(j)];
                if (emojiFile && new File(emojiFile).exists) {
                    ccStage = "WORD_" + j + "_EMOJI_IMPORT";
                    var emojiItem = capCrushImportMedia(emojiFile);
                    targetTrack.overwriteClip(emojiItem, current.start);
                    item = findItemAtTime(targetTrack, current.start);
                    if (!item) throw new Error("Emoji image insert failed");
                    capCrushSetItemEnd(item, current.end);
                    capCrushFitMogrtToSequence(item, seq,
                        capCrushNum(rawItem.assetCanvasWidth, chosenMogrt.width),
                        capCrushNum(rawItem.assetCanvasHeight, chosenMogrt.height),
                        { text: current.text, kind: "emoji" });
                    capCrushRenameClip(item, current.text);
                    emojiCreated++;
                    created++;
                    ccLogSafe("EMOJI_OK | j=" + j + " text='" + current.text + "' V" + (targetIndex + 1), "INFO");
                } else {
                    if (current.isEmoji || current.skipTextColor || capCrushIsEmojiOnly(current.text)) {
                        ccLogSafe("Emoji raster fallback unavailable; attempting original MOGRT: " + current.text, "WARN");
                    }
                    var kind = useDegrade ? gradientMogrt : chosenMogrt;
                    var path = kind.path;
                    var t = new Time();
                    t.seconds = current.start;

                    if (!mogrtItems[path]) {
                        ccStage = "WORD_" + j + "_IMPORT_MGT";
                        ccLogSafe("IMPORT_MGT_CALL | j=" + j + " V" + (targetIndex + 1) +
                            " ticks=" + t.ticks + " typeTicks=" + (typeof t.ticks) + " path=" + path, "INFO");
                        item = seq.importMGT(path, t.ticks, targetIndex, 0);
                        if (item && item.projectItem) {
                            mogrtItems[path] = item.projectItem;
                            ccLogSafe("MGT_CACHED | path=" + path + " item=" + item.projectItem.name, "INFO");
                        }
                    } else {
                        ccStage = "WORD_" + j + "_OVERWRITE_MGT";
                        ccLogSafe("OVERWRITE_MGT_CALL | j=" + j + " V" + (targetIndex + 1) + " start=" + current.start, "INFO");
                        targetTrack.overwriteClip(mogrtItems[path], current.start);
                        item = findItemAtTime(targetTrack, current.start);
                    }

                    if (!item) throw new Error("Text MOGRT not inserted on V" + (targetIndex + 1));

                    ccStage = "WORD_" + j + "_SET_END_FIT";
                    capCrushSetItemEnd(item, current.end);
                    capCrushFitMogrtToSequence(item, seq, kind.width, kind.height, {
                        parentId: current.parentId, wordIndex: current.wordIndex, text: current.text, trackIndex: targetIndex
                    });

                    ccStage = "WORD_" + j + "_APPLY_MGT";
                    if (!item.getMGTComponent) throw new Error("getMGTComponent unavailable");
                    var mgt = item.getMGTComponent();
                    if (!mgt) throw new Error("MGT Component NULL");
                    var positionApplied = capCrushApplyMogrt(mgt, current, template);
                    if (!positionApplied) ccLogSafe("Text position could not be verified: " + current.text, "WARN");

                    capCrushRenameClip(item, current.text);
                    created++;
                }

                if (current.important && sfxContext && rawItem.layer !== "base") {
                    ccStage = "WORD_" + j + "_SFX";
                    capCrushInsertImportantWordSound(sfxContext, current.start, current.text);
                    ccLogSafe("SFX_OK | j=" + j + " text='" + current.text + "' at=" + current.start, "INFO");
                }

                ccLogSafe("Created WORD | " + current.text + " | V" + (targetIndex + 1) +
                    " | x=" + current.posX + " y=" + current.posY + " fontSize=" + current.style.size, "INFO");
            } catch (itemError) {
                failed++;
                var msg = "Word " + j + " @ " + ccStage + " line=" + (itemError && itemError.line) + ": " + itemError;
                errors.push(msg);
                ccLogSafe("Word error " + msg, "ERROR");
            }
        }

        if (sfxContext && sfxContext.errors && sfxContext.errors.length) {
            for (j = 0; j < sfxContext.errors.length; j++) {
                notes.push(sfxContext.errors[j]);
                ccLogSafe("SFX_ERR | " + sfxContext.errors[j], "WARN");
            }
        }

        var elapsedMs = (new Date()).getTime() - exportStartMs;
        var summaryMsg = "CapCrush: " + brollCreated + " B-roll(s), " + bgCreated + " background(s), " + created + " caption item(s).";
        ccLogSafe("EXPORT_END | ok=" + (created > 0) + " elapsedMs=" + elapsedMs +
            " created=" + created + " emoji=" + emojiCreated + " broll=" + brollCreated +
            " bg=" + bgCreated + " failed=" + failed, created > 0 ? "INFO" : "WARN");

        return {
            ok: created > 0,
            created: created,
            emojiCreated: emojiCreated,
            brollCreated: brollCreated,
            backgroundCreated: bgCreated,
            failed: failed,
            tracksCreated: total,
            errors: errors,
            warnings: notes,
            error: errors.length ? errors[0] : (created > 0 ? "" : "No items created."),
            message: summaryMsg
        };
    } catch (e) {
        ccLogSafe("FATAL_ERROR @ " + ccStage + " line=" + (e && e.line) + ": " + e.toString(), "ERROR");
        return { ok: false, error: e.toString(), line: e.line, stage: ccStage };
    }
}
function capCrushReceiveFinalJSONFile(path){
    try{
        initLogger();
        var file=new File(path);
        if(!file.exists) return capCrushJson({ok:false,error:"Final JSON file not found: "+path});
        file.encoding="UTF-8";
        if(!file.open("r"))return capCrushJson({ok:false,error:"Could not open UTF-8 final JSON."});
        var raw=file.read();file.close();
        var data=JSON.parse(String(raw).replace(/^\uFEFF/,""));
        CAPCRUSH_LAST_FINAL_JSON=data;

        var inputList=capCrushBuildRenderItems(data);
        var diagnostics=data.positionDiagnostics||[];
        capCrushTracePosition("capCrushReceiveFinalJSONFile","POSITION_JSON_LOADED",{
            path:path,renderItemCount:inputList.length,diagnosticCount:diagnostics.length,
            note:"Position logs below are generated in page3.js at export, not on mouse actions."
        });
        for(var d=0;d<diagnostics.length;d++){
            var report=diagnostics[d]||{};
            log("[JS][page3.js:buildRenderItems][POSITION_CALCULATION] "+capCrushJson(report),
                report.warnings&&report.warnings.length?"WARN":"INFO");
        }
        var result=addCaptions(inputList,data.template||{},data);
        result.path=path;
        result.renderItemCount=inputList.length;
        capCrushTracePosition("capCrushReceiveFinalJSONFile","POSITION_EXPORT_END",{
            created:result.created||0,failed:result.failed||0,errors:result.errors||[],error:result.error||""
        },result.failed||result.error?"WARN":"INFO");
        return capCrushJson(result);

    }catch(e){return capCrushJson({ok:false,error:e.toString(),line:e.line});}
}
