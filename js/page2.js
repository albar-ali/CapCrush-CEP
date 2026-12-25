(function(global){
    "use strict";
    var panel,list,empty,nextBtn,player,seek,clock,status,nowPlaying,playButton;
    var previewMedia={},previewDuration=30,currentTime=0,currentActiveId=null,seekChanging=false;
    var saveTimer=null;
    var familySize=5, familyToolbar=null;
    var currentActiveWordIndex=-1, lastNowPlayingId=null;
    var selectedWord=null, draggedWord=null;
    var ccApiBrolls = [];
    var ccSelectedBrollId = null;
var ccLastTranscriptionOptions = null;

    // Explicit per-word Important status takes priority over the family default.
    function isImportantWord(c,index){
        var edit=c.wordEdits&&c.wordEdits[String(index)];
        return edit&&typeof edit.important==="boolean"?edit.important:!!c.important;
    }
    function markMiddleWordsImportant(groups){
        // One central word per generated caption family. For an even count,
        // select the left-middle word (4 words => index 1).
        groups.forEach(function(c){
            var words=c.words||[];
            if(!words.length)return;
            var index=Math.floor((words.length-1)/2),key=String(index);
            if(!c.wordEdits)c.wordEdits={};
            if(!c.wordEdits[key])c.wordEdits[key]={};
            c.wordEdits[key].important=true;
            words[index].important=true;
        });
    }
    function createBrollPreview(broll) {
    var img = document.createElement("img");

    img.src = broll.contents[0].imgurl;
    img.loading = "lazy";

    img.style.width = "100%";
    img.style.height = "100%";
    img.style.objectFit = "cover";

    return img;
}
    function setWordImportant(c,index,checked){
        var edits=JSON.parse(JSON.stringify(c.wordEdits||{}));
        var key=String(index);
        if(!edits[key])edits[key]={};
        edits[key].important=!!checked;
        var words=wordList(c).map(function(w){return JSON.parse(JSON.stringify(w));});
        if(words[index])words[index].important=!!checked;
        CapState.updateCaption(c.id,{wordEdits:edits,words:words});
        // Some CapState implementations normalize wordEdits; retain explicit false.
        var stored=(CapState.get().captions||[]).filter(function(x){return String(x.id)===String(c.id);})[0];
        if(stored){stored.wordEdits=edits;stored.words=words;}
        render();scheduleSave();
    }
    function ensurePage2Styles(){
        if(document.getElementById("ccPage2EnhancedCSS"))return;
        var css=document.createElement("style");
        css.id="ccPage2EnhancedCSS";
        css.textContent='\n            #pageText.active {padding-bottom:165px !important;}\n            #pageText:not(.active) #ccPlaybackDock {display:none !important;}\n            #ccPlaybackDock {position:fixed;left:10px;right:10px;bottom:8px;z-index:10050;\n                display:flex;flex-direction:column;gap:6px;box-sizing:border-box;\n                padding:10px 12px;background:rgba(20,22,28,.97);border:1px solid #555;\n                border-radius:13px;box-shadow:0 10px 32px rgba(0,0,0,.65);color:#eee;}\n            #ccPlaybackDock .cc-dock-line {display:flex;align-items:center;gap:9px;min-width:0;}\n            #ccPlaybackDock #textAudioSeek {flex:1;min-width:65px;width:auto !important;margin:0;}\n            #ccPlaybackDock #textAudioClock {white-space:nowrap;font-variant-numeric:tabular-nums;font-size:11px;}\n            #ccPlaybackDock #textNowPlaying {min-width:0;flex:1;white-space:nowrap;\n                overflow-x:auto;overflow-y:hidden;font-size:13px;line-height:25px;scrollbar-width:thin;}\n            #ccPlaybackDock #textAudioStatus {flex:1;min-width:0;font-size:10px;color:#aaa;\n                white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}\n            #ccPlaybackDock button {flex-shrink:0;cursor:pointer;}\n            #ccPlaybackDock .cc-jump-btn {border:1px solid #505565;border-radius:7px;\n                background:#292e38;color:#e7e7ee;padding:6px 9px;font-size:12px;}\n            #ccPlaybackDock .cc-dock-label {color:#9ba6b9;font-size:11px;flex-shrink:0;}\n            #ccPlaybackDock .cc-now-word {display:inline-block;border-radius:5px;padding:0 3px;\n                margin:0 1px;transition:background .1s,color .1s;}\n            #ccPlaybackDock .cc-now-word.cc-now-important {color:#f9d788;}\n            #ccPlaybackDock .cc-now-word.cc-now-active {background:#f7ca55;color:#181818;\n                font-weight:800;box-shadow:0 0 0 1px #ffe5a0;}\n            .cc-word-chip.cc-word-important {background:#352b19 !important;\n                border-color:#d6a64a !important;box-shadow:inset 0 0 0 1px rgba(247,199,83,.12);}\n            .cc-word-chip.cc-word-playing {outline:2px solid #75d4ff;\n                outline-offset:-2px;box-shadow:0 0 0 2px rgba(117,212,255,.18);}\n            .cc-word-chip.cc-word-important.cc-word-playing {outline-color:#ffdb74;}\n            .cc-word-important-toggle {display:flex;align-items:center;justify-content:center;\n                gap:4px;font-size:10px;color:#aeb5c1;cursor:pointer;user-select:none;}\n            .cc-word-important-toggle input {accent-color:#f3bd4c;width:13px;height:13px;margin:0;cursor:pointer;}\n            .cc-word-chip.cc-word-important .cc-word-important-toggle {color:#ffda85;font-weight:700;}\n            .caption-row.cc-has-important {border-left:3px solid #c89c46;}\n            .cc-word-chip {cursor:pointer;user-select:none;}\n            .cc-word-chip input {user-select:text;cursor:text;}\n            .cc-word-chip.cc-word-selected {outline:2px solid #4cbaff !important;outline-offset:1px;}\n            .cc-word-chip.cc-word-dragging {opacity:.38;}\n            .cc-word-chip.cc-word-drop-before {box-shadow:-5px 0 0 #5edab1 !important;}\n            .cc-word-chip.cc-word-drop-after {box-shadow:5px 0 0 #5edab1 !important;}\n            .cc-family-words.cc-drop-area {background:rgba(94,218,177,.13);outline:1px dashed #5edab1;border-radius:7px;}\n            .cc-word-drag-hint {font-size:9px;color:#8ec9cf;text-align:center;cursor:grab;line-height:13px;}\n            .cc-word-drag-hint:active {cursor:grabbing;}\n            @media(max-width:600px){#ccPlaybackDock {left:4px;right:4px;padding:7px;}\n                #ccPlaybackDock .cc-dock-line {gap:4px;}\n                #ccPlaybackDock .cc-jump-btn {padding:5px 6px;}}\n        ';
css.textContent += `
/* One compact, fixed playback timeline with independent horizontal scrolling. */
#pageText.active { padding-bottom: 150px !important; }
#ccPlaybackDock { padding: 5px 9px !important; gap: 4px !important; }
#ccPlaybackDock .cc-dock-line { min-height: 24px; }
#ccPlaybackDock .cc-jump-btn { padding: 3px 7px !important; }
#ccPlaybackDock #textAudioClock { font-size: 10px !important; }
#ccPlaybackDock #textAudioSeek { display: none !important; }
#ccPlaybackDock .cc-timeline {
    display: flex; width: 100%; height: 110px; min-height: 110px;
    flex-shrink: 0; margin: 2px 0; overflow: hidden;
    box-sizing: border-box; background: #171b22;
    border: 1px solid #383f4b; border-radius: 6px;
}
#ccPlaybackDock .cc-timeline-labels {
    flex: 0 0 76px; width: 76px; min-width: 0;
    border-right: 1px solid #444b58;
}
#ccPlaybackDock .cc-timeline-label {
    height: 30px; line-height: 30px; padding: 0 8px;
    box-sizing: border-box; border-bottom: 1px solid #343b46;
    font-size: 11px; color: #c4cdda; white-space: nowrap;
}
#ccPlaybackDock .cc-timeline-scroll {
    flex: 1; min-width: 0; overflow-x: auto; overflow-y: hidden;
    scrollbar-width: thin;
}
#ccPlaybackDock .cc-timeline-content {
    position: relative; height: 90px; min-width: 100%;
}
#ccPlaybackDock .cc-timeline-lane {
    position: relative; height: 30px; box-sizing: border-box;
    border-bottom: 1px solid #343b46;
}
#ccPlaybackDock #ccTimeRuler {
    cursor: ew-resize; user-select: none; background: #222a36;
}
#ccPlaybackDock .cc-timeline-mark {
    position: absolute; top: 0; height: 12px;
    border-left: 1px solid #6d7786; box-sizing: border-box;
    padding-left: 3px; line-height: 12px; font-size: 8px;
    color: #c4cdda; white-space: nowrap; pointer-events: none;
}
#ccPlaybackDock .cc-timeline-clip {
    position: absolute; top: 3px; height: 24px ; padding: 0 3px;
    line-height: 24px; font-size: 8px; box-sizing: border-box;
    border-radius: 2px; overflow: hidden; white-space: nowrap;
    text-overflow: ellipsis; color: #fff; cursor: pointer;
    user-select: none;
}
#ccPlaybackDock .cc-timeline-caption { background: #416a9e; }
#ccPlaybackDock .cc-timeline-broll { background: #94683e; }
#ccPlaybackDock .cc-timeline-clip.selected {
    outline: 1px solid #fff; outline-offset: 0;
}
#ccPlaybackDock .cc-timeline-playhead {
    position: absolute; top: 0; height: 90px; width: 2px;
    background: #ffca4f; z-index: 10; pointer-events: none;
}
#ccPlaybackDock .cc-timeline-handle {
    position: absolute; left: -5px; top: 0; width: 12px; height: 12px;
    background: #ffca4f; clip-path: polygon(0 0,100% 0,50% 100%);
    cursor: ew-resize; pointer-events: auto;
}
`;
css.textContent += `
 .cc-family-broll-wrap {position:relative;flex-shrink:0;width:100%;height:13px;min-height:13px;box-sizing:border-box;}
 .cc-family-broll-bar {position:absolute;top:3px;height:5px;min-height:5px;border-radius:3px;box-sizing:border-box;
    background:#8b6674;cursor:pointer;z-index:2;transition:box-shadow .16s,background .16s;}
 .cc-family-broll-bar.active {background:#ffcb4b;box-shadow:0 0 0 1px #ffe29a,0 0 9px rgba(255,202,66,.72);}
 .cc-family-broll-bar:hover {box-shadow:0 0 0 1px #fff,0 0 6px #f5bd62;}
 .cc-broll-settings-panel {padding:7px;margin-top:4px;border:1px solid #596273;border-radius:7px;background:#171c26;display:flex;gap:10px;align-items:center;flex-wrap:wrap;}
 .cc-broll-settings-panel label {font-size:10px;color:#aebbd0;}
 .cc-broll-settings-panel input {width:65px;background:#101318;border:1px solid #4a5769;border-radius:4px;color:white;padding:3px;}
 .cc-timeline-broll {background:#3b4855!important;border:1px solid #8a7583;opacity:.85;}
 .cc-timeline-broll.active {background:#b77d30!important;border-color:#ffc66d;opacity:1;}
 .cc-timeline-broll.selected {outline:1px solid #fff;}
.cc-family-broll-box {
    display:flex;
    gap:8px;
    align-items:flex-start;
    padding:7px;
    border:1px solid #424a56;
    border-radius:8px;
    background:#151921;
}

.cc-family-broll-preview {
    width:84px;
    height:50px;
    border-radius:6px;
    background:#0e1015;
    object-fit:cover;
    flex-shrink:0;
    border:1px solid #303845;
}

.cc-family-broll-meta {
    display:flex;
    flex-direction:column;
    gap:6px;
    min-width:0;
    flex:1;
}

.cc-family-broll-url {
    font-size:10px;
    color:#a9b3c6;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}

.cc-broll-mini-grid {
    display:flex;
    gap:6px;
    flex-wrap:wrap;
}

.cc-broll-mini-field {
    display:flex;
    flex-direction:column;
    gap:3px;
    font-size:10px;
    color:#c8d2e2;
}

.cc-broll-mini-field input {
    width:72px;
    background:#10131a;
    color:#fff;
    border:1px solid #4d5663;
    border-radius:5px;
    padding:4px 5px;
    font-size:11px;
}
`;

document.head.appendChild(css);
    }
    function setupPlaybackDock(){
        var page=document.getElementById("pageText");
        if(!page||document.getElementById("ccPlaybackDock"))return;
        ensurePage2Styles();
        var dock=document.createElement("div");dock.id="ccPlaybackDock";
        
        var line2=document.createElement("div");line2.className="cc-dock-line";
        var back=makeButton("−5s","cc-jump-btn",function(){setCurrentTime(currentTime-5);});
        var forward=makeButton("+5s","cc-jump-btn",function(){setCurrentTime(currentTime+5);});
        back.title="Seek back 5 seconds (Left Arrow)";
        forward.title="Seek forward 5 seconds (Right Arrow)";
       line2.appendChild(playButton);
line2.appendChild(back);
line2.appendChild(forward);
line2.appendChild(clock);

// Old seek bar ko UI se remove karo, object retain rahega.
seek.style.display = "none";
        var line3=document.createElement("div");line3.className="cc-dock-line";
        line3.appendChild(document.getElementById("textBackBtn"));
        line3.appendChild(status);line3.appendChild(nextBtn);
        dock.appendChild(line2);dock.appendChild(line3);
        page.appendChild(dock);
    }

    function wordList(c){
        var words=c&&c.words||[];
        var parts=String(c&&c.text||"").trim().split(/\s+/).filter(Boolean);
        if(words.length===parts.length&&words.every(function(w,i){return String(w.text||"").trim()===parts[i];}))return words;
        if(!parts.length)return [];
        var start=Number(c.start)||0,end=Math.max(start+.05,Number(c.end)||start+.05);
        return parts.map(function(token,i){return {
            text:token,start:start+(end-start)*i/parts.length,
            end:start+(end-start)*(i+1)/parts.length,timingSource:"estimated_after_edit"
        };});
    }
    function toFamilies(items,count){
        count=Math.max(1,Math.min(24,parseInt(count,10)||5));
        var all=[];
        items.forEach(function(c){
            var words=wordList(c);
            words.forEach(function(w,i){
                var copied=JSON.parse(JSON.stringify(w));
                copied.important=(c.wordEdits&&c.wordEdits[String(i)]&&c.wordEdits[String(i)].important!==undefined)?
                   !!c.wordEdits[String(i)].important:!!c.important;
                if(c.wordEdits&&c.wordEdits[String(i)]&&c.wordEdits[String(i)].style)copied.wordStyle=c.wordEdits[String(i)].style;
                all.push(copied);
            });
        });
        all.sort(function(a,b){return a.start-b.start;});
        var families=[];
        for(var i=0;i<all.length;i+=count){
            var words=all.slice(i,i+count),last=words[words.length-1];
            var edits={};
            words.forEach(function(w,j){
                // Preserve explicit false as well as true when regrouping.
                if(typeof w.important==="boolean"||w.wordStyle){
                    edits[String(j)]={};
                    if(typeof w.important==="boolean")edits[String(j)].important=w.important;
                    if(w.wordStyle)edits[String(j)].style=w.wordStyle;
                }
            });
            families.push({text:words.map(function(w){return w.text;}).join(" "),start:words[0].start,
                end:Math.max(words[0].start+.05,last.end),important:false,words:words,
                wordEdits:edits,wordCount:words.length});
        }
        return families;
    }
    function addPreservingWords(groups){
        if(!groups.length)return;
        var existing={};
        CapState.get().captions.forEach(function(c){existing[String(c.id)]=true;});
        CapState.addCaptions(groups);
        var inserted=CapState.get().captions.filter(function(c){return !existing[String(c.id)];});
        groups.forEach(function(g){
            var selected=null,best=Infinity;
            inserted.forEach(function(c){
                if(c.__ccPaired)return;
                var score=Math.abs(c.start-g.start)+Math.abs(c.end-g.end)+(c.text===g.text?0:1000);
                if(score<best){best=score;selected=c;}
            });
            if(!selected)return;
            selected.__ccPaired=true;
            var words=g.words.map(function(w){return JSON.parse(JSON.stringify(w));});
            CapState.updateCaption(selected.id,{words:words,wordEdits:g.wordEdits||{},wordCount:words.length});
            var stored=CapState.get().captions.filter(function(c){return c.id===selected.id;})[0];
            if(stored){stored.words=words;stored.wordEdits=g.wordEdits||{};stored.wordCount=words.length;}
        });
        CapState.get().captions.forEach(function(c){if(c.__ccPaired)delete c.__ccPaired;});
    }
var CC_TIMELINE_PPS = 28; // Shared horizontal time scale, pixels per second.
var ccSelectedTimelineCaption = null;

function setupTimeline() {
    if (document.getElementById("ccTimeline")) return;
    var dock = document.getElementById("ccPlaybackDock");
    if (!dock) return;

    var timeline = document.createElement("div");
    timeline.id = "ccTimeline";
    timeline.className = "cc-timeline";
    timeline.innerHTML =
        '<div class="cc-timeline-labels">' +
            '<div class="cc-timeline-label">Time</div>' +
            '<div class="cc-timeline-label">Captions</div>' +
            '<div class="cc-timeline-label">B-Roll</div>' +
        '</div>' +
        '<div class="cc-timeline-scroll">' +
            '<div id="ccTimelineContent" class="cc-timeline-content">' +
                '<div id="ccTimeRuler" class="cc-timeline-lane"></div>' +
                '<div id="ccCaptionTrack" class="cc-timeline-lane"></div>' +
                '<div id="ccBrollTrack" class="cc-timeline-lane"></div>' +
                '<div id="ccTimelinePlayhead" class="cc-timeline-playhead">' +
                    '<div class="cc-timeline-handle" title="Drag to seek"></div>' +
                '</div>' +
            '</div>' +
        '</div>';

    dock.insertBefore(timeline, dock.firstChild);

    var ruler = document.getElementById("ccTimeRuler");
    var handle = timeline.querySelector(".cc-timeline-handle");
    var draggingPlayhead = false;

    function seekFromPointer(e) {
        // Ruler and all clips have the SAME timeline coordinate origin.
        var x = e.clientX - ruler.getBoundingClientRect().left;
        setCurrentTime(Math.max(0, Math.min(previewDuration, x / CC_TIMELINE_PPS)));
    }
    function startDrag(e) {
        if (e.button !== 0) return;
        draggingPlayhead = true;
        seekFromPointer(e);
        e.preventDefault();
        e.stopPropagation();
    }
    ruler.addEventListener("mousedown", startDrag);
    handle.addEventListener("mousedown", startDrag);
    document.addEventListener("mousemove", function(e) {
        if (draggingPlayhead) seekFromPointer(e);
    });
    document.addEventListener("mouseup", function() {
        draggingPlayhead = false;
    });
}

function renderTimeline() {
    var content=document.getElementById('ccTimelineContent');if(!content)return;
    var captionTrack=document.getElementById('ccCaptionTrack');
    var brollTrack=document.getElementById('ccBrollTrack');
    var ruler=document.getElementById('ccTimeRuler');
    var scroll=document.querySelector('#ccTimeline .cc-timeline-scroll');
    var captions=CapState.get().captions||[],duration=Math.max(1,previewDuration);
    captions.forEach(function(c){duration=Math.max(duration,Number(c.end)||0);});
    ccApiBrolls.forEach(function(b){duration=Math.max(duration,Number(b.end)||0);});
    content.style.width=Math.max(scroll?scroll.clientWidth:0,Math.ceil(duration*CC_TIMELINE_PPS)+24)+'px';
    captionTrack.innerHTML='';if(brollTrack)brollTrack.innerHTML='';ruler.innerHTML='';
    captions.forEach(function(c){
        var a=Math.max(0,Number(c.start)||0),z=Math.max(a+.001,Number(c.end)||a+.001);
        var clip=document.createElement('div');clip.className='cc-timeline-clip cc-timeline-caption';
        clip.textContent=c.text||'Caption';clip.title=clip.textContent;
        clip.style.left=(a*CC_TIMELINE_PPS)+'px';
        clip.style.width=Math.max(1,(z-a)*CC_TIMELINE_PPS)+'px';
        if(String(ccSelectedTimelineCaption)===String(c.id))clip.classList.add('selected');
        clip.onclick=function(){ccSelectedTimelineCaption=c.id;renderTimeline();setCurrentTime(a);};
        captionTrack.appendChild(clip);
    });
    // Crucial: draw ALL API B-Roll references by their own time ranges,
    // regardless of enabled state and regardless of caption-family count.
    ccApiBrolls.forEach(function(b,i){
        if(!brollTrack)return;
        var r=brollRange(b);if(r.end<=r.start)return;
        var clip=document.createElement('div');
        clip.className='cc-timeline-clip cc-timeline-broll'+(brollActive(b)?' active':'');
        if(ccSelectedBrollId===brollKey(b,i))clip.classList.add('selected');
        clip.textContent=(b.type==='video'?'Video ':'Image ')+(i+1);
        clip.title=brollKey(b,i)+' | '+r.start.toFixed(2)+'s - '+r.end.toFixed(2)+'s | Click to toggle';
        clip.style.left=(r.start*CC_TIMELINE_PPS)+'px';
        clip.style.width=Math.max(3,(r.end-r.start)*CC_TIMELINE_PPS)+'px';
        clip.onclick=function(){toggleBroll(b);};
        brollTrack.appendChild(clip);
    });
    for(var second=0;second<=duration;second+=5){
        var mark=document.createElement('div');mark.className='cc-timeline-mark';
        mark.style.left=(second*CC_TIMELINE_PPS)+'px';mark.textContent=second+'s';ruler.appendChild(mark);
    }
    updateTimelinePlayhead();
}

function updateTimelinePlayhead() {
    var playhead = document.getElementById("ccTimelinePlayhead");
    if (playhead) playhead.style.left = (currentTime * CC_TIMELINE_PPS) + "px";
}

    function setupFamilies(){
        if(familyToolbar||!list)return;
        familyToolbar=document.createElement("div");
        familyToolbar.id="ccFamilyToolbar";
        familyToolbar.style.cssText="display:flex;align-items:center;gap:9px;flex-wrap:wrap;padding:12px;background:#202020;border:1px solid #444;border-radius:9px;margin:12px 0;color:#eee";
        familyToolbar.innerHTML='<label for="ccWordsPerFamily">Words per caption family</label>'+
            '<input id="ccWordsPerFamily" type="number" min="1" max="24" value="5" style="width:65px;padding:6px;background:#121212;color:white">'+
            '<button id="ccRegroup" type="button">Regroup existing</button>'+
            '<span id="ccFamilyCount"></span>'+ 
            '<span style="font-size:11px;color:#8ec9cf">Drag word cards between families · Click word, then Split after selected</span>';
        list.parentNode.insertBefore(familyToolbar,list);
        document.getElementById("ccWordsPerFamily").onchange=function(){familySize=Math.max(1,Math.min(24,parseInt(this.value,10)||5));this.value=familySize;};
        document.getElementById("ccRegroup").onclick=function(){
            var old=CapState.get().captions.slice();if(!old.length)return;
            if(!confirm("Regroup captions by word timings? Existing caption-level edits may need review."))return;
            var groups=toFamilies(old,familySize);
            selectedWord=null;
            for(var i=old.length-1;i>=0;i--)CapState.removeCaption(old[i].id);
            addPreservingWords(groups);
            render();scheduleSave();
        };
    }
    // Compact family strip: [family start] [word start / WORD / word end] ... [family end]
    // A word's original timestamps are kept until the editor actually changes them.
    function saveFamilyWords(c,updated,forcedStart,forcedEnd){
        var cleaned=updated.map(function(w){return JSON.parse(JSON.stringify(w));});
        var min=Infinity,max=-Infinity;
        for(var i=0;i<cleaned.length;i++){
            var w=cleaned[i];
            w.start=Number(w.start);w.end=Number(w.end);
            if(!isFinite(w.start)||!isFinite(w.end)||w.start<0||w.end<=w.start){
                status.textContent="Each word needs a valid start time before its end time.";return false;
            }
            min=Math.min(min,w.start);max=Math.max(max,w.end);
        }
        var first=forcedStart!==undefined?forcedStart:(cleaned.length?min:Number(c.start));
        var last=forcedEnd!==undefined?forcedEnd:(cleaned.length?max:Number(c.end));
        if(last<=first){status.textContent="Family end must be after family start.";return false;}
        var newText=cleaned.length?cleaned.map(function(w){return w.text;}).join(" "):c.text;
        CapState.updateCaption(c.id,{start:first,end:last,text:newText,words:cleaned,wordCount:cleaned.length});
        var stored=CapState.get().captions.filter(function(x){return String(x.id)===String(c.id);})[0];
        if(stored){stored.words=cleaned;stored.wordCount=cleaned.length;stored.text=newText;}
        render();scheduleSave();return true;
    }
    function changeFamilyRange(c,key,value){
        var a=key==="start"?value:Number(c.start),b=key==="end"?value:Number(c.end);
        if(!isFinite(a)||!isFinite(b)||a<0||b<=a){status.textContent="Family start/end range is invalid.";render();return;}
        var words=wordList(c).map(function(w){return JSON.parse(JSON.stringify(w));});
        var oldStart=Number(c.start),oldDuration=Math.max(.001,Number(c.end)-oldStart),factor=(b-a)/oldDuration;
        words.forEach(function(w){
            var ws=a+(Number(w.start)-oldStart)*factor,we=a+(Number(w.end)-oldStart)*factor;
            w.start=Math.max(0,Math.round(ws*1000)/1000);
            w.end=Math.max(w.start+.001,Math.round(we*1000)/1000);
            w.timingSource="adjusted_by_editor";
        });
        if(!words.length){CapState.updateCaption(c.id,{start:a,end:b});render();scheduleSave();return;}
        saveFamilyWords(c,words,a,b);
    }
    // Rebuilding a family changes ONLY its outer start/end. Word timestamps remain unchanged.
    // Capture important overrides and custom styles alongside each word, so indices can move safely.
    function familyWordEntries(c){
        return wordList(c).map(function(word,i){
            var w=JSON.parse(JSON.stringify(word));
            var original=(c.wordEdits&&c.wordEdits[String(i)])||{};
            var edit=JSON.parse(JSON.stringify(original));
            edit.important=isImportantWord(c,i);
            w.important=edit.important;
            if(edit.style)w.wordStyle=JSON.parse(JSON.stringify(edit.style));
            return {word:w,edit:edit};
        });
    }
    function wordEntriesRange(entries){
        var start=Infinity,end=-Infinity;
        entries.forEach(function(entry){
            start=Math.min(start,Number(entry.word.start));
            end=Math.max(end,Number(entry.word.end));
        });
        return {start:start,end:end};
    }
    function applyFamilyEntries(c,entries){
        if(!c||!entries.length)return false;
        var range=wordEntriesRange(entries);
        if(!isFinite(range.start)||!isFinite(range.end)||range.start<0||range.end<=range.start)return false;
        var words=[],edits={};
        entries.forEach(function(entry,i){
            words.push(JSON.parse(JSON.stringify(entry.word)));
            edits[String(i)]=JSON.parse(JSON.stringify(entry.edit||{}));
        });
        var patch={text:words.map(function(w){return w.text;}).join(" "),start:range.start,
            end:range.end,words:words,wordEdits:edits,wordCount:words.length,important:false};
        CapState.updateCaption(c.id,patch);
        // Retain word-level details if the state implementation normalizes them.
        var stored=(CapState.get().captions||[]).filter(function(x){return String(x.id)===String(c.id);})[0];
        if(stored){Object.keys(patch).forEach(function(key){stored[key]=patch[key];});}
        return true;
    }
    function findCaptionById(id){
        var captions=CapState.get().captions||[];
        for(var i=0;i<captions.length;i++)if(String(captions[i].id)===String(id))return captions[i];
        return null;
    }
    function clearDragClasses(){
        if(!list)return;
        var targets=list.querySelectorAll(".cc-word-chip,.cc-family-words");
        for(var i=0;i<targets.length;i++){
            targets[i].classList.remove("cc-word-dragging","cc-word-drop-before","cc-word-drop-after","cc-drop-area");
        }
    }
    function moveWordToFamily(sourceId,wordIndex,destinationId,destinationIndex){
        var source=findCaptionById(sourceId),destination=findCaptionById(destinationId);
        if(!source||!destination){status.textContent="Word or destination family no longer exists.";return;}
        var src=familyWordEntries(source),dst=String(sourceId)===String(destinationId)?src:familyWordEntries(destination);
        if(wordIndex<0||wordIndex>=src.length)return;
        var destinationLength=dst.length;
        var moved=src.splice(wordIndex,1)[0];
        var position=Math.max(0,Math.min(parseInt(destinationIndex,10)||0,destinationLength));
        if(String(sourceId)===String(destinationId)){
            if(position>wordIndex)position--;
            if(position===wordIndex)return;
            dst.splice(position,0,moved);
            applyFamilyEntries(source,dst);
            selectedWord={familyId:String(source.id),index:position};
        }else{
            dst.splice(position,0,moved);
            if(!applyFamilyEntries(destination,dst)){
                status.textContent="Cannot move word: invalid family time range.";return;
            }
            if(src.length){
                applyFamilyEntries(source,src);
            }else{
                // An emptied family is removed, never left with stale timing.
                CapState.removeCaption(source.id);
            }
            selectedWord={familyId:String(destination.id),index:position};
        }
        render();scheduleSave();
        status.textContent="Word moved. Family start/end updated from word times; word timestamps unchanged.";
    }
    function splitFamilyAfterSelected(c){
        if(!selectedWord||String(selectedWord.familyId)!==String(c.id)){
            status.textContent="Click a word card in this family, then click Split after selected.";return;
        }
        var entries=familyWordEntries(c),index=selectedWord.index;
        if(index<0||index>=entries.length-1){
            status.textContent="Select a word that has another word after it.";return;
        }
        var left=entries.slice(0,index+1),right=entries.slice(index+1);
        var range=wordEntriesRange(right);
        var items=CapState.get().captions,at=-1;
        for(var i=0;i<items.length;i++)if(String(items[i].id)===String(c.id)){at=i;break;}
        if(at<0)return;
        // Create the new family without shifting the timeline of any other caption.
        var newCaption=CapState.insertCaptionAt(at+1,{
            text:right.map(function(entry){return entry.word.text;}).join(" "),
            start:range.start,end:range.end,important:false
        });
        if(!newCaption){status.textContent="Could not create new family.";return;}
        applyFamilyEntries(c,left);
        applyFamilyEntries(newCaption,right);
        selectedWord={familyId:String(c.id),index:index};
        render();scheduleSave();
        status.textContent="New family created with every word AFTER the selected card. Original word times preserved.";
    }
    function setupWordDrag(chip,area,c,i){
        chip.draggable=true;
        chip.title="Click to select; drag onto another family to move this word";
        chip.onclick=function(e){
            var t=e.target;
            if(t&&/^(INPUT|BUTTON|SELECT|TEXTAREA)$/.test(t.tagName))return;
            selectedWord={familyId:String(c.id),index:i};
            render();
        };
        chip.ondragstart=function(e){
            draggedWord={familyId:String(c.id),index:i};
            selectedWord={familyId:String(c.id),index:i};
            if(e.dataTransfer){
                e.dataTransfer.effectAllowed="move";
                e.dataTransfer.setData("text/plain","capcrush-word");
            }
            chip.classList.add("cc-word-dragging");
        };
        chip.ondragend=function(){draggedWord=null;clearDragClasses();};
        chip.ondragover=function(e){
            if(!draggedWord)return;
            e.preventDefault();e.stopPropagation();
            if(e.dataTransfer)e.dataTransfer.dropEffect="move";
            clearDragClasses();
            var rect=chip.getBoundingClientRect();
            chip.classList.add(e.clientX<rect.left+rect.width/2?"cc-word-drop-before":"cc-word-drop-after");
        };
        chip.ondrop=function(e){
            if(!draggedWord)return;
            e.preventDefault();e.stopPropagation();
            var from=draggedWord;draggedWord=null;
            var rect=chip.getBoundingClientRect();
            var pos=i+(e.clientX<rect.left+rect.width/2?0:1);
            clearDragClasses();
            moveWordToFamily(from.familyId,from.index,c.id,pos);
        };
    }
    function setupFamilyDropArea(area,c){
        area.ondragover=function(e){
            if(!draggedWord)return;
            e.preventDefault();
            if(e.dataTransfer)e.dataTransfer.dropEffect="move";
            clearDragClasses();area.classList.add("cc-drop-area");
        };
        area.ondragleave=function(e){
            if(!area.contains(e.relatedTarget))area.classList.remove("cc-drop-area");
        };
        area.ondrop=function(e){
            if(!draggedWord)return;
            e.preventDefault();
            var from=draggedWord;draggedWord=null;clearDragClasses();
            moveWordToFamily(from.familyId,from.index,c.id,wordList(c).length);
        };
    }

    function addWordEditors(el,c){
        var words=wordList(c);
        var area=document.createElement("div");
        area.className="cc-family-words";
        area.style.cssText="display:flex;gap:5px;align-items:center;min-width:0;flex:1;overflow-x:auto;padding:3px 2px 7px";
        setupFamilyDropArea(area,c);
        // Urdu / Arabic etc: show word chips right-to-left (first word on the right).
        (function(){
            var joined=words.map(function(w){return w.text;}).join(' '),r=0,l=0;
            for(var k=0;k<joined.length;k++){
                var cc=joined.charCodeAt(k);
                if((cc>=0x0590&&cc<=0x08FF)||(cc>=0xFB1D&&cc<=0xFDFF)||(cc>=0xFE70&&cc<=0xFEFF))r++;
                else if((cc>=65&&cc<=90)||(cc>=97&&cc<=122))l++;
            }
            if(r>0&&r>=l){area.dir='rtl';area.style.direction='rtl';}
        })();
        if(!words.length){
            var blank=document.createElement("span");blank.textContent="No words — use Edit text below";
            blank.style.cssText="color:#999;font-size:11px;padding:10px";area.appendChild(blank);
        }
        words.forEach(function(word,i){
            var chip=document.createElement("div");
            chip.className="cc-word-chip"+(isImportantWord(c,i)?" cc-word-important":"");
            chip.dataset.wordIndex=String(i);
            if(selectedWord&&String(selectedWord.familyId)===String(c.id)&&selectedWord.index===i){
                chip.classList.add("cc-word-selected");
            }
            chip.style.cssText="display:flex;flex-direction:column;gap:3px;align-items:stretch;min-width:104px;max-width:150px;flex:0 0 104px;padding:5px;background:#222;border:1px solid #424242;border-radius:7px";
            setupWordDrag(chip,area,c,i);
            var dragHint=document.createElement("div");
            dragHint.className="cc-word-drag-hint";
            dragHint.textContent="⠿ Drag · Select";
            chip.appendChild(dragHint);
            function timeInput(key){
                var inp=document.createElement("input");inp.type="number";inp.step="0.001";inp.min="0";
                inp.value=(Number(word[key])||0).toFixed(3);inp.title="Word "+(i+1)+" "+key+" (seconds)";
                inp.className="cc-word-"+key;
                inp.style.cssText="box-sizing:border-box;width:100%;padding:3px 5px;border-radius:4px;background:#111;border:1px solid #444;color:#b9cfdd;font-size:11px;text-align:center";
                inp.onchange=function(){
                    var v=parseFloat(inp.value),updated=wordList(c).map(function(w){return JSON.parse(JSON.stringify(w));});
                    if(!isFinite(v)){render();return;}
                    updated[i][key]=v;updated[i].timingSource="adjusted_by_editor";
                    if(!saveFamilyWords(c,updated))render();
                };
                return inp;
            }
            var ws=timeInput("start"),we=timeInput("end");
            var label=document.createElement("input");label.type="text";label.value=word.text;
            label.className="cc-word-text";label.title="Word "+(i+1)+" (edit text)";
            label.style.cssText="box-sizing:border-box;width:100%;padding:4px 2px;border:0;background:#303030;border-radius:4px;color:white;text-align:center;font-size:12px;font-weight:600";
            label.onchange=function(){
                var changed=String(label.value||"").trim();
                if(!changed||/\s/.test(changed)){status.textContent="Single word only. Use Edit text below to change the whole family.";render();return;}
                var updated=wordList(c).map(function(w){return JSON.parse(JSON.stringify(w));});
                updated[i].text=changed;
                saveFamilyWords(c,updated);
            };
            var active=function(){setCurrentTime(Number(word.start));};
            label.ondblclick=active;
            var importance=document.createElement("label");
            importance.className="cc-word-important-toggle";
            importance.title="Mark only this word as Important";
            var checkbox=document.createElement("input");checkbox.type="checkbox";
            checkbox.className="cc-word-important-checkbox";
            checkbox.checked=isImportantWord(c,i);
            checkbox.onchange=function(){setWordImportant(c,i,checkbox.checked);};
            var impText=document.createElement("span");impText.textContent="Important";
            importance.appendChild(checkbox);importance.appendChild(impText);
            
var diamond = document.createElement("button");
diamond.type = "button";
diamond.className = "cc-important-diamond";
diamond.textContent = "◆";
diamond.title = "Toggle Important word";

var edit = c.wordEdits && c.wordEdits[String(i)];
var isImportant = edit && edit.important !== undefined
    ? !!edit.important
    : !!word.important;

diamond.style.cssText =
    "align-self:center;background:transparent;border:0;" +
    "font-size:19px;cursor:pointer;padding:1px 8px;" +
    "color:" + (isImportant ? "#FFD54A" : "#777") + ";";

if (isImportant) {
    chip.style.background = "#382E16";
    chip.style.borderColor = "#D7A735";
}

diamond.onclick = function () {
    var updated = wordList(c).map(function(w) {
        return JSON.parse(JSON.stringify(w));
    });

    var edits = JSON.parse(JSON.stringify(c.wordEdits || {}));
    var key = String(i);

    if (!edits[key]) edits[key] = {};

    var current = edits[key].important !== undefined
        ? !!edits[key].important
        : !!updated[i].important;

    var next = !current;

    edits[key].important = next;
    updated[i].important = next;

    CapState.updateCaption(c.id, {
        words: updated,
        wordEdits: edits
    });

    var stored = CapState.get().captions.filter(function(item) {
        return String(item.id) === String(c.id);
    })[0];

    if (stored) {
        stored.words = updated;
        stored.wordEdits = edits;
    }

    render();
    scheduleSave();
};

chip.appendChild(ws);
chip.appendChild(label);
chip.appendChild(we);
chip.appendChild(diamond);
area.appendChild(chip);
        });
        el.appendChild(area);
    }

    function parseTime(value){
        value=String(value||"").trim();
        if(/^\d+(\.\d+)?$/.test(value)) return parseFloat(value);
        var parts=value.replace(",",".").split(":"),n=0;
        if(parts.length===3)n=parseFloat(parts[0])*3600+parseFloat(parts[1])*60+parseFloat(parts[2]);
        else if(parts.length===2)n=parseFloat(parts[0])*60+parseFloat(parts[1]);
        return isFinite(n)?Math.max(0,n):0;
    }
    function formatTime(value){
        value=Math.max(0,Number(value)||0);
        var m=Math.floor(value/60),s=Math.floor(value%60),ms=Math.floor((value-Math.floor(value))*1000);
        return (m<10?"0":"")+m+":"+(s<10?"0":"")+s+"."+("00"+ms).slice(-3);
    }
    function parseSRT(text){
        text=String(text||"").replace(/\r/g,"").trim();if(!text)return [];
        var blocks=text.split(/\n\s*\n/),out=[];
        for(var i=0;i<blocks.length;i++){
            var lines=blocks[i].split("\n");if(lines.length<2)continue;
            var ti=lines[0].indexOf("-->")!==-1?0:1;
            if(!lines[ti]||lines[ti].indexOf("-->")===-1)continue;
            var times=lines[ti].split("-->"),captionText=lines.slice(ti+1).join(" ").replace(/<[^>]+>/g,"").trim();
            if(captionText)out.push({text:captionText,important:false,start:parseTime(times[0]),end:parseTime(times[1])});
        }
        return out;
    }
    function projectSnapshot(){
    var snapshot = CapState.snapshot();
    snapshot.wordsPerFamily = familySize;
    snapshot.apiBrolls = ccApiBrolls || [];
    snapshot.lastTranscriptionOptions = ccLastTranscriptionOptions || null;
    return snapshot;
}   
    function scheduleSave(){
        clearTimeout(saveTimer);
        saveTimer=setTimeout(function(){CapStorage.writeJSON("capcrush-project.json",projectSnapshot());},280);
    }
    function setTab(name){
        var tabs=document.querySelectorAll(".tab"),panels=document.querySelectorAll(".tab-panel");
        for(var i=0;i<tabs.length;i++)tabs[i].classList.toggle("active",tabs[i].dataset.tab===name);
        for(i=0;i<panels.length;i++)panels[i].classList.remove("active");
        document.getElementById(name==="ai"?"tabAi":name==="file"?"tabFile":"tabManual").classList.add("active");
    }
    function makeButton(label,cls,fn){
        var btn=document.createElement("button");btn.type="button";btn.className=cls;btn.textContent=label;btn.onclick=fn;return btn;
    }
    // API B-Roll references live independently from caption families.
    // All references are displayed even when inactive; activation changes only enabled.
    function brollKey(b, i) { return String(b.id != null ? b.id : 'broll_' + i); }
    function brollRange(b) { return {start:Math.max(0,Number(b.start)||0),end:Math.max(0,Number(b.end)||0)}; }
    function brollContent(b) { return (b.contents && b.contents[0]) || {}; }
    function brollActive(b) { return b.enabled === true; }
    function brollOverlapsCaption(b,c) {
        var r=brollRange(b);
        return r.end > Number(c.start) && r.start < Number(c.end);
    }
    function toggleBroll(b) {
        if(!b) return;
        b.enabled = !brollActive(b);
        ccSelectedBrollId = brollKey(b,ccApiBrolls.indexOf(b));
        render();scheduleSave();
    }
    // Map a media time to the center-aligned word chip's actual horizontal X.
    // This keeps the 5px bar proportional to what words are covered.
    function captionTimeToX(c,t,area) {
        var words=wordList(c),chips=area.querySelectorAll('.cc-word-chip');
        var base=area.getBoundingClientRect();
        if(!words.length||chips.length!==words.length) {
            return (Math.max(0,Math.min(1,(t-c.start)/Math.max(.001,c.end-c.start))))*area.clientWidth;
        }
        for(var i=0;i<words.length;i++){
            var a=Number(words[i].start),z=Number(words[i].end),r=chips[i].getBoundingClientRect();
            var left=r.left-base.left+area.scrollLeft,right=r.right-base.left+area.scrollLeft;
            if(t<=a) return left;
            if(t<z) return left+((t-a)/Math.max(.001,z-a))*(right-left);
            if(i===words.length-1) return right;
        }
        return area.scrollWidth;
    }
    function buildFamilyBrollUI(c,area) {
        var applicable=ccApiBrolls.filter(function(b){return brollOverlapsCaption(b,c);});
        if(!applicable.length) return null; // Do not show any bar for unrelated families.
        var wrap=document.createElement('div');wrap.className='cc-family-broll-wrap';
        wrap.style.width='100%';
        // Bar drawn at the time-corresponding position ABOVE the word chips.
        applicable.forEach(function(b){
            var r=brollRange(b);
            var a=Math.max(Number(c.start),r.start),z=Math.min(Number(c.end),r.end);
            if(z<=a)return;
            var x1=0,x2=0;
            var bar=document.createElement('div');
            bar.className='cc-family-broll-bar'+(brollActive(b)?' active':'');
            bar.style.left=Math.max(0,x1)+'px';
            bar.style.width='3px';
            bar._ccBroll=b;bar._ccCaption=c;
            bar.title=(b.id||'B-Roll')+' | '+r.start.toFixed(2)+'s - '+r.end.toFixed(2)+'s | Click to '+(brollActive(b)?'disable':'enable');
            bar.onclick=function(e){e.stopPropagation();toggleBroll(b);};
            wrap.appendChild(bar);
        });
        return wrap;
    }
    function buildBrollDetail(b) {
        if(!b) return null;
        var r=brollRange(b),media=brollContent(b),el=document.createElement('div');
        el.className='cc-broll-settings-panel';
        var img=document.createElement('img');img.className='cc-family-broll-preview';
        if(media.imgurl)img.src=media.imgurl;
        img.style.objectFit='contain';img.style.transform='scale('+(Math.max(1,Number(b.scale)||100)/100)+')';
        img.onerror=function(){img.title='Preview URL could not be loaded. Source URL is retained.';};
        el.appendChild(img);
        var heading=document.createElement('span');heading.style.cssText='font-size:11px;color:#ddd;max-width:160px;overflow:hidden;text-overflow:ellipsis;';
        heading.textContent=b.id||'B-Roll';heading.title=media.imgurl||'';el.appendChild(heading);
        function field(name,value,onChange){
            var label=document.createElement('label');label.textContent=name+' ';
            var input=document.createElement('input');input.type='number';input.min='0';input.step=name==='Scale%'?'1':'0.01';
            input.value=String(value);input.onchange=function(){var v=Number(input.value);if(isFinite(v))onChange(v);};
            label.appendChild(input);el.appendChild(label);
        }
        field('Start',r.start,function(v){b.start=Math.max(0,Math.min(v,Number(b.end)-.01));render();scheduleSave();});
        field('End',r.end,function(v){b.end=Math.max(Number(b.start)+.01,v);render();scheduleSave();});
        field('Scale%',Number(b.scale)||100,function(v){b.scale=Math.max(1,v);render();scheduleSave();});
        var on=document.createElement('button');on.type='button';on.className='cc-jump-btn';
        on.textContent=brollActive(b)?'Disable B-Roll':'Enable B-Roll';on.onclick=function(){toggleBroll(b);};el.appendChild(on);
        return el;
    }
    function row(c){
        var el=document.createElement("div");el.className="caption-row";el.dataset.id=c.id;
        if(wordList(c).some(function(w,i){return isImportantWord(c,i);}))el.classList.add("cc-has-important");
        el.style.cssText="box-sizing:border-box;display:flex;flex-direction:column;gap:5px;padding:7px 8px;margin:5px 0;border-radius:8px;min-width:0;width:100%";
        var strip=document.createElement("div");strip.className="cc-family-strip";
        strip.style.cssText="display:flex;align-items:center;gap:8px;width:100%;min-width:0";
        function familyTime(key){
            var box=document.createElement("div");box.style.cssText="display:flex;flex-direction:column;gap:4px;flex:0 0 84px";
            var title=document.createElement("span");title.textContent=key==="start"?"FAMILY START":"FAMILY END";
            title.style.cssText="font-size:9px;color:#aaa;text-align:center;letter-spacing:.2px";
            var input=document.createElement("input");input.type="number";input.step="0.01";input.min="0";
            input.className="cc-family-"+key;input.title="Family "+key+" in seconds";
            input.value=Number(c[key]).toFixed(2);
            input.style.cssText="box-sizing:border-box;width:84px;background:#101010;color:white;border:1px solid #5c5c5c;border-radius:5px;font-size:12px;padding:6px 3px;text-align:center";
            input.onchange=function(){changeFamilyRange(c,key,parseFloat(input.value));};
            box.appendChild(title);box.appendChild(input);return box;
        }
        strip.appendChild(familyTime("start"));addWordEditors(strip,c);strip.appendChild(familyTime("end"));
        el.appendChild(strip);
        var wordsArea=strip.querySelector('.cc-family-words');
        if(wordsArea){
            // Only overlay relevant B-Roll segments, positioned using word timings.
            var overlay=buildFamilyBrollUI(c,wordsArea);
            if(overlay){
                // Align to word area (not the entire caption card).
                var parent=wordsArea.parentNode;
                var holder=document.createElement('div');
                holder.style.cssText='min-width:0;flex:1;display:flex;flex-direction:column;overflow-x:auto;overflow-y:hidden;';
                parent.replaceChild(holder,wordsArea);
                holder.appendChild(overlay);
                holder.appendChild(wordsArea);
                wordsArea.style.flex='0 0 auto';
                wordsArea.style.width='max-content';
                wordsArea.style.overflowX='visible';
                // Widths/positions are measured after DOM is mounted below.
                holder._ccOverlay=overlay;
            }
        }
        // Active B-Roll details only when its start/end intersects this family.
        ccApiBrolls.forEach(function(b){
            if(brollActive(b)&&brollOverlapsCaption(b,c)) {
                var detail=buildBrollDetail(b);if(detail)el.appendChild(detail);
            }
        });
        var controls=document.createElement("div");controls.className="caption-row-tools";
        controls.style.cssText="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;margin-top:1px";
        var time=document.createElement("span");time.className="caption-row-duration";
        time.textContent=""+wordList(c).length+" words · "+(c.end-c.start).toFixed(2)+"s";controls.appendChild(time);
        controls.appendChild(makeButton("Split after selected","caption-small-btn",function(){
            splitFamilyAfterSelected(c);
        }));
        controls.appendChild(makeButton("Split ½","caption-small-btn",function(){
            if(c.end-c.start<.4){status.textContent="Caption is too short to split.";return;}
            CapState.splitCaption(c.id);selectedWord=null;render();scheduleSave();
            status.textContent="Split into equal-duration families.";
        }));
        controls.appendChild(makeButton("+ Before","caption-small-btn",function(){
            var items=CapState.get().captions;insertCaption(items.indexOf(c));
        }));
        controls.appendChild(makeButton("+ After","caption-small-btn",function(){
            var items=CapState.get().captions;insertCaption(items.indexOf(c)+1);
        }));
        controls.appendChild(makeButton("▶ Seek","caption-small-btn",function(){setCurrentTime(c.start);highlightCurrent();}));
        var details=document.createElement("details");details.className="cc-family-details";
        details.style.cssText="margin-left:auto;max-width:100%;font-size:11px";
        if(!String(c.text||"").trim())details.open=true;
        var summary=document.createElement("summary");summary.textContent="Edit full text";summary.style.cursor="pointer";
        var text=document.createElement("input");text.type="text";text.className="caption-text";text.value=c.text;text.placeholder="Type family caption text";
        text.style.cssText="width:min(420px,80vw);max-width:100%;padding:5px;margin-top:4px;background:#111;color:white;border:1px solid #555";
        text.onchange=function(){
            var old=wordList(c),tokens=String(text.value||"").trim().split(/\s+/).filter(Boolean);
            var start=Number(c.start),end=Math.max(start+.1,Number(c.end));
            if(!tokens.length){CapState.updateCaption(c.id,{text:"",words:[],wordCount:0});render();scheduleSave();return;}
            var updated=tokens.map(function(token,i){
                var same=old.length===tokens.length,w=same?old[i]:null;
                return {text:token,start:w?Number(w.start):start+(end-start)*i/tokens.length,
                    end:w?Number(w.end):start+(end-start)*(i+1)/tokens.length,
                    timingSource:w?w.timingSource:"estimated_after_edit"};
            });
            saveFamilyWords(c,updated);
        };
        var important=document.createElement("input");important.type="checkbox";important.checked=!!c.important;
        important.title="Mark full family important";
        important.onchange=function(){CapState.updateCaption(c.id,{important:important.checked});render();scheduleSave();};
        var impLabel=document.createElement("label");impLabel.textContent=" Important ";impLabel.style.cssText="margin-left:8px";impLabel.insertBefore(important,impLabel.firstChild);
        details.appendChild(summary);details.appendChild(text);details.appendChild(impLabel);controls.appendChild(details);
        controls.appendChild(makeButton("×","delete-caption",function(){
            if(player&&!player.paused)player.pause();
            if(selectedWord&&String(selectedWord.familyId)===String(c.id))selectedWord=null;
            CapState.removeCaption(c.id);render();scheduleSave();
        }));
        el.appendChild(controls);return el;
    }
    function insertBetween(index){
        var separator=document.createElement("div");separator.className="caption-between";
        var button=makeButton("+ Add card between","caption-between-button",function(){insertCaption(index);});
        separator.appendChild(button);return separator;
    }
    function insertCaption(index){
        var items=CapState.get().captions;
        index=Math.max(0,Math.min(index,items.length));
        var prev=index>0?items[index-1]:null,next=index<items.length?items[index]:null;
        var start=prev?prev.end:0,available=next?next.start-start:Infinity;
        var len=next?Math.min(2,Math.max(.3,available)):2;
        if(available<.3){
            len=1.5;
            var shift=Math.max(0,start+len-(next?next.start:Infinity));
            if(next&&shift>0){
                if(!confirm("No free timing gap here. Insert 1.5s card and shift this + later cards forward "+shift.toFixed(2)+"s?"))return;
                CapState.shiftCaptionsFrom(index,shift);
            }
        }
        if(!isFinite(available))len=2;
        var inserted=CapState.insertCaptionAt(index,{text:"",start:start,end:start+len,important:false});
        render();scheduleSave();
        status.textContent="New caption inserted at "+formatTime(start)+". Adjust its text/timing as needed.";
        var input=list.querySelector('.caption-row[data-id="'+inserted.id+'"] .caption-text');
        if(input){input.focus();input.scrollIntoView({block:"nearest"});}
    }
    function render(){
        if(!list)return;
        var items=CapState.get().captions;
        list.innerHTML="";
        for(var i=0;i<items.length;i++){
            if(i>0)list.appendChild(insertBetween(i));
            list.appendChild(row(items[i]));
        }
        // Post-layout geometry: measure actual word chip positions to align duration bars.
        var overlays=list.querySelectorAll('.cc-family-broll-wrap');
        for(var q=0;q<overlays.length;q++){
            var wrap=overlays[q],area=wrap.parentNode.querySelector('.cc-family-words');
            if(!area)continue;
            wrap.style.width=Math.max(area.scrollWidth,area.clientWidth)+'px';
            var bars=wrap.querySelectorAll('.cc-family-broll-bar');
            for(var j=0;j<bars.length;j++){
                var bar=bars[j],b=bar._ccBroll,c=bar._ccCaption,r=brollRange(b);
                var a=Math.max(Number(c.start),r.start),z=Math.min(Number(c.end),r.end);
                var x1=captionTimeToX(c,a,area),x2=captionTimeToX(c,z,area);
                bar.style.left=Math.max(0,x1)+'px';bar.style.width=Math.max(3,x2-x1)+'px';
            }
        }
        empty.classList.toggle("hidden",items.length>0);
        nextBtn.disabled=items.length===0;
        updateDuration();lastNowPlayingId=null;currentActiveWordIndex=-1;highlightCurrent();
        var counter=document.getElementById("ccFamilyCount");
        if(counter){var total=0;items.forEach(function(c){total+=wordList(c).length;});counter.textContent=items.length+" families / "+total+" words";}
renderTimeline();    
}
    function add(items,autoMiddle){
        if(!items||!items.length)return;
        var nonEmpty=items.filter(function(c){return String(c.text||"").trim();});
        if(!nonEmpty.length){CapState.addCaptions(items);render();scheduleSave();return;}
        var groups=toFamilies(nonEmpty,familySize);
        if(autoMiddle)markMiddleWordsImportant(groups);
        addPreservingWords(groups);
        render();scheduleSave();
    }
    function addManualCaption(){
        var items=CapState.get().captions,start=items.length?items[items.length-1].end:0;
        add([{text:"",important:false,start:start,end:start+2}]);
        setTimeout(function(){var inputs=list.querySelectorAll(".caption-text");if(inputs.length)inputs[inputs.length-1].focus();},0);
    }
    function readSrtFile(file){var reader=new FileReader();reader.onload=function(e){add(parseSRT(e.target.result));};reader.readAsText(file);}
    function ensureAiBrollControls() {
    if (document.getElementById("ccBrollSettings")) return;

    var aiPanel = document.getElementById("tabAi");
    if (!aiPanel) return;

    var wrap = document.createElement("div");
    wrap.id = "ccBrollSettings";
    wrap.style.cssText =
        "margin-top:10px;padding:10px;border:1px solid #444;border-radius:8px;background:#171717;color:#eee;display:flex;flex-direction:column;gap:8px;";

    
aiPanel.innerHTML = `
  <style>
    #tabAi {
      --bg-dark: #18181b;
      --card-bg: #222227;
      --border: #333338;
      --accent: #2563eb;
      --accent-hover: #1d4ed8;
      --text-primary: #f4f4f5;
      --text-secondary: #a1a1aa;
      --input-bg: #141417;
      color: var(--text-primary);
      font-size: 13px;
    }

    #tabAi * {
      box-sizing: border-box;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    #tabAi .action-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-top: 12px;
    }

    #tabAi .select-input,
    #tabAi .text-input {
      background: var(--input-bg);
      border: 1px solid var(--border);
      color: var(--text-primary);
      padding: 7px 10px;
      border-radius: 6px;
      outline: none;
      font-size: 13px;
      width: 100%;
      transition: border 0.2s;
    }

    #tabAi .select-input:focus,
    #tabAi .text-input:focus {
      border-color: var(--accent);
    }

    #tabAi .btn-primary {
      background: var(--accent);
      color: white;
      border: none;
      padding: 7px 16px;
      border-radius: 6px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.2s;
    }

    #tabAi .btn-primary:hover {
      background: var(--accent-hover);
    }

    #tabAi .status-text {
      font-size: 12px;
      color: var(--text-secondary);
      margin-bottom: 16px;
    }

    #tabAi .card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 16px;
    }

    #tabAi .card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--border);
    }

    #tabAi .card-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-primary);
      letter-spacing: 0.3px;
    }

    #tabAi .toggle-label {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      font-size: 12px;
      color: var(--text-secondary);
    }

    #tabAi .toggle-label input[type="checkbox"] {
      accent-color: var(--accent);
      width: 15px;
      height: 15px;
      cursor: pointer;
    }

    #tabAi .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 12px;
    }

    #tabAi .form-group {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    #tabAi .form-group.full-width {
      margin-bottom: 12px;
    }

    #tabAi label {
      font-size: 11.5px;
      font-weight: 500;
      color: var(--text-secondary);
    }
  </style>

  <div id="ccBrollSettings" class="card">
    <div class="card-header">
      <span class="card-title">B-Roll Settings</span>

      <label class="toggle-label">
        <input type="checkbox" id="ccBrollEnabled" checked>
        <span>Enable B-Roll</span>
      </label>
    </div>

    <div id="ccBrollControls">

      <div class="grid-2">
        <div class="form-group">
          <label>Media Type</label>
          <select id="ccBrollMode" class="select-input">
            <option value="video">Video</option>
            <option value="image" selected>Image</option>
          </select>
        </div>

        <div class="form-group">
          <label>Orientation</label>
          <select id="ccBrollOrientation" class="select-input">
            <option value="vertical">Vertical (9:16)</option>
            <option value="horizontal">Horizontal (16:9)</option>
            <option value="" selected>Any</option>
          </select>
        </div>
      </div>

      <div class="grid-2">
        <div class="form-group">
          <label>Visual Style</label>
          <select id="ccBrollStyle" class="select-input">
            <option value="photorealistic" selected>Photorealistic</option>
            <option value="cinematic">Cinematic</option>
            <option value="hyperrealistic">Hyperrealistic</option>
            <option value="anime">Anime</option>
            <option value="3d_render">3D Render</option>
            <option value="digital_art">Digital Art</option>
            <option value="illustration">Illustration</option>
            <option value="minimalist">Minimalist</option>
            <option value="vintage">Vintage</option>
            <option value="surreal">Surreal</option>
          </select>
        </div>

        <div class="form-group">
          <label>Lighting</label>
          <select id="ccBrollLighting" class="select-input">
            <option value="natural" selected>Natural Light</option>
            <option value="golden_hour">Golden Hour</option>
            <option value="soft">Soft Lighting</option>
            <option value="dramatic">Dramatic Lighting</option>
            <option value="cinematic">Cinematic Lighting</option>
            <option value="backlighting">Backlighting</option>
            <option value="rim">Rim Lighting</option>
            <option value="neon">Neon Lighting</option>
            <option value="volumetric">Volumetric Lighting</option>
          </select>
        </div>
      </div>

      <!-- Total B-Rolls Input Field Added Here -->
      <div class="form-group full-width">
        <label>Total B-Rolls Count</label>
        <input type="number" id="ccTotalBrolls" class="text-input" value="5" min="1" max="20">
      </div>

    </div>

    <div style="
      margin-top:12px;
      padding:9px 10px;
      border:1px solid #49413a;
      border-radius:6px;
      background:#29251f;
      color:#c9b99f;
      font-size:11px;
      line-height:1.5;
    ">
      <strong>AI Content Disclaimer:</strong>
      Content will be AI generated.
    </div>
  </div>

  <div class="action-bar">
    <select id="aiLanguage" class="select-input" style="max-width:180px;">
       <option value="auto">Auto Detect</option>
       <option value="ur">Urdu</option>
       <option value="en">English</option>
       <option value="hi">Hindi</option>
       <option value="pa">Punjabi</option>
       <option value="ur,roman">Roman Urdu</option>
       <option value="ur,roman">Hinglish</option>
    </select>

    <button id="transcribeBtn" class="btn-primary" type="button">
      Transcribe
    </button>
  </div>

  <div id="aiStatus" class="status-text"></div>
`;

var brollToggle = document.getElementById("ccBrollEnabled");
var brollControls = document.getElementById("ccBrollControls");
function updateBrollControls() {
    var enabled = brollToggle.checked;

    var inputs = brollControls.querySelectorAll("select, input");

    for (var i = 0; i < inputs.length; i++) {
        inputs[i].disabled = !enabled;
    }

    brollControls.style.opacity = enabled ? "1" : "0.4";
    brollControls.style.pointerEvents = enabled ? "auto" : "none";
}

brollToggle.addEventListener("change", updateBrollControls);

updateBrollControls();
    if(global.CapLicense)CapLicense.mountCreditsLabel();

}

function readAiBrollOptions() {
    return {
        enabled: !!(document.getElementById("ccBrollEnabled") || {}).checked,
        mode: (document.getElementById("ccBrollMode") || {}).value || "image",
       
        broll_style: (document.getElementById("ccBrollStyle") || {}).value || "any",
        broll_lightning: (document.getElementById("ccBrollLighting") || {}).value || "any",
        total_broll:(document.getElementById("ccTotalBrolls").value)||1,
        orientation: (document.getElementById("ccBrollOrientation") || {}).value || ""
    };
}
    function transcribe(){
    var aiStatus = document.getElementById("aiStatus");
    var language = document.getElementById("aiLanguage").value;
    var brollOptions = readAiBrollOptions();

    ccLastTranscriptionOptions = brollOptions;
    ccApiBrolls = [];

    aiStatus.textContent = "Reading audio from Premiere A1 / V1...";

    AdobeBridge.getActiveMedia(function(media){
        if(!media.ok){
            aiStatus.textContent = media.error || "Could not read Premiere media.";
            return;
        }

        var audio = media.audioPath || media.videoPath;

        if(!audio){
            aiStatus.textContent = "No media found on A1 or V1.";
            return;
        }

        aiStatus.textContent = "Transcribing...";

        // If your bridge already supports options, keep this version.
        // Otherwise bridge mein bhi options support add karna hoga.
        AdobeBridge.requestTranscription(audio, language, brollOptions, function(result){
            aiStatus.textContent = result.ok
                ? "Transcription received."
                : (result.error || "Transcription failed.");

            if(result.ok && result.brolls && result.brolls.length){
                ccApiBrolls = result.brolls.map(function(b,i){
                    var copy=JSON.parse(JSON.stringify(b));
                    if(copy.id==null)copy.id='broll_'+(i+1);
                    if(copy.enabled==null)copy.enabled=false;
                    if(copy.scale==null)copy.scale=100;
                    return copy;
                });
                aiStatus.textContent += " B-Roll results: " + ccApiBrolls.length;
            } else {
                ccApiBrolls = [];
            }
            if(result.ok && result.captions){add(result.captions, true);}

            render();
            scheduleSave();
        });
    });
}
    function fileURL(path){
        if(!path)return "";
        if(/^file:/i.test(path))return encodeURI(path);
        return encodeURI("file:///"+String(path).replace(/\\/g,"/"));
    }
    function updateDuration(){
        var seq=CapState.get().sequence||{},items=CapState.get().captions||[];
        previewDuration=Math.max(1,Number(seq.duration)||0,Number(player&&player.duration)||0);
        for(var i=0;i<items.length;i++)previewDuration=Math.max(previewDuration,items[i].end);
        if(seek)seek.max=String(previewDuration);
        updateClock();
    }
    function updateClock(){
        if(clock)clock.textContent=formatTime(currentTime)+" / "+formatTime(previewDuration);
        if(seek&&!seekChanging)seek.value=String(Math.min(currentTime,previewDuration));
    }
    function activeWordAt(c,time){
        var words=wordList(c),i;
        if(!words.length)return -1;
        for(i=0;i<words.length;i++){
            if(time>=Number(words[i].start)&&time<Number(words[i].end))return i;
        }
        // Timestamp gaps: show the most recently started word, but only
        // while the parent caption is active (avoid highlighting the next word early).
        if(time>=Number(c.start)&&time<Number(c.end)){
            for(i=words.length-1;i>=0;i--){if(time>=Number(words[i].start))return i;}
            return 0;
        }
        return -1;
    }
    function rebuildNowPlaying(c){
        nowPlaying.textContent="";
        if(!c){
            nowPlaying.textContent="No caption at this time";
            return;
        }
        var words=wordList(c);
        if(!words.length){nowPlaying.textContent=c.text||"(empty caption)";return;}
        words.forEach(function(w,i){
            var span=document.createElement("span");
            span.className="cc-now-word"+(isImportantWord(c,i)?" cc-now-important":"");
            span.dataset.wordIndex=String(i);
            span.textContent=String(w.text||"");
            nowPlaying.appendChild(span);
            if(i<words.length-1)nowPlaying.appendChild(document.createTextNode(" "));
        });
    }
    
function highlightCurrent() {
    var items = CapState.get().captions || [];
    var active = null;
    var activeWordIndex = -1;

    for (var i = 0; i < items.length; i++) {
        var c = items[i];

        if (currentTime >= c.start && currentTime < c.end) {
            active = c;

            var words = wordList(c);

            for (var w = 0; w < words.length; w++) {
                if (
                    currentTime >= Number(words[w].start) &&
                    currentTime < Number(words[w].end)
                ) {
                    activeWordIndex = w;
                    break;
                }
            }

            break;
        }
    }

    var rows = list
        ? list.querySelectorAll(".caption-row")
        : [];

    for (var j = 0; j < rows.length; j++) {
        var row = rows[j];
        var isActive = !!active &&
            String(row.dataset.id) === String(active.id);

        row.classList.toggle("playing", isActive);

        var chips = row.querySelectorAll(".cc-word-chip");

        for (var k = 0; k < chips.length; k++) {
            chips[k].classList.toggle(
                "cc-word-playing",
                isActive && k === activeWordIndex
            );
        }
    }

    if (nowPlaying) {
        nowPlaying.textContent = active
            ? "Now " + formatTime(currentTime) +
              " — " + (active.text || "(empty caption)")
            : "At " + formatTime(currentTime) + ": no caption";
    }

    if (active && list) {
        var activeRow = null;

        for (var r = 0; r < rows.length; r++) {
            if (String(rows[r].dataset.id) === String(active.id)) {
                activeRow = rows[r];
                break;
            }
        }

        if (activeRow && active.id !== currentActiveId) {
            activeRow.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });
        }
    }

    currentActiveId = active ? active.id : null;
}

    // Page 2 plays the NEW combined timeline preview.
    // Its time starts at 0 and already includes every clip's Premiere timeline offset.
    // Do not apply the first clip's start or inPoint here.
    function setCurrentTime(time, fromPlayer){
        currentTime = Math.max(0, Math.min(previewDuration, Number(time) || 0));

        if(!fromPlayer && player && player.getAttribute("src")){
            try{
                player.currentTime = currentTime;
            }catch(e){}
        }

        updateClock();
        highlightCurrent();
        updateTimelinePlayhead();
    }
    function togglePlay(){
        if(!player||!player.getAttribute("src")){
            status.textContent="Audio not loaded. Check Premiere A1/V1 and media format.";return;
        }
        if(player.paused){
            if(player.readyState<2){status.textContent="Audio is still loading. Wait for Ready before playing.";return;}
            setCurrentTime(currentTime);
            var promise=player.play();
            if(promise&&promise.catch)promise.catch(function(e){status.textContent="Cannot play audio: "+(e&&e.message||"Unsupported codec/file");});
        }else player.pause();
    }
    function loadPreviewAudio() {
    status.textContent = "Reading Premiere A1 / V1 media...";
    if (!AdobeBridge.available()) {
        status.textContent = "Open in Premiere to load preview audio.";
        return;
    }

    function prepare(m) {
        if (!m || !m.ok) {
            alert((m && m.error));
            status.textContent = (m && m.error) || "Cannot access A1/V1";
            return;
        }

        previewMedia = m;
        status.textContent = "Preparing compatible audio preview (first load may take a moment)...";

        AdobeBridge.preparePreview(m, { audio: true, video: false }, function(result) {
            if (!result.ok) {
                status.textContent = result.error || "Preview conversion failed";
                return;
            }
            if (!result.audioUrl) {
                status.textContent = "Preview service returned no audio file.";
                return;
            }

            // Ab result.audioUrl ek local "file:///..." path hoga
            player.preload = "auto";
            player.src = result.audioUrl;
            global.CapCrushPreviewAudio = result.audioUrl;

            status.textContent = "Audio prepared — loading player...";
            player.load();
        });
    }
        if(global.CapCrushMedia&&(global.CapCrushMedia.audioPath||global.CapCrushMedia.videoPath)){
            var sequence=global.CapCrushSequence;
            if(sequence&&sequence.ok){CapState.setSequence(sequence);updateDuration();}
            prepare(global.CapCrushMedia);return;
        }
        AdobeBridge.getSequenceInfo(function(seq){
            if(seq.ok){CapState.setSequence(seq);updateDuration();}
            AdobeBridge.getActiveMedia(prepare);
        });
    }
    function enter(){
        render();
        
        if(!player.getAttribute("src"))loadPreviewAudio();
        else{
            alert("huhaha");
        }
    }
    function init(){
        
        panel=document.getElementById("textSourcePanel");list=document.getElementById("captionList");
       empty=document.getElementById("captionEmpty");nextBtn=document.getElementById("textNextBtn");
        player=document.getElementById("textAudioElement");seek=document.getElementById("textAudioSeek");
        clock=document.getElementById("textAudioClock");status=document.getElementById("textAudioStatus");
        nowPlaying=document.getElementById("textNowPlaying");playButton=document.getElementById("textAudioPlay");
        document.getElementById("addTextBtn").onclick=function(){panel.classList.toggle("hidden");};
        var tabs=document.querySelectorAll(".tab");
        for(var i=0;i<tabs.length;i++)tabs[i].onclick=function(){setTab(this.dataset.tab);};
        ensureAiBrollControls();
        document.getElementById("transcribeBtn").onclick=transcribe;
        document.getElementById("manualAddBtn").onclick=addManualCaption;
        
        var drop=document.getElementById("srtDrop"),input=document.getElementById("srtInput");
        drop.onclick=function(){input.click();};
        input.onchange=function(){if(input.files[0])readSrtFile(input.files[0]);};
        drop.ondragover=function(e){e.preventDefault();drop.classList.add("drag");};
        drop.ondragleave=function(){drop.classList.remove("drag");};
        drop.ondrop=function(e){e.preventDefault();drop.classList.remove("drag");if(e.dataTransfer.files[0])readSrtFile(e.dataTransfer.files[0]);};
        document.getElementById("textBackBtn").onclick=function(){player.pause();CapApp.go(1);};
        nextBtn.onclick=function(){
            player.pause();
            var saved=CapStorage.writeJSON("capcrush-project.json",projectSnapshot());
            if(!saved.ok){alert("Could not save project JSON.");return;}
            CapApp.go(3);
        };
        playButton.onclick=togglePlay;
        seek.oninput=function(){seekChanging=true;setCurrentTime(Number(seek.value));};
        seek.onchange=function(){seekChanging=false;setCurrentTime(Number(seek.value));};
        player.onplay=function(){playButton.textContent="❚❚ Pause";};
        player.onpause=function(){playButton.textContent="▶ Play";};
        player.onended=function(){playButton.textContent="▶ Play";};
        player.onerror=function(){
            var code=player.error&&player.error.code;
            status.textContent="Preview audio failed in CEP (media error "+code+"). Check the local preview API and WAV URL.";
        };
        player.onloadedmetadata=function(){updateDuration();renderTimeline();setCurrentTime(currentTime);status.textContent="Audio ready — Play or Space to listen.";};
        // Combined preview time is already the full Premiere timeline time.
        player.ontimeupdate=function(){
            setCurrentTime(player.currentTime,true);
        };
        setupPlaybackDock();
	 setupFamilies();
	setupTimeline();
        renderTimeline();
        
        document.addEventListener("keydown",function(e){
            if(!document.getElementById("pageText").classList.contains("active"))return;
            var tag=e.target&&e.target.tagName?e.target.tagName.toLowerCase():"";
            if(tag==="input"||tag==="textarea"||tag==="select"||(e.target&&e.target.isContentEditable))return;
            if(e.ctrlKey||e.altKey||e.metaKey)return;
            if(e.code==="Space"||e.key===" "){
                e.preventDefault();togglePlay();
            }else if(e.key==="ArrowRight"||e.code==="ArrowRight"){
                e.preventDefault();setCurrentTime(currentTime+5);
            }else if(e.key==="ArrowLeft"||e.code==="ArrowLeft"){
                e.preventDefault();setCurrentTime(currentTime-5);
            }
        });
	
if (!document.getElementById("ccWordPlayingStyle")) {
    var style = document.createElement("style");
    style.id = "ccWordPlayingStyle";
    style.textContent =
        ".cc-word-chip.cc-word-playing {" +
        "outline:2px solid #69C7FF !important;" +
        "box-shadow:0 0 12px rgba(105,199,255,.35);" +
        "transform:scale(1.03);" +
        "}" +
        ".cc-word-chip {" +
        "transition:outline .12s,box-shadow .12s,transform .12s;" +
        "}";
    document.head.appendChild(style);
}

        render();
    }
    global.Page2={init:init,enter:enter,render:render,parseSRT:parseSRT,groupWords:toFamilies};
})(window);
