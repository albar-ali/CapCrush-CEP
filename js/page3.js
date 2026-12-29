(function(global){
    "use strict";

    var PX_PER_SEC=60,currentTime=0,duration=30,drag=null,saveTimer=null;
    var mediaReady=false,externalAudio=false,videoReady=false,audioReady=false;
    var overlayNodes={},safeGuide=null,editorPanel=null,applyAllArmed=false;
    var video,audio,overlay,track,ruler,playhead,trackViewport,rulerViewport;
    var media={videoPath:"",audioPath:"",videoStart:0,videoIn:0,audioStart:0,audioIn:0};
    var selectedWord=null,displayMode="line";
    var ccBrollSelected=null,ccSelectionKind="template",ccSoundPreview=null,ccEditorDock=null;
    var ccTemplateChoice="uniform",ccTemplatePrimary=100,ccSoundFile="",ccSelectedCaptionId=null,simp=100,simp2=undefined,ccS1=undefined;
    var ccPage3Brolls=null; // The Page2 API results live in its saved project snapshot.
    var ccPage3ActiveBrolls=null; // One persistent item per enabled Page2 caption.

    var previewAnimationFrame=0,previewFrameLastTime=0;

    var SAFE={left:.08,right:.92,top:.10,bottom:.94};
    var wordMeasureProbe=null,wordLayoutCache={};

    function clamp(v,min,max){return Math.max(min,Math.min(max,v));}
    function clearWordLayoutCache(){wordLayoutCache={};}

    function currentDisplayMode(){
        return displayMode||CapState.get().mode||"line";
    }

    function ensureHighlightButton(){
        if(document.getElementById("lineHighlightModeBtn"))return;
        var wordBtn=document.getElementById("wordModeBtn");
        if(!wordBtn)return;
        var button=document.createElement("button");
        button.id="lineHighlightModeBtn";
        button.type="button";
        button.className=wordBtn.className;
        button.textContent="Line + Active Highlight";
        button.title="Show full family; highlight the word being spoken";
        button.onclick=function(){setMode("line-highlight");};
        wordBtn.parentNode.insertBefore(button,wordBtn.nextSibling);
    }

    function fmt(sec){
        sec=Math.max(0,Number(sec)||0);
        var m=Math.floor(sec/60);
        var s=Math.floor(sec%60);
        var ms=Math.floor((sec-Math.floor(sec))*1000);
        return (m<10?"0":"")+m+":"+(s<10?"0":"")+s+"."+("00"+ms).slice(-3);
    }

    function importantColor(){
        var t=CapState.get().template||{},tx=t.text||{};
        return t.importantColor||t.highlightColor||tx.highlightColor||"#FFD400";
    }

    function baseColor(){
        var t=CapState.get().template||{};
        return t.text&&t.text.color?t.text.color:"#FFFFFF";
    }

    function setTimelineWidth(){
        document.documentElement.style.setProperty(
            "--timeline-width",
            Math.max(900,duration*PX_PER_SEC)+"px"
        );
    }

    function timeFromClientX(clientX,viewport){
        var r=viewport.getBoundingClientRect();
        var x=clientX-r.left+viewport.scrollLeft;
        return clamp(x/PX_PER_SEC,0,duration);
    }

    function sourceTime(kind,timelineTime){
        var start=parseFloat(media[kind+"Start"])||0;
        var inPoint=parseFloat(media[kind+"In"])||0;
        return Math.max(0,inPoint+(timelineTime-start));
    }

    function timelineTimeFromVideo(){
        if(!videoReady&&audioReady){
            return (parseFloat(media.audioStart)||0)+
                (audio.currentTime-(parseFloat(media.audioIn)||0));
        }
        return (parseFloat(media.videoStart)||0)+
            (video.currentTime-(parseFloat(media.videoIn)||0));
    }

    function setMediaTime(sec){
        try{
            if(videoReady&&video.getAttribute("src")){
                video.currentTime=sourceTime("video",sec);
            }
        }catch(e){}
        try{
            if(audioReady&&audio.getAttribute("src")){
                audio.currentTime=sourceTime("audio",sec);
            }
        }catch(e2){}
    }

    function setTime(sec,fromMedia){
        currentTime=clamp(Number(sec)||0,0,duration);
        ccSyncBrollPreview();
        playhead.style.left=(currentTime*PX_PER_SEC)+"px";
        document.getElementById("currentTimeLabel").textContent=fmt(currentTime);
        if(!fromMedia)setMediaTime(currentTime);
        renderOverlay();
        syncScroll();
    }

    function syncScroll(){
        var x=currentTime*PX_PER_SEC;
        var w=rulerViewport.clientWidth;
        if(x-rulerViewport.scrollLeft>w*.85){
            rulerViewport.scrollLeft=x-w*.25;
            trackViewport.scrollLeft=rulerViewport.scrollLeft;
        }else if(x-rulerViewport.scrollLeft<w*.1){
            rulerViewport.scrollLeft=Math.max(0,x-w*.15);
            trackViewport.scrollLeft=rulerViewport.scrollLeft;
        }
    }

    var ccFamilyOffsets={},ccActiveFamilyId=null,ccFamilyBoxEl=null,ccSnapGuidesEl=null;
    var CC_POS_MODES=["default","row","column","square","diagonal"];

    function ccNormPosMode(m){
        var s=String(m||"default").toLowerCase();
        return CC_POS_MODES.indexOf(s)!==-1?s:"default";
    }
    function ccCaptionPosMode(c){
        if(!c)return "default";
        var t=CapState.get().template||{};
        return ccNormPosMode(c.layoutMode||c.positionMode||t.layoutMode||(t.defaults&&t.defaults.layoutMode));
    }
    function ccFamilyOffset(id){
        var o=ccFamilyOffsets[String(id)];
        return o?{dx:Number(o.dx)||0,dy:Number(o.dy)||0}:{dx:0,dy:0};
    }
    function ccEnsureSnapGuides(){
        var stage=document.getElementById("videoStage");
        if(!stage||ccSnapGuidesEl)return ccSnapGuidesEl;
        var wrap=document.createElement("div");
        wrap.id="ccSnapGuides";
        wrap.style.cssText="position:absolute;pointer-events:none;z-index:998;display:none;";
        wrap.innerHTML=
            '<div data-g="l" style="position:absolute;top:0;bottom:0;border-left:1.5px dashed rgba(56,189,248,.9)"></div>'+
            '<div data-g="r" style="position:absolute;top:0;bottom:0;border-left:1.5px dashed rgba(56,189,248,.9)"></div>'+
            '<div data-g="t" style="position:absolute;left:0;right:0;border-top:1.5px dashed rgba(56,189,248,.9)"></div>'+
            '<div data-g="b" style="position:absolute;left:0;right:0;border-top:1.5px dashed rgba(56,189,248,.9)"></div>'+
            '<div data-g="cx" style="position:absolute;top:0;bottom:0;border-left:1.5px dashed rgba(245,197,66,.95);display:none"></div>'+
            '<div data-g="cy" style="position:absolute;left:0;right:0;border-top:1.5px dashed rgba(245,197,66,.95);display:none"></div>';
        stage.appendChild(wrap);
        ccSnapGuidesEl=wrap;
        return wrap;
    }
    function ccShowSnapGuides(box){
        var g=ccEnsureSnapGuides();
        if(!g||!box){if(g)g.style.display="none";return;}
        var f=videoFrameBox();
        var l=clamp(box.left*f.width,0,f.width),r=clamp(box.right*f.width,0,f.width);
        var t=clamp(box.top*f.height,0,f.height),b=clamp(box.bottom*f.height,0,f.height);
        g.style.display="block";
        g.style.left=f.left+"px";g.style.top=f.top+"px";g.style.width=f.width+"px";g.style.height=f.height+"px";
        g.querySelector('[data-g="l"]').style.left=l+"px";
        g.querySelector('[data-g="r"]').style.left=r+"px";
        g.querySelector('[data-g="t"]').style.top=t+"px";
        g.querySelector('[data-g="b"]').style.top=b+"px";
        var cx=g.querySelector('[data-g="cx"]'),cy=g.querySelector('[data-g="cy"]');
        cx.style.display=Math.abs((l+r)/2-f.width/2)<=6?"block":"none";
        cx.style.left=(f.width/2)+"px";
        cy.style.display=Math.abs((t+b)/2-f.height/2)<=6?"block":"none";
        cy.style.top=(f.height/2)+"px";
    }
    function ccEnsureFamilyBox(){
        var stage=document.getElementById("videoStage");
        if(!stage||ccFamilyBoxEl)return ccFamilyBoxEl;
        var box=document.createElement("div");
        box.id="ccFamilyUpperBox";
        box.style.cssText="position:absolute;border:1.5px dashed rgba(245,197,66,.75);border-radius:6px;cursor:grab;z-index:12;display:none;";
        box.onmousedown=function(e){
            e.preventDefault();e.stopPropagation();
            var id=this.dataset.captionId||ccActiveFamilyId;
            var c=findCaption(id);if(!c)return;
            ccSelectCaption(c.id);
            showSafeGuide(true);
            var orig=ccFamilyOffset(c.id);
            drag={type:"family",id:c.id,startX:e.clientX,startY:e.clientY,origDx:orig.dx,origDy:orig.dy};
            document.onmousemove=moveDrag;document.onmouseup=endDrag;
        };
        if(overlay&&overlay.parentNode===stage)stage.insertBefore(box,overlay);
        else stage.appendChild(box);
        ccFamilyBoxEl=box;
        return box;
    }

    function copyStyle(s){
        return {
            font:s.font,
            size:s.size,
            color:s.color,
            tracking:s.tracking,
            color2:s.color2,
            gradient:s.gradient,
            gradientAngle:s.gradientAngle
        };
    }

    function captionBaseStyle(c){
        var t=CapState.get().template||{};
        //prompt("Style Data:", JSON.stringify(t, null, 2));
        var tx=t.text||{};
        var importantFont=t.importantFontSize;
        var s=c&&c.style?c.style:{};
        //alert(s.size);
        return {
            font:s.font||tx.font,
            size:Number(s.size!==undefined?s.size:(tx.size||100)),
            color:s.color||(c&&c.important?importantColor():baseColor()),
            tracking:Number(s.tracking!==undefined?s.tracking:(tx.tracking||0)),
            impSize:importantFont
        };
    }

    function wordKey(captionId,index){
        return String(captionId)+"::"+String(index);
    }

    function findCaption(id){
        var items=CapState.get().captions||[];
        for(var i=0;i<items.length;i++){
            if(String(items[i].id)===String(id))return items[i];
        }
        return null;
    }

    function rebuildCaptionWords(c){
        if(c&&(!c.words||!c.words.length)&&CapState.rebuildWords){
            CapState.rebuildWords(c);
        }
        if(c&&!c.words)c.words=[];
        return c?c.words:[];
    }

    function getWordEdit(c,index){
        var edits=c&&c.wordEdits?c.wordEdits:{};
        return edits[String(index)]||{};
    }

    function cloneWordEdits(c){ 
        var src=c&&c.wordEdits?c.wordEdits:{};
        var out={};
        for(var k in src){
            if(!Object.prototype.hasOwnProperty.call(src,k))continue;
            var e=src[k]||{};
            out[k]={};
            if(e.important!==undefined)out[k].important=!!e.important;
            if(e.position){
                out[k].position={
                    x:Number(e.position.x),
                    y:Number(e.position.y)
                };
            }
            if(e.style){
                out[k].style={
                    font:e.style.font,
                    size:e.style.size,
                    color:e.style.color,
                    tracking:e.style.tracking,
                    color2:e.style.color2,
                    gradient:e.style.gradient,
                    gradientAngle:e.style.gradientAngle
                };
            }
        }
        return out;
    }

    function updateWordEdit(c,index,patch){
        if(!c)return;
        var edits=cloneWordEdits(c);
        var key=String(index);
        var old=edits[key]||{};
        var next={};

        if(old.important!==undefined)next.important=old.important;
        if(old.position)next.position={x:old.position.x,y:old.position.y};
        if(old.style)next.style=copyStyle(old.style);

        if(patch.important!==undefined)next.important=!!patch.important;

        if(patch.position!==undefined){
            next.position=patch.position?{
                x:Number(patch.position.x),
                y:Number(patch.position.y)
            }:null;
        }

        if(patch.style!==undefined){
            if(patch.style===null){
                next.style=null;
            }else{
                var bs=next.style||{};
                
                next.style={
                    font:patch.style.font!==undefined?patch.style.font:bs.font,
                    size:patch.style.size!==undefined?patch.style.size:bs.size,
                    color:patch.style.color!==undefined?patch.style.color:bs.color,
                    tracking:patch.style.tracking!==undefined?patch.style.tracking:bs.tracking,
                    color2:patch.style.color2!==undefined?patch.style.color2:bs.color2,
                    gradient:patch.style.gradient!==undefined?patch.style.gradient:bs.gradient,
                    gradientAngle:patch.style.gradientAngle!==undefined?patch.style.gradientAngle:bs.gradientAngle
                };
               
            }
        }

        if(next.position===null)delete next.position;
        if(next.style===null)delete next.style;
        edits[key]=next;
         //alert("sat"+edits[key].style.size);
        
        CapState.updateCaption(c.id,{wordEdits:edits});
        clearWordLayoutCache();
    }

    function clearWordPosition(c,index){
        if(!c)return;
        var edits=cloneWordEdits(c);
        var key=String(index);
        var e=edits[key]||{};
        delete e.position;
        edits[key]=e;
        CapState.updateCaption(c.id,{wordEdits:edits});
    }

    function wordImportant(c,index){
        var e=getWordEdit(c,index);
        return e.important!==undefined?!!e.important:!!c.important;
    }

    function ccHexColor(value,fallback){
        value=String(value||'');
        return /^#[0-9a-fA-F]{6}$/.test(value)?value:(fallback||'#FFFFFF');
    }
    function ccNearSame(a,b){
    a=ccHexColor(a,'#FFFFFF').slice(1);b=ccHexColor(b,'#FFFFFF').slice(1);
    var d=0;for(var i=0;i<6;i+=2)d+=Math.abs(parseInt(a.substr(i,2),16)-parseInt(b.substr(i,2),16));
    return d<60;
}
function ccGradientStyle(color,color2,angle){
    var first=ccHexColor(color,'#FFFFFF');
    var second=ccHexColor(color2,first);
    var grad=first.toLowerCase()!==second.toLowerCase() && !ccNearSame(first,second);
    return {color:first,color2:grad?second:first,gradient:grad,
            gradientAngle:clamp(Number(angle)||0,0,360)};
}
    function wordStyle(c,index){
        var template=CapState.get().template||{},tx=template.text||{};
        var base=captionBaseStyle(c);
        var e=getWordEdit(c,index);
        var s=e.style||{};
        var important=wordImportant(c,index);
        var customColor=c&&c.style&&c.style.color?c.style.color:null;
        var first=s.color||(important
            ?(template.importantColor||template.impColor||tx.importantColor||importantColor())
            :(tx.color||template.color||baseColor()))
        
        var second=s.color2||(important
            ?(template.importantColor2||template.impColor2||tx.importantColor2||importantColor())
            :(tx.color2||template.color2||baseColor()));
        // An explicitly edited solid word must not inherit the template's second color.
        if(s.color&&!s.color2)second=s.color;
        else if(customColor&&!s.color2)second=customColor;
        // Explicit solid word styles must not retain an old second-color gradient.
        if(s.gradient===false)second=first;
        var gradient=ccGradientStyle(first,second,tx.gradientAngle!==undefined?tx.gradientAngle:template.gradientAngle);
        if(s.gradientAngle!==undefined&&isFinite(Number(s.gradientAngle)))
            gradient.gradientAngle=clamp(Number(s.gradientAngle),0,360);
        var tsize=Number(s.size||base.size);
        if(important && (s.size ||base.impSize)){
            
            tsize=Number(s.size||base.impSize);
            //alert("halallalala"+tsize);
            simp=tsize;
        }else{
            ccTemplatePrimary=tsize;
        }
        //alert(gradient.color);
        return {
            font:s.font||base.font,
            size:tsize,
            
            color:gradient.color,
            color2:gradient.color2,
            gradient:gradient.gradient,
            gradientAngle:gradient.gradientAngle,
            tracking:Number(s.tracking!==undefined?s.tracking:base.tracking)
        };
    }

    function hexRGBA(hex,opacity){
        hex=String(hex||"#FFFFFF").replace("#","");
        if(hex.length===3){
            hex=hex[0]+hex[0]+hex[1]+hex[1]+hex[2]+hex[2];
        }
        var r=parseInt(hex.substr(0,2),16)||0;
        var g=parseInt(hex.substr(2,2),16)||0;
        var b=parseInt(hex.substr(4,2),16)||0;
        var a=opacity===undefined?1:clamp((parseFloat(opacity)||0)/100,0,1);
        return "rgba("+r+","+g+","+b+","+a+")";
    }

    // ====================================================
    // MOGRT DESIGN SPACE
    // ====================================================

    function getMogrtCanvas(){
        var state=CapState.get();
        var t=state.template||{};
        var seq=state.sequence||{};

        var explicitW=Number(t.mogrtCanvasWidth||t.mogrtWidth||(t.resolution&&t.resolution.width));
        var explicitH=Number(t.mogrtCanvasHeight||t.mogrtHeight||(t.resolution&&t.resolution.height));

        if(explicitW>0&&explicitH>0){
            return {width:explicitW,height:explicitH};
        }

        // Sequence width/height agar async read hone ki wajah se na milein, toh video element se check karein
        var seqW = Number(seq.width) || (video && video.videoWidth) || 0;
        var seqH = Number(seq.height) || (video && video.videoHeight) || 0;

        var w = seqW > 0 ? seqW : 1920;
        var h = seqH > 0 ? seqH : 1080;

        var choices=[
            [1080,1080],[1080,1920],
            [1920,1080],[1920,1920],
            [2160,2160],[2160,3840],
            [3840,2160],[3840,3840]
        ];

        var best=choices[0],bestScore=Infinity;

        choices.forEach(function(size){
            var score=
                Math.abs(Math.log((size[0]/size[1])/(w/h)))*1000+
                Math.abs(Math.log((size[0]*size[1])/(w*h)));

            if(score<bestScore){
                bestScore=score;
                best=size;
            }
        });

        return {width:best[0],height:best[1]};
    }
    function getPreviewScale(){
        var f=videoFrameBox();
        var canvas=getMogrtCanvas();
        return f.width/Math.max(1,canvas.width);
    }

    function trackingAdvance(style,size){
        return (Number(style.tracking)||0)*size/1000;
    }

    // ====================================================
    // ACCURATE DOM WORD MEASUREMENT
    // ====================================================

    // Use the exact bundled font in DOM measurement before exporting word centers.
    // Missing font metrics were causing Page3/MOGRT spacing mismatch.
    var ccFontSubscriptions={};
    function ensureEditorFont(font){
        font=String(font||"Arial").replace(/["\\]/g,"");
        if(!global.CapFonts||!global.CapFonts.has(font))return;
        if(global.CapFonts.isLoaded(font))return;
        if(ccFontSubscriptions[font])return;
        ccFontSubscriptions[font]=true;
        global.CapFonts.whenReady(font,function(){
            clearWordLayoutCache();
            // Measurements may have initially used a fallback; redo when real font loads.
            var editor=document.getElementById("pageEditor");
            if(editor&&editor.classList.contains("active")&&overlay)renderOverlay();
        });
    }

    // UI font size is expressed in OUTPUT SEQUENCE pixels. Premiere scales the
    // MOGRT TrackItem to sequence size; compensate its internal Text font size.
    // A 100px UI font remains ~100px on a 1280x720 sequence when a
    // 1920x1080 MOGRT is displayed at Motion Scale 66.667%.
    function getMogrtFontFactor(canvas){
        canvas=canvas||getMogrtCanvas();
        var sequence=CapState.get().sequence||{};
        var sw=Number(sequence.width)||canvas.width;
        var sh=Number(sequence.height)||canvas.height;
        var fit=Math.min(sw/canvas.width,sh/canvas.height);
        if(!(fit>0)||!isFinite(fit))return 1;
        return 1/fit;
    }

    function getWordMeasureProbe(){
        if(!wordMeasureProbe){
            wordMeasureProbe=document.createElement("span");
            wordMeasureProbe.setAttribute("aria-hidden","true");
            wordMeasureProbe.style.cssText=
                "position:absolute;"+
                "left:-100000px;"+
                "top:0;"+
                "visibility:hidden;"+
                "pointer-events:none;"+
                "display:inline-block;"+
                "white-space:pre;"+
                "line-height:1.12;"+
                "font-weight:normal;"+
                "font-style:normal;"+
                "padding:0;"+
                "margin:0;"+
                "border:0;"+
                "box-sizing:border-box;";
            document.body.appendChild(wordMeasureProbe);
        }
        return wordMeasureProbe;
    }

    function measureRenderedText(text,style,size){
        var el=getWordMeasureProbe();
        var font=String(style.font||"Arial").replace(/["\\]/g,"");
        ensureEditorFont(font);

        el.style.fontFamily='"'+font+'",Arial,sans-serif';
        el.style.fontSize=Math.max(.1,Number(size)||1)+"px";
        el.style.letterSpacing=trackingAdvance(style,size)+"px";
        el.textContent=String(text||"");

        var rect=el.getBoundingClientRect();
        return {
            width:rect.width,
            height:rect.height
        };
    }

    // Visible glyph geometry for Premiere word-by-word MOGRT alignment.
    // actualBoundingBoxAscent/Descent describe the painted characters (including
    // descenders such as g, p, q, y), rather than the entire CSS line box.
    // All values are measured in MOGRT DESIGN pixels at the final export size.
    var ccInkMeasureCanvas=null;
    function measureWordInkCenter(text,style,finalSize){
        try{
            if(!ccInkMeasureCanvas)ccInkMeasureCanvas=document.createElement("canvas");
            var ctx=ccInkMeasureCanvas.getContext("2d");
            if(!ctx)return null;
            var font=String(style.font||"Arial").replace(/["\\]/g,"");
            ensureEditorFont(font);
            var size=Math.max(.1,Number(finalSize)||1);
            ctx.font=size+'px "'+font+'"';
            var metric=ctx.measureText(String(text||""));
            var ascent=Number(metric.actualBoundingBoxAscent);
            var descent=Number(metric.actualBoundingBoxDescent);
            if(!isFinite(ascent)||!isFinite(descent)||ascent+descent<=0)return null;
            return {
                // Positive value: ink is this far above the font baseline.
                aboveBaselinePx:(ascent-descent)/2,
                ascentPx:ascent,
                descentPx:descent,
                fontSizePx:size
            };
        }catch(e){return null;}
    }

    function measureWordWidth(text,style,sizeOverride){
        var size=Math.max(
            .1,
            Number(sizeOverride!==undefined?sizeOverride:style.size)||1
        );
        return measureRenderedText(text,style,size).width;
    }

    function measureSpaceWidth(style,size){
        var measured= Math.max(
            measureRenderedText(" ",style,size).width,
            size*.24
            
        );
        var w =Number(measured);
        return (isFinite(w) && w >= 0) ? w : (size * 0.25);
    }

    function measureWordHeight(style,size){
        return measureRenderedText("Hg",style,size).height;
    }

    // ====================================================
    // VIDEO FRAME GEOMETRY
    // ====================================================

    function videoFrameBox(){
        var stage=document.getElementById("videoStage");
        var sw=Math.max(1,stage.clientWidth);
        var sh=Math.max(1,stage.clientHeight);

        var vw=null;//(video&&video.videoWidth)||0;
        var vh=null;//(video&&video.videoHeight)||0;

        if(!vw||!vh){
            var seq=CapState.get().sequence||{};
            vw=Number(seq.width)||1920;
            vh=Number(seq.height)||1080;
        }

        var scale=Math.min(sw/vw,sh/vh);
        var w=vw*scale;
        var h=vh*scale;
        return {
            left:(sw-w)/2,
            top:(sh-h)/2,
            width:w,
            height:h,
            x:vw,
        };
    }

    function createSafeGuide(){
        if(safeGuide)return;

        var stage=document.getElementById("videoStage");

        try{
            if(getComputedStyle(stage).position==="static"){
                stage.style.position="relative";
            }
        }catch(e){}

        safeGuide=document.createElement("div");
        safeGuide.id="captionSafeRange";
        safeGuide.style.cssText=
            "position:absolute;"+
            "border:1px dashed rgba(255,255,55,.95);"+
            "pointer-events:none;"+
            "z-index:999;"+
            "display:none;"+
            "box-sizing:border-box;";

        var points=[
            [0,0],[.5,0],[1,0],
            [0,.5],[1,.5],
            [0,1],[.5,1],[1,1]
        ];

        for(var i=0;i<points.length;i++){
            var d=document.createElement("div");
            d.style.cssText=
                "position:absolute;"+
                "width:7px;height:7px;"+
                "border-radius:50%;"+
                "background:#ff3333;"+
                "box-shadow:0 0 5px rgba(255,40,40,.9);"+
                "transform:translate(-50%,-50%);";

            d.style.left=(points[i][0]*100)+"%";
            d.style.top=(points[i][1]*100)+"%";
            safeGuide.appendChild(d);
        }

        stage.appendChild(safeGuide);
    }
    var h=true;
    function updateSafeGuide(){
        if(!safeGuide)return;
        var f=videoFrameBox();
        safeGuide.style.left=(f.left+f.width*SAFE.left)+"px";
        safeGuide.style.top=(f.top+f.height*SAFE.top)+"px";
        safeGuide.style.width=(f.width*(SAFE.right-SAFE.left))+"px";
        safeGuide.style.height=(f.height*(SAFE.bottom-SAFE.top))+"px";
    }

    function showSafeGuide(show){
        createSafeGuide();
        updateSafeGuide();
        safeGuide.style.display=show?"block":"none";
    }

    function setOverlayPosition(el,pos){
        var f=videoFrameBox();
        el.style.left=(f.left+pos.x*f.width)+"px";
        el.style.top=(f.top+pos.y*f.height)+"px";
    }

    function safePosition(el,x,y){
        var f=videoFrameBox();

        var halfW=el?(el.offsetWidth/2)/Math.max(1,f.width):0;
        var halfH=el?(el.offsetHeight/2)/Math.max(1,f.height):0;

        var minX=SAFE.left+halfW;
        var maxX=SAFE.right-halfW;
        var minY=SAFE.top+halfH;
        var maxY=SAFE.bottom-halfH;

        if(minX>maxX)minX=maxX=(SAFE.left+SAFE.right)/2;
        if(minY>maxY)minY=maxY=(SAFE.top+SAFE.bottom)/2;

        return {
            x:clamp(x,minX,maxX),
            y:clamp(y,minY,maxY)
        };
    }

    // ====================================================
    // BOTTOM-UP WORD LAYOUT ENGINE
    // ====================================================

    // ---- RTL (Urdu / Arabic / Hebrew / Persian...) support ----
    function ccIsRTLText(text){
        var rtl=0,ltr=0,t=String(text||'');
        for(var i=0;i<t.length;i++){
            var code=t.charCodeAt(i);
            if((code>=0x0590&&code<=0x08FF)||(code>=0xFB1D&&code<=0xFDFF)||(code>=0xFE70&&code<=0xFEFF))rtl++;
            else if((code>=65&&code<=90)||(code>=97&&code<=122)||(code>=0xC0&&code<=0x24F))ltr++;
        }
        return rtl>0&&rtl>=ltr;
    }
    function ccLogFile(msg) {
    var line = new Date().toISOString() + " " + String(msg) + "\n";
    try {
        var req = (typeof require === "function")
            ? require
            : (window.cep_node && typeof window.cep_node.require === "function" ? window.cep_node.require : null);
        if (req) {
            var fs = req("fs");
            var path = req("path");
            var dir = (window.CapStorage && CapStorage.userDataDir && CapStorage.userDataDir())
                || (process && process.env && (process.env.TEMP || process.env.TMP))
                || ".";
            fs.appendFileSync(path.join(dir, "capcrush-debug.txt"), line, "utf8");
            return;
        }
    } catch (e) {}

    try {
        if (window.cep && window.cep.fs && window.cep.fs.writeFile) {
            window.cep.fs.writeFile("C:/Users/Public/capcrush-debug.txt", line);
        }
    } catch (e2) {}
}
    function measureWordPositions(c, words, layoutMode) {
    if (!words || !words.length) return [];

    var mode = layoutMode || (c && (c.layoutMode || c.positionMode)) || 'default';
    var canvas = getMogrtCanvas();
    var W = canvas.width;
    var H = canvas.height;

    var safeL = SAFE.left * W;
    var safeR = SAFE.right * W;
    var safeT = SAFE.top * H;
    var safeB = SAFE.bottom * H;

    // Padding between letters and safe-area border.
    var padX = W * 0.012;
    var padY = H * 0.008;

    var innerL = safeL + padX;
    var innerR = safeR - padX;
    var innerT = safeT + padY;
    var innerB = safeB - padY;

    var safeW = Math.max(1, innerR - innerL);
    var safeH = Math.max(1, innerB - innerT);
    var mogrtFontFactor = getMogrtFontFactor(canvas);

    var desiredX = clamp(
        Number(
            c && c.position && c.position.x !== undefined
                ? c.position.x
                : 0.5
        ),
        SAFE.left,
        SAFE.right
    ) * W;

    var isRTL = false;
    (function () {
        var all = [];
        for (var q = 0; q < words.length; q++) all.push(words[q].text);
        isRTL = ccIsRTLText(all.join(' '));
    })();

    var keyParts = [
        mode,
        W, H,
        desiredX,
        SAFE.left, SAFE.right, SAFE.top, SAFE.bottom,
        mogrtFontFactor,
        words.length,
        isRTL ? 'rtl' : 'ltr'
    ];

    for (var k = 0; k < words.length; k++) {
        var ks = wordStyle(c, k);
        keyParts.push(
            words[k].text,
            ks.font,
            ks.size,
            ks.tracking
        );
    }

    var key = keyParts.join('|');
    var cacheId = String(c && c.id !== undefined ? c.id : 'default');

    if (
        wordLayoutCache[cacheId] &&
        wordLayoutCache[cacheId].key === key
    ) {
        return wordLayoutCache[cacheId].positions;
    }

    function groupDiagonalWords(list) {
        var groups = [];
        var i = 0;
        while (i < list.length) {
            var cur = String((list[i] && list[i].text) || '');
            var next = list[i + 1] ? String((list[i + 1] && list[i + 1].text) || '') : '';
            if (next && cur.length <= 4 && next.length <= 5 && groups.length % 2 === 1) {
                groups.push([i, i + 1]);
                i += 2;
            } else {
                groups.push([i]);
                i += 1;
            }
        }
        return groups;
    }

    function measureAll(scale, clampSingleWord) {
        var sizes = [];
        var widths = [];
        var heights = [];
        var gaps = [];

        for (var i = 0; i < words.length; i++) {
            var style = wordStyle(c, i);
            var size = Math.max(0.1, style.size * mogrtFontFactor * scale);
            var metrics = measureRenderedText(words[i].text, style, size);

            if (clampSingleWord && metrics.width > safeW) {
                var lo = 0.1;
                var hi = size;

                for (var n = 0; n < 20; n++) {
                    var mid = (lo + hi) / 2;
                    var testWidth = measureRenderedText(words[i].text, style, mid).width;
                    if (testWidth <= safeW) lo = mid;
                    else hi = mid;
                }

                size = lo;
                metrics = measureRenderedText(words[i].text, style, size);
            }

            sizes.push(size);
            widths.push(metrics.width);
            heights.push(metrics.height);

            var gap = measureSpaceWidth(style, size);
            if (!isFinite(gap) || gap < 0) gap = size * 0.25;
            gaps.push(gap);
        }

        return { sizes: sizes, widths: widths, heights: heights, gaps: gaps };
    }

    function pushResult(results, wi, rawX, centerY, size) {
        if (!isFinite(rawX)) {
            try {
                prompt('okke apna hai ', JSON.stringify({
                    id: c && c.id,
                    mode: mode,
                    wi: wi,
                    word: words && words[wi] && words[wi].text,
                    rawX: rawX,
                    W: W,
                    H: H,
                    size: size
                }));
            } catch (e) {
                prompt('Non-finite X (stringify failed): id=' + (c && c.id) + ' wi=' + wi);
            }
        }
        results[wi] = {
            x: rawX,
            y: centerY / H,
            size: size
        };
    }

    var results = new Array(words.length);

    if (mode === 'row') {
        var rScale = 1;
        var rm = measureAll(rScale, false);
        var totalW = 0;
        for (var ri = 0; ri < words.length; ri++) {
            totalW += rm.widths[ri] + (ri ? rm.gaps[ri - 1] : 0);
        }
        var rIter = 0;
        while (totalW > safeW && rIter < 16) {
            rScale *= Math.max(0.05, (safeW / totalW) * 0.96);
            rm = measureAll(rScale, false);
            totalW = 0;
            for (ri = 0; ri < words.length; ri++) {
                totalW += rm.widths[ri] + (ri ? rm.gaps[ri - 1] : 0);
            }
            rIter++;
        }

        var rowY = clamp((innerT + innerB) / 2, innerT, innerB);
        var rowLeft = clamp(desiredX - totalW / 2, innerL, Math.max(innerL, innerR - totalW));
        var rCursor = isRTL ? rowLeft + totalW : rowLeft;

        for (ri = 0; ri < words.length; ri++) {
            if (isRTL) {
                if (ri) rCursor -= rm.gaps[ri - 1];
                pushResult(results, ri, (rCursor - rm.widths[ri] / 2) / W, rowY, rm.sizes[ri]);
                rCursor -= rm.widths[ri];
            } else {
                if (ri) rCursor += rm.gaps[ri - 1];
                pushResult(results, ri, (rCursor + rm.widths[ri] / 2) / W, rowY, rm.sizes[ri]);
                rCursor += rm.widths[ri];
            }
        }
    } else if (mode === 'column') {
        var cScale = 1;
        var cm = measureAll(cScale, true);
        var colGap = 14 * mogrtFontFactor;
        var totalH = 0;
        for (var ci = 0; ci < words.length; ci++) {
            totalH += cm.heights[ci] + (ci ? colGap : 0);
        }
        var cIter = 0;
        while (totalH > safeH && cIter < 16) {
            cScale *= Math.max(0.05, (safeH / totalH) * 0.95);
            cm = measureAll(cScale, true);
            colGap = 14 * mogrtFontFactor * cScale;
            totalH = 0;
            for (ci = 0; ci < words.length; ci++) {
                totalH += cm.heights[ci] + (ci ? colGap : 0);
            }
            cIter++;
        }

        var yCol = Math.max(innerT, innerB - totalH);
        for (ci = 0; ci < words.length; ci++) {
            var cy = yCol + cm.heights[ci] / 2;
            pushResult(results, ci, desiredX / W, cy, cm.sizes[ci]);
            yCol += cm.heights[ci] + colGap;
        }
    } else if (mode === 'square') {
        var cols = Math.max(1, Math.ceil(Math.sqrt(words.length)));
        var rowsCount = Math.max(1, Math.ceil(words.length / cols));
        var sm = measureAll(0.85, true);
        var cellW = safeW / cols;
        var cellH = safeH / rowsCount;

        for (var si = 0; si < words.length; si++) {
            var sr = Math.floor(si / cols);
            var sc = si % cols;
            var scx = clamp(innerL + (sc + 0.5) * cellW, innerL, innerR);
            var scy = clamp(innerT + (sr + 0.5) * cellH, innerT, innerB);
            pushResult(results, si, scx / W, scy, sm.sizes[si]);
        }
    } else if (mode === 'diagonal') {
        var groups = groupDiagonalWords(words);
        var dm = measureAll(0.92, true);
        var stepX = Math.min(safeW * 0.14, (safeW - 120) / Math.max(1, groups.length));
        var stepY = Math.min(safeH * 0.11, safeH / Math.max(1, groups.length));
        var startX = clamp(innerL + 80, innerL, innerR - 80);
        var startY = clamp(innerT + 60, innerT, innerB - groups.length * stepY);

        for (var gi = 0; gi < groups.length; gi++) {
            var g = groups[gi];
            var groupW = 0;
            for (var gk = 0; gk < g.length; gk++) {
                var gIdx = g[gk];
                groupW += dm.widths[gIdx] + (gk ? dm.gaps[gIdx - 1] : 0);
            }
            var gx = clamp(
                startX + gi * stepX + groupW / 2,
                innerL + groupW / 2,
                Math.max(innerL + groupW / 2, innerR - groupW / 2)
            );
            var gy = clamp(startY + gi * stepY, innerT, innerB);
            var gCursor = gx - groupW / 2;

            for (gk = 0; gk < g.length; gk++) {
                gIdx = g[gk];
                if (gk) gCursor += dm.gaps[gIdx - 1];
                pushResult(results, gIdx, (gCursor + dm.widths[gIdx] / 2) / W, gy, dm.sizes[gIdx]);
                gCursor += dm.widths[gIdx];
            }
        }
    } else {
        // Default: bottom-up wrapping
        function makeLayout(scale) {
            var m = measureAll(scale, true);
            var rows = [];
            var row = null;
            var i;

            for (i = 0; i < words.length; i++) {
                if (!row) row = { indexes: [], width: 0, height: 0 };
                var leading = row.indexes.length ? m.gaps[i - 1] : 0;
                if (row.indexes.length && row.width + leading + m.widths[i] > safeW) {
                    rows.push(row);
                    row = { indexes: [], width: 0, height: 0 };
                    leading = 0;
                }
                row.indexes.push(i);
                row.width += leading + m.widths[i];
                row.height = Math.max(row.height, m.heights[i]);
            }
            if (row && row.indexes.length) rows.push(row);

            var blockH = 0;
            for (i = 0; i < rows.length; i++) {
                blockH += rows[i].height;
                if (i) blockH += Math.min(rows[i - 1].height, rows[i].height) * 0.16;
            }
            return { rows: rows, sizes: m.sizes, widths: m.widths, gaps: m.gaps, height: blockH };
        }

        var scale = 1;
        var layout = makeLayout(scale);
        var iteration = 0;

        while (layout.height > safeH && iteration < 16) {
            scale *= Math.max(0.05, (safeH / layout.height) * 0.98);
            layout = makeLayout(scale);
            iteration++;
        }

        var top = Math.max(innerT, innerB - layout.height);
        var yCursor = top;

        for (var r = 0; r < layout.rows.length; r++) {
            var row = layout.rows[r];
            var rowCenterY = yCursor + row.height / 2;
            var left = clamp(desiredX - row.width / 2, innerL, Math.max(innerL, innerR - row.width));
            var cursor = isRTL ? left + row.width : left;

            for (var j = 0; j < row.indexes.length; j++) {
                var wi = row.indexes[j];
                var width = layout.widths[wi];

                if (isRTL) {
                    if (j) cursor -= layout.gaps[wi - 1];
                    pushResult(results, wi, (cursor - width / 2) / W, rowCenterY, layout.sizes[wi]);
                    cursor -= width;
                } else {
                    if (j) cursor += layout.gaps[wi - 1];
                    pushResult(results, wi, (cursor + width / 2) / W, rowCenterY, layout.sizes[wi]);
                    cursor += width;
                }
            }

            yCursor += row.height;
            if (r < layout.rows.length - 1) {
                yCursor += Math.min(row.height, layout.rows[r + 1].height) * 0.16;
            }
        }
    }

    wordLayoutCache[cacheId] = {
        key: key,
        positions: results
    };

    return results;
}
    function ccClampWordLayoutPosition(raw,word,style,layout){
        var mc=getMogrtCanvas();
        var finalSize=layout&&layout.size!==undefined?layout.size:style.size;
        var halfW=measureWordWidth(word.text,style,finalSize)/(2*mc.width);
        var halfH=measureWordHeight(style,finalSize)/(2*mc.height);
        var minX=SAFE.left+halfW,maxX=SAFE.right-halfW;
        var minY=SAFE.top+halfH,maxY=SAFE.bottom-halfH;
        if(minX>maxX)minX=maxX=(SAFE.left+SAFE.right)/2;
        if(minY>maxY)minY=maxY=(SAFE.top+SAFE.bottom)/2;
        return {x:clamp(raw.x,minX,maxX),y:clamp(raw.y,minY,maxY)};
    }

  function effectiveWordPosition(c,index,basePositions){
        var e=getWordEdit(c,index);
        if(e.position)return {x:Number(e.position.x),y:Number(e.position.y)};
        var p=basePositions[index]||{x:.5,y:.82};
        var fam=ccFamilyOffset(c&&c.id);
        return {x:Number(p.x)+fam.dx,y:Number(p.y)+fam.dy};
    }

    // ====================================================
    // WORD STYLE
    // ====================================================

    function applyWordStyle(el,c,index,layout){
        var t=CapState.get().template||{};
        var s=wordStyle(c,index);
        var scale=getPreviewScale();

        var mogrtSize=
            layout&&layout.size!==undefined
                ?layout.size
                :s.size;

        var font=String(s.font).replace(/["\\]/g,"");
        ensureEditorFont(font);

        el.style.fontFamily='"'+font+'",Arial,sans-serif';
        el.style.fontSize=Math.max(1,mogrtSize*scale)+"px";
        el.style.letterSpacing=
            (trackingAdvance(s,mogrtSize)*scale)+"px";

        el.style.color=s.color;
        el.style.display="inline-block";
        el.style.whiteSpace="nowrap";
        el.style.lineHeight="1.12";
        el.style.fontWeight="normal";
        el.style.fontStyle="normal";
        el.style.padding="0";
        el.style.margin="0";
        el.style.border="0";
        el.style.position="absolute";
        el.style.width="auto";
        el.style.height="auto";
        el.style.boxSizing="border-box";
        el.style.cursor="move";
        el.style.userSelect="none";

        // Stable positioning, no CSS animation shifting words.
        el.style.animation="none";
        el.style.transition="none";
        el.style.transform="translate(-50%,-50%)";

        var shadows=[];

        if(t.shadow&&t.shadow.enabled){
            var a=(t.shadow.angle||0)*Math.PI/180;
            var d=(t.shadow.distance||0)*scale;
            var sc=t.shadow.color||"#000";

            shadows.push(
                (Math.cos(a)*d)+"px "+
                (Math.sin(a)*d)+"px "+
                ((t.shadow.blur||0)*scale)+"px "+
                hexRGBA(sc,t.shadow.opacity)
            );
        }

        if(t.glow&&t.glow.enabled){
            var g=(t.glow.size||20)*scale;
            var gc=hexRGBA(
                t.glow.color||"#fff",
                t.glow.opacity
            );

            shadows.push("0 0 "+g+"px "+gc);
            shadows.push("0 0 "+(g*1.8)+"px "+gc);
        }

        el.style.textShadow=shadows.join(",");
        // Preserve the exact existing shadow/glow settings for gradient text.
        // Applying text-shadow to transparent gradient glyphs makes CEP paint dark ink.
        el.__ccTextShadows=shadows;
        ccApplyPreviewBackground(el);
    }

    // Unicode code-point guard: emoji are pictographs, not ordinary text-fill glyphs.
    // Treat ZWJ, variation selectors, flags and skin modifiers as part of emoji runs.
    function ccEmojiPoint(cp){
        return (cp>=0x1F000&&cp<=0x1FAFF)||
            (cp>=0x2600&&cp<=0x27BF)||
            (cp>=0x2300&&cp<=0x23FF)||
            (cp>=0x2B00&&cp<=0x2BFF)||
            cp===0x00A9||cp===0x00AE||cp===0x3030||cp===0x303D||
            cp===0x3297||cp===0x3299;
    }
    function ccSplitEmojiRuns(value){
        var s=String(value||''),points=[];
        for(var i=0;i<s.length;){
            var cp=s.codePointAt(i),size=cp>0xFFFF?2:1;
            points.push({text:s.substr(i,size),cp:cp});i+=size;
        }
        var runs=[],buffer='',mode=null;
        for(var j=0;j<points.length;j++){
            var p=points[j],cp=p.cp;
            var emoji=ccEmojiPoint(cp);
            if((cp>=0x30&&cp<=0x39||cp===0x23||cp===0x2A)&&
               points[j+1]&&(points[j+1].cp===0x20E3||
                   (points[j+1].cp===0xFE0F&&points[j+2]&&points[j+2].cp===0x20E3)))
                emoji=true;
            var special=cp===0xFE0F||cp===0xFE0E||cp===0x200D||
                cp===0x20E3||(cp>=0x1F3FB&&cp<=0x1F3FF);
            if(special)emoji=mode===true||
                (points[j+1]&&ccEmojiPoint(points[j+1].cp));
            if(cp===0x200D&&mode===true)emoji=true;
            if(mode!==null&&emoji!==mode){runs.push({text:buffer,emoji:mode});buffer='';}
            buffer+=p.text;mode=emoji;
        }
        if(buffer)runs.push({text:buffer,emoji:mode});
        return runs;
    }
    function ccOnlyEmoji(value){
        var runs=ccSplitEmojiRuns(value),found=false;
        for(var i=0;i<runs.length;i++){
            if(!runs[i].emoji&&runs[i].text.trim())return false;
            if(runs[i].emoji)found=true;
        }
        return found;
    }
    // Text fill is separate from the solid word background. A CSS gradient with
    // transparent text plus inherited text-shadow appears almost black in CEP.
    // Put shadows on the visible gradient glyphs using drop-shadow instead;
    // filters do not change word measurements or saved positions.
    function ccApplyTextGradient(el,style){
        var colors=ccGradientStyle(style.color,style.color2,style.gradientAngle);
        var gradient=colors.gradient&&style.gradient!==false;
        var textValue=el.textContent;
        var runs=ccSplitEmojiRuns(textValue);
        var hasEmoji=runs.some(function(run){return run.emoji;});
        el.style.color=colors.color;
        el.style.webkitTextFillColor=colors.color;

        // Keep original solid-word rendering unchanged unless emoji handling is needed.
        if(!gradient&&!hasEmoji)return;
        var shadows=el.__ccTextShadows||[];
        el.style.textShadow='none';
        el.textContent='';
        for(var i=0;i<runs.length;i++){
            var run=runs[i],span=document.createElement('span');
            span.textContent=run.text;
            span.style.display='inline';
            span.style.whiteSpace='pre';
            if(run.emoji){
                // Native color emoji: never receive Page1/Page3 text fill or gradient.
                span.style.color='initial';
                span.style.webkitTextFillColor='initial';
                span.style.backgroundImage='none';
                span.style.textShadow='none';
                span.style.filter='none';
                span.style.fontFamily='"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
            }else if(gradient){
                span.style.color=colors.color;
                span.style.backgroundImage='linear-gradient('+colors.gradientAngle+'deg,'+
                    colors.color+','+colors.color2+')';
                span.style.backgroundRepeat='no-repeat';
                span.style.webkitBackgroundClip='text';
                span.style.backgroundClip='text';
                span.style.webkitTextFillColor='transparent';
                span.style.textShadow='none';
                if(shadows.length){
                    span.style.filter=shadows.map(function(shadow){return 'drop-shadow('+shadow+')';}).join(' ');
                }
            }else{
                span.style.color=colors.color;
                span.style.webkitTextFillColor=colors.color;
                span.style.textShadow=shadows.join(',');
            }
            el.appendChild(span);
        }
    }

    // ====================================================
    // TEMPLATE ANIMATION PREVIEW (timeline synchronized)
    // ====================================================
    // Animate a word visually without changing its stored X/Y or font metrics.
    // In LINE mode every word uses the SAME caption start, so the entire line
    // animates together. In WORD mode the individual word start is used.
    function capCrushAnimationEase(progress,bounce){
        progress=clamp(progress,0,1);
        var b=Math.max(0,Number(bounce)||0);
        var c=1.70158*clamp(b/100,0,2);
        var t=progress-1;
        return 1+(c+1)*t*t*t+c*t*t;
    }

    function capCrushAnimationProgress(elapsed,duration,bounce){
        duration=Number(duration)||0;
        if(duration<=0)return 1;
        return capCrushAnimationEase(elapsed/duration,bounce);
    }

    function applyWordAnimation(el,c,w,mode){
        var template=CapState.get().template||{};
        var a=template.animation||{};
        var start=mode==="word"?Number(w.start):Number(c.start);
        var elapsed=Math.max(0,currentTime-(isFinite(start)?start:0));
        var fadeDuration=Math.max(0,Number(a.fadeDuration)||0);
        var slideDuration=Math.max(0,Number(a.slideDuration)||0);
        var zoomDuration=Math.max(0,Number(a.zoomDuration)||0);
        var blurDuration=Math.max(0,Number(a.blurDuration)||0);
        var slideX=Number(a.slideX)||0,slideY=Number(a.slideY)||0;
        var slideOn=slideDuration>0&&(slideX!==0||slideY!==0);
        var zoomOn=zoomDuration>0&&Number(a.zoom)>0;
        var blurOn=blurDuration>0&&Number(a.blur)>0;

        // The outer div stays anchored with translate(-50%, -50%).
        // Extra visual transforms have no effect on offsetWidth or exported positions.
        var progress=slideOn?capCrushAnimationProgress(elapsed,slideDuration,a.slideBounce):1;
        var scale=getPreviewScale();
        var moveX=slideOn?slideX*scale*(1-progress):0;
        var moveY=slideOn?slideY*scale*(1-progress):0;
        var zoom=1;
        if(zoomOn){
            var startZoom=Number(a.zoom)>=10?Number(a.zoom)/100:Number(a.zoom);
            startZoom=clamp(startZoom,.01,2);
            var zp=capCrushAnimationProgress(elapsed,zoomDuration,a.zoomBounce);
            zoom=startZoom+(1-startZoom)*zp;
        }
        var opacity=fadeDuration>0?clamp(elapsed/fadeDuration,0,1):1;
        var blur=blurOn?Math.max(0,(Number(a.blur)||0)*scale*(1-
            capCrushAnimationProgress(elapsed,blurDuration,0))):0;

        el.style.animation="none";
        el.style.transition="none";
        el.style.transform="translate(-50%, -50%) translate("+
            moveX.toFixed(3)+"px,"+moveY.toFixed(3)+"px) scale("+
            zoom.toFixed(5)+")";
        el.style.opacity=String(opacity);
        el.style.filter=blur>0?"blur("+blur.toFixed(3)+"px)":"none";
    }

    // ====================================================
    // CAPTION RENDERING
    // ====================================================

    function wordIsVisible(c,w,mode){
        if(mode==="line"||mode==="line-highlight"){
            return currentTime>=c.start&&currentTime<=c.end;
        }
        return currentTime>=w.start&&currentTime<=w.end;
    }

    function renderOverlay(){
    var captions=CapState.get().captions||[];
    var mode=currentDisplayMode();
    var seen={};
    var activeBox=null;
    var activeCaption=null;

    for(var i=0;i<captions.length;i++){
        var c=captions[i];
        var words=rebuildCaptionWords(c);
        var resolvedMode=ccCaptionPosMode(c);
        var basePositions=measureWordPositions(c,words,resolvedMode);
        var captionVisible=false;

        for(var j=0;j<words.length;j++){
            var w=words[j];
            var key=wordKey(c.id,j);

            if(!wordIsVisible(c,w,mode))continue;
            captionVisible=true;

            var el=overlayNodes[key];

            if(!el){
                el=document.createElement("div");
                el.className="caption-render capcrush-word";
                el.dataset.captionId=c.id;
                el.dataset.wordIndex=j;
                el.dataset.key=key;

                el.onmousedown=startWordDrag;
                el.onclick=function(e){
                    e.stopPropagation();
                    selectWord(
                        this.dataset.captionId,
                        parseInt(this.dataset.wordIndex,10)
                    );
                };

                overlay.appendChild(el);
                overlayNodes[key]=el;
            }

            el.classList.remove("caption-anim-unit");
            el.textContent=w.text;
            applyWordStyle(el,c,j,basePositions[j]);
            ccApplyTextGradient(el,wordStyle(c,j));
            // Scrubbing and playback use the same elapsed-time animation frame.
            applyWordAnimation(el,c,w,mode);

            if(mode==="line-highlight"){
                var on=
                    currentTime>=Number(w.start)&&
                    currentTime<Number(w.end);

                var templateForHighlight=CapState.get().template||{};
                var first=on?importantColor():baseColor();
                var second=on
                    ?(templateForHighlight.importantColor2||first)
                    :((templateForHighlight.text||{}).color2||first);
                var highlightStyle=ccGradientStyle(first,second,
                    (templateForHighlight.text||{}).gradientAngle||90);
                el.textContent=w.text;
                el.style.color=first;
                ccApplyTextGradient(el,highlightStyle);
            }

            var selected=
                selectedWord&&
                String(selectedWord.captionId)===String(c.id)&&
                selectedWord.index===j;

            el.classList.toggle("selected",!!selected);
            el.style.outline=selected
                ?"1px solid rgba(255,75,75,.95)"
                :"none";
            el.style.outlineOffset=selected?"5px":"0";
            el.style.borderRadius="3px";

            var rawPos=effectiveWordPosition(
                c,j,basePositions
            );

            // Use the very same font metrics and bounds as final MOGRT JSON.
            // DOM offsetWidth rounds differently for mixed-size Page3 templates.
            var pos=ccClampWordLayoutPosition(rawPos,w,wordStyle(c,j),basePositions[j]);

            setOverlayPosition(el,pos);
            seen[key]=true;

            if(!activeCaption||String(activeCaption.id)===String(c.id)){
                activeCaption=c;
                var mc=getMogrtCanvas();
                var st=wordStyle(c,j);
                var sz=basePositions[j]?basePositions[j].size:st.size;
                var hw=measureWordWidth(w.text,st,sz)/(2*mc.width);
                var hh=measureWordHeight(st,sz)/(2*mc.height);
                if(!activeBox){
                    activeBox={left:pos.x-hw,right:pos.x+hw,top:pos.y-hh,bottom:pos.y+hh};
                }else{
                    activeBox.left=Math.min(activeBox.left,pos.x-hw);
                    activeBox.right=Math.max(activeBox.right,pos.x+hw);
                    activeBox.top=Math.min(activeBox.top,pos.y-hh);
                    activeBox.bottom=Math.max(activeBox.bottom,pos.y+hh);
                }
            }
        }
        if(captionVisible&&!ccActiveFamilyId)ccActiveFamilyId=c.id;
    }

    var famBox=ccEnsureFamilyBox();
    if(famBox&&activeBox&&activeCaption){
        var f=videoFrameBox();
        ccActiveFamilyId=activeCaption.id;
        famBox.dataset.captionId=activeCaption.id;
        famBox.style.display="block";
        famBox.style.left=(f.left+activeBox.left*f.width)+"px";
        famBox.style.top=(f.top+activeBox.top*f.height)+"px";
        famBox.style.width=Math.max(18,(activeBox.right-activeBox.left)*f.width)+"px";
        famBox.style.height=Math.max(18,(activeBox.bottom-activeBox.top)*f.height)+"px";
    }else if(famBox){
        famBox.style.display="none";
    }

    for(var id in overlayNodes){
        if(
            Object.prototype.hasOwnProperty.call(overlayNodes,id)&&
            !seen[id]
        ){
            if(overlayNodes[id].parentNode){
                overlayNodes[id].parentNode.removeChild(
                    overlayNodes[id]
                );
            }
            delete overlayNodes[id];
        }
    }
}    function resetOverlay(){
        overlay.innerHTML="";
        overlayNodes={};
        renderOverlay();
    }

    // ====================================================
    // WORD EDITOR
    // ====================================================

    function createWordEditor(){
        if(editorPanel)return;

        editorPanel=document.createElement("div");
        editorPanel.id="captionEditorPanel";
        editorPanel.style.cssText=
            "position:fixed;right:18px;top:88px;width:238px;"+
            "background:#151515;border:1px solid #3d3d3d;"+
            "border-radius:12px;padding:12px;z-index:10000;"+
            "color:#fff;display:none;"+
            "box-shadow:0 12px 38px rgba(0,0,0,.55);"+
            "font-family:Arial,sans-serif;";

        editorPanel.innerHTML=
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">'+
                '<div>'+
                    '<div style="font-size:12px;color:#999">WORD EDITOR</div>'+
                    '<div id="ccWordName" style="font-weight:700;font-size:18px;max-width:185px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div>'+
                '</div>'+
                '<button id="ccCloseEditor" style="background:none;border:0;color:#aaa;font-size:18px;cursor:pointer">×</button>'+
            '</div>'+
            '<label style="display:block;font-size:11px;color:#999;margin-bottom:3px">Font / PostScript name</label>'+
            '<input id="ccEditFont" style="width:100%;box-sizing:border-box;margin-bottom:9px;background:#222;color:#fff;border:1px solid #444;border-radius:5px;padding:6px">'+
            '<div style="display:flex;gap:8px">'+
                '<div style="flex:1">'+
                    '<label style="display:block;font-size:11px;color:#999;margin-bottom:3px">Size</label>'+
                    '<input id="ccEditSize" type="number" min="10" max="600" style="width:100%;box-sizing:border-box;background:#222;color:#fff;border:1px solid #444;border-radius:5px;padding:6px">'+
                '</div>'+
                '<div style="width:62px">'+
                    '<label style="display:block;font-size:11px;color:#999;margin-bottom:3px">Color 1</label>'+
                    '<input id="ccEditColor" type="color" style="width:100%;height:30px;padding:0;border:1px solid #444;border-radius:5px;background:#222">'+
                '</div>'+
            '</div>'+
            '<label style="display:block;font-size:11px;color:#999;margin-top:8px;margin-bottom:3px">Color 2 (same color = solid)</label>'+
            '<input id="ccEditColor2" type="color" style="height:30px;width:100%;padding:0;background:#222;border:1px solid #444">'+
            '<label style="display:flex;align-items:center;gap:7px;margin:11px 0">'+
                '<input id="ccEditImportant" type="checkbox">'+
                '<span>Important word</span>'+
            '</label>'+
            '<div id="ccWordPosition" style="font-size:11px;color:#999;margin-bottom:9px"></div>'+
            '<div style="display:flex;gap:7px">'+
                '<button id="ccResetPosition" style="flex:1;padding:7px;background:#262626;color:#ddd;border:1px solid #444;border-radius:6px;cursor:pointer">Reset pos</button>'+
                '<button id="ccApplyAll" style="flex:1;padding:7px;background:#262626;color:#ddd;border:1px solid #444;border-radius:6px;cursor:pointer">Apply all</button>'+
            '</div>'+
            '<button id="ccReflowAll" style="width:100%;margin-top:9px;padding:8px;background:#222;color:#eee;border:1px solid #555;border-radius:6px;cursor:pointer">Recalculate all word spacing</button>'+
            '<div style="font-size:10px;color:#777;margin-top:8px">Drag word on video to change its position. Ctrl + A, then L = apply style + position offset to all words.</div>';

        (function(){var col=ccGetSideColumn();col.insertBefore(editorPanel,col.firstChild);})();

        document.getElementById("ccCloseEditor").onclick=function(){
            editorPanel.style.display="none";
        };

        document.getElementById("ccEditFont").oninput=updateSelectedWordStyle;
        document.getElementById("ccEditSize").oninput=updateSelectedWordStyle;
        document.getElementById("ccEditColor").oninput=updateSelectedWordStyle;
        document.getElementById("ccEditColor2").oninput=updateSelectedWordStyle;
        document.getElementById("ccEditImportant").onchange=updateSelectedWordImportant;
        document.getElementById("ccResetPosition").onclick=resetSelectedWordPosition;
        document.getElementById("ccApplyAll").onclick=applySelectedToAll;
        document.getElementById("ccReflowAll").onclick=reflowAllWordPositions;
    }

    function selectedWordData(){
        if(!selectedWord)return null;

        var c=findCaption(selectedWord.captionId);
        if(!c)return null;

        var words=rebuildCaptionWords(c);
        var index=selectedWord.index;

        if(index<0||index>=words.length)return null;

        var base=measureWordPositions(c,words);
        var pos=effectiveWordPosition(c,index,base);

        return {
            caption:c,
            words:words,
            index:index,
            word:words[index],
            basePositions:base,
            position:pos,
            style:wordStyle(c,index),
            important:wordImportant(c,index)
        };
    }

    function openWordEditor(){
        createWordEditor();

        var d=selectedWordData();
        if(!d)return;
        // openWordEditor() mein, var d=selectedWordData(); if(!d)return; ke baad
/*prompt("Debug", JSON.stringify({
  word: d.word.text,
  important: d.important,
  fontUsed: d.style.font,
  captionStyle: d.caption.style,
  wordEdit: getWordEdit(d.caption, d.index),
  templateFont: (CapState.get().template||{}).text
}, null, 1));*/

        document.getElementById("ccWordName").textContent=
            d.word.text||"(word)";

        document.getElementById("ccEditFont").value=d.style.font;
        document.getElementById("ccEditSize").value=d.style.size;
        
       //    prompt("Style Data:", JSON.stringify(d.style, null, 2));        
       document.getElementById("ccEditColor").value=d.style.color;
        document.getElementById("ccEditColor2").value=d.style.color2||d.style.color;
        document.getElementById("ccEditImportant").checked=!!d.important;

        document.getElementById("ccWordPosition").textContent=
            "Position  X "+d.position.x.toFixed(3)+
            "   Y "+d.position.y.toFixed(3);

        editorPanel.style.display="block";
    }

    function updateSelectedWordStyle(){
        var d=selectedWordData();
        if(!d)return;
         var base=captionBaseStyle(d.caption);
        var e=getWordEdit(d.caption,d.index);
        var s=e.style||{};
         var t=CapState.get().template||{};
        var s=e.style||{};
       
        //alert(d.important);
        //alert(document.getElementById("ccEditSize").value+" h"+d.style.size+"\ncolor:"+document.getElementById("ccEditColor").value+" "+d.style.color);
        d.style.size=document.getElementById("ccEditSize").value;
        if(!d.important){
        ccS1=d.style.size;
         }
        else{
            simp2=d.style.size;
            
        }
        var style={
            font:document.getElementById("ccEditFont").value||d.style.font,
            size:Number(document.getElementById("ccEditSize").value)||d.style.size,
            color:document.getElementById("ccEditColor").value||d.style.color,
            color2:document.getElementById("ccEditColor2").value||d.style.color2||d.style.color,
            gradient:document.getElementById("ccEditColor").value.toLowerCase()!==
                document.getElementById("ccEditColor2").value.toLowerCase(),
            gradientAngle:d.style.gradientAngle,
            tracking:d.style.tracking,
            
        };
        //alert(d.style.color+" "+style.color+" "+document.getElementById("ccEditColor").value);
        updateWordEdit(d.caption,d.index,{style:style});
        if(s){
            delete s.gradient;
        }
        renderOverlay();
        scheduleSave();
    }

    function updateSelectedWordImportant(){
        var d=selectedWordData();
        if(!d)return;

        var checked=document.getElementById("ccEditImportant").checked;
        var edits=cloneWordEdits(d.caption);
        var key=String(d.index);
        var e=edits[key]||{};
        
        e.important=checked;
        
        if(e.style){
                   

            delete e.style.color;
                    

            delete e.style.color2;
                  

            delete e.style.gradient;
                    
            if(!e.style.font&&!e.style.size&&!e.style.tracking){
                        

                delete e.style;
            }
        }

        edits[key]=e;

        CapState.updateCaption(d.caption.id,{wordEdits:edits});

        var updated=selectedWordData();
        if(updated){
            document.getElementById("ccEditColor").value=updated.style.color;
             document.getElementById("ccEditColor2").value=updated.style.color2||updated.style.color;
        }

        renderOverlay();
        scheduleSave();
    }

    function resetSelectedWordPosition(){
        var d=selectedWordData();
        if(!d)return;

        clearWordPosition(d.caption,d.index);
        renderOverlay();
        scheduleSave();
        openWordEditor();
    }

    function reflowAllWordPositions(){
        var items=CapState.get().captions||[];

        for(var i=0;i<items.length;i++){
            var c=items[i];
            var edits=cloneWordEdits(c);

            for(var key in edits){
                if(Object.prototype.hasOwnProperty.call(edits,key)){
                    delete edits[key].position;
                }
            }

            CapState.updateCaption(c.id,{wordEdits:edits});
        }

        clearWordLayoutCache();
        renderOverlay();
        scheduleSave();
        openWordEditor();

        var message=document.getElementById("editorMessage");
        if(message){
            message.textContent=
                "All word positions recalculated; individual styles preserved.";
        }
    }

    function applySelectedToAll() {

    var selected = selectedWordData();
    if (!selected) return;

    // Selected word ki category
    var targetImportant = selected.important;

    // Selected word ki style
    var style = copyStyle(selected.style);

    // Position offset calculate karo
    var selectedBase =
        selected.basePositions[selected.index] ||
        { x: 0.5, y: 0.82 };

    var dx = selected.position.x - selectedBase.x;
    var dy = selected.position.y - selectedBase.y;

    var captions = CapState.get().captions || [];
    var changed = 0;

    for (var i = 0; i < captions.length; i++) {

        var c = captions[i];
        var words = rebuildCaptionWords(c);
        var edits = cloneWordEdits(c);

        // Pehle original positions calculate karo
        var base = measureWordPositions(c, words);

        for (var j = 0; j < words.length; j++) {

            // Sirf same category ke words
            if (wordImportant(c, j) !== targetImportant) {
                continue;
            }

            var key = String(j);
            var old = edits[key] || {};

            // Selected word ki style apply karo
            old.style = copyStyle(style);

            // Important flag preserve karo
            // Isko change nahi karna

            // Same position offset apply karo
            if (base[j]) {
                old.position = {
                    x: clamp(
                        base[j].x + dx,
                        SAFE.left,
                        SAFE.right
                    ),
                    y: clamp(
                        base[j].y + dy,
                        SAFE.top,
                        SAFE.bottom
                    )
                };
            }

            edits[key] = old;
            changed++;
        }

        CapState.updateCaption(c.id, {
            wordEdits: edits
        });
    }

    clearWordLayoutCache();

    renderOverlay();
    scheduleSave();
    openWordEditor();

    var msg = document.getElementById("editorMessage");

    if (msg) {
        msg.textContent =
            "Applied to " + changed + " " +
            (targetImportant ? "Important" : "Normal") +
            " words only.";
    }
}

    function selectWord(captionId,index){
        var c=findCaption(captionId);
        var words=c?rebuildCaptionWords(c):[];

        if(!c||index<0||index>=words.length)return;

        selectedWord={
            captionId:c.id,
            index:index
        };

        if(CapState.setSelectedCaption){
            CapState.setSelectedCaption(c.id);
        }

        renderTrack();
        renderOverlay();
        openWordEditor();
    }

    // ====================================================
    // DRAGGING
    // ====================================================

    function startWordDrag(e){
    e.preventDefault();
    e.stopPropagation();
    var captionId=this.dataset.captionId;
    var index=parseInt(this.dataset.wordIndex,10);
    selectWord(captionId,index);
    showSafeGuide(true);

    var el=overlayNodes[wordKey(captionId,index)];
    var f=videoFrameBox();
    var boxNorm=el?{
        left:(el.offsetLeft-el.offsetWidth/2-f.left)/Math.max(1,f.width),
        right:(el.offsetLeft+el.offsetWidth/2-f.left)/Math.max(1,f.width),
        top:(el.offsetTop-el.offsetHeight/2-f.top)/Math.max(1,f.height),
        bottom:(el.offsetTop+el.offsetHeight/2-f.top)/Math.max(1,f.height)
    }:null;
    ccShowSnapGuides(boxNorm);

    drag={
        type:"word",
        captionId:captionId,
        index:index,
        stageRect:document.getElementById("videoStage").getBoundingClientRect()
    };
    document.onmousemove=moveDrag;
    document.onmouseup=endDrag;
}

function startBlockDrag(e){
    e.preventDefault();
    e.stopPropagation();

    var id=this.classList.contains("caption-resize")
        ?this.parentNode.dataset.id
        :this.dataset.id;

    var c=findCaption(id);
    if(!c)return;

    if(
        !selectedWord||
        String(selectedWord.captionId)!==String(c.id)
    ){
        selectWord(c.id,0);
    }

    drag={
        type:this.classList.contains("caption-resize")
            ?"resize"
            :"block",
        id:id,
        startX:e.clientX,
        origStart:c.start,
        origEnd:c.end
    };

    document.onmousemove=moveDrag;
    document.onmouseup=endDrag;
}

function moveDrag(e){
    if(!drag)return;
    if(drag.type==='cc-broll-move'||drag.type==='cc-broll-resize'){ccMoveBrollDrag(e);return;}

    if(drag.type==="family"){
        var fBox=videoFrameBox();
        var dx=(e.clientX-drag.startX)/Math.max(1,fBox.width);
        var dy=(e.clientY-drag.startY)/Math.max(1,fBox.height);
        ccFamilyOffsets[String(drag.id)]={
            dx:clamp(drag.origDx+dx,-0.8,0.8),
            dy:clamp(drag.origDy+dy,-0.8,0.8)
        };
        renderOverlay();
        if(ccFamilyBoxEl&&ccFamilyBoxEl.style.display!=="none"){
            ccShowSnapGuides({
                left:(ccFamilyBoxEl.offsetLeft-fBox.left)/Math.max(1,fBox.width),
                right:(ccFamilyBoxEl.offsetLeft+ccFamilyBoxEl.offsetWidth-fBox.left)/Math.max(1,fBox.width),
                top:(ccFamilyBoxEl.offsetTop-fBox.top)/Math.max(1,fBox.height),
                bottom:(ccFamilyBoxEl.offsetTop+ccFamilyBoxEl.offsetHeight-fBox.top)/Math.max(1,fBox.height)
            });
        }
        scheduleSave();
        return;
    }

    if(drag.type==="word"){
        var c=findCaption(drag.captionId);
        if(!c)return;

        var f=videoFrameBox();
        var stageRect=drag.stageRect;

        var x=(
            e.clientX-(stageRect.left+f.left)
        )/Math.max(1,f.width);

        var y=(
            e.clientY-(stageRect.top+f.top)
        )/Math.max(1,f.height);

        var el=overlayNodes[wordKey(c.id,drag.index)];
        var pos=safePosition(el,x,y);

        updateWordEdit(c,drag.index,{position:pos});
        renderOverlay();

        var updatedEl=overlayNodes[wordKey(c.id,drag.index)];
        if(updatedEl){
            ccShowSnapGuides({
                left:(updatedEl.offsetLeft-updatedEl.offsetWidth/2-f.left)/Math.max(1,f.width),
                right:(updatedEl.offsetLeft+updatedEl.offsetWidth/2-f.left)/Math.max(1,f.width),
                top:(updatedEl.offsetTop-updatedEl.offsetHeight/2-f.top)/Math.max(1,f.height),
                bottom:(updatedEl.offsetTop+updatedEl.offsetHeight/2-f.top)/Math.max(1,f.height)
            });
        }

        scheduleSave();

        var posLabel=document.getElementById("ccWordPosition");

        if(posLabel){
            posLabel.textContent=
                "Position  X "+pos.x.toFixed(3)+
                "   Y "+pos.y.toFixed(3);
        }

        return;
    }

    var c2=findCaption(drag.id);
    if(!c2)return;

    var delta=(e.clientX-drag.startX)/PX_PER_SEC;

    if(drag.type==="block"){
        var len=drag.origEnd-drag.origStart;
        var start=clamp(
            drag.origStart+delta,
            0,
            Math.max(0,duration-len)
        );

        CapState.updateCaption(c2.id,{
            start:start,
            end:start+len
        });
    }else{
        CapState.updateCaption(c2.id,{
            end:clamp(
                drag.origEnd+delta,
                c2.start+.05,
                duration
            )
        });
    }

    var updated=findCaption(c2.id);
    if(updated)rebuildCaptionWords(updated);

    renderTrack();
    resetOverlay();
    scheduleSave();
}

function endDrag(){
    if(drag&&(drag.type==="word"||drag.type==="family")){
        showSafeGuide(false);
        ccShowSnapGuides(null);
    }

    drag=null;
    document.onmousemove=null;
    document.onmouseup=null;
}

    // ====================================================
    // PAGE3 EXTENSIONS: templates, backgrounds, B-roll, sounds
    // JSX sending and buildRenderItems stay unchanged.
    // ====================================================

    function ccEsc(str){
        return String(str==null?"":str).replace(/[&<>"']/g,function(ch){
            return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch];
        });
    }
    function ccRawBrolls(){
        // Page2 keeps its own private ccApiBrolls array and writes the complete
        // list (enabled AND disabled) into capcrush-project.json on Next.
        if(Array.isArray(ccPage3Brolls))return ccPage3Brolls;
        var state=CapState.get(),sources=[state.apiBrolls,state.ccApiBrolls,global.ccApiBrolls,state.brolls];
        for(var i=0;i<sources.length;i++){
            if(Array.isArray(sources[i]))return sources[i];
        }
        return [];
    }
    function ccBrolls(){
        if(!ccPage3ActiveBrolls)ccPage3ActiveBrolls=ccBuildActiveBrolls();
        return ccPage3ActiveBrolls;
    }
    function ccLoadBrollsFromPage2(){
        ccPage3Brolls=null;
        ccPage3ActiveBrolls=null;
        // Prefer the file that Page2 JUST wrote, not an older CapState copy.
        try{
            if(global.CapStorage&&CapStorage.isCEP()&&
               global.cep&&window.cep.fs&&typeof CapStorage.userDataDir==='function'){
                var path=CapStorage.userDataDir()+'/capcrush-project.json';
                var result=window.cep.fs.readFile(path);
                if(result&&result.err===0){
                    var saved=JSON.parse(result.data);
                    if(Array.isArray(saved.apiBrolls))ccPage3Brolls=saved.apiBrolls;
                }
            }
        }catch(e){console.warn('[CapCrush Page3] Reading Page2 B-Rolls:',e);}
        if(!Array.isArray(ccPage3Brolls)){
            var state=CapState.get();
            var direct=[state.apiBrolls,state.ccApiBrolls,global.ccApiBrolls,state.brolls];
            for(var i=0;i<direct.length;i++){
                if(Array.isArray(direct[i])){ccPage3Brolls=direct[i];break;}
            }
        }
        if(!Array.isArray(ccPage3Brolls))ccPage3Brolls=[];
    }
    function ccBroll(id){
        var all=ccBrolls();
        for(var i=0;i<all.length;i++){
            if(String(all[i].id)===String(id))return all[i];
        }
        return null;
    }
    function ccBuildActiveBrolls(){
        var originals=ccRawBrolls(),seen={},active=[];
        for(var i=0;i<originals.length;i++){
            var b=originals[i];
            if(!b||typeof b!=='object')continue;
            // Page2 identifies B-Rolls independently of caption families.
            // Guard absent/duplicate API IDs so clicks never resolve item #1.
            var key=String(b.id!=null?b.id:'broll_'+i);
            if(seen[key]){
                var suffix=1,base=key;
                do{key=base+'_'+i+'_'+suffix++;}while(seen[key]);
            }
            seen[key]=true;
            if(String(b.id)!==key)b.id=key;
            if(b.enabled!==true)continue; // Exact Page2 activation rule.
            var options=Array.isArray(b.contents)?b.contents:[];
            var selected=parseInt(b.selectedContentIndex,10);
            if(!(selected>=0&&selected<options.length)){
                selected=0;
                // Accept an already-saved URL when older JSON has no index.
                var savedURL=String(b.selectedUrl||'');
                if(savedURL){
                    for(var j=0;j<options.length;j++){
                        if(ccBrollContentURL(options[j],ccBrollIsVideo(options[j],b.type))===savedURL){selected=j;break;}
                    }
                }
            }
            b.selectedContentIndex=selected;
            active.push(b); // Same object as apiBrolls, NOT a caption copy.
        }
        return active;
    }
    function ccBrollIsVideo(item,type){
        if(typeof item==='string')return /\.(mp4|webm|mov)(\?|$)/i.test(item);
        if(item&&typeof item==='object'){
            if(item.videourl||item.videoUrl||item.video_url||item.videos)return true;
            if(item.imgurl||item.imageUrl||item.largeImageURL)return false;
            if(item.url&&/\.(mp4|webm|mov)(\?|$)/i.test(item.url))return true;
        }
        return /^(vid|video)/i.test(type||'');
    }
    function ccSetBrollChoice(b,index){
        if(!b)return;
        var choices=Array.isArray(b.contents)?b.contents:[];
        index=Math.floor(Number(index));
        if(!(index>=0&&index<choices.length))return;
        // Update the ORIGINAL Page2 B-Roll. Other B-Rolls remain unchanged.
        var item=choices[index],isVideo=ccBrollIsVideo(item,b.type);
        var changed=Number(b.selectedContentIndex)!==index ||
            String(b.selectedUrl||'')!==String(ccBrollContentURL(item,isVideo));
        b.selectedContentIndex=index;
        b.selectedContent=item;
        b.selectedUrl=ccBrollContentURL(item,isVideo);
        b.selectedType=isVideo?'video':'img';
        // A different alternative must never reuse the previous local image/video.
        if(changed){delete b.localPath;delete b.assetSourceUrl;}
    }
    function ccSerializeBroll(b){
        // Active subset for final render JSON, with original fields retained.
        var copy=JSON.parse(JSON.stringify(b));
        var content=Array.isArray(b.contents)?b.contents:[];
        var index=Number(b.selectedContentIndex)||0;
        var chosen=content[index]||null;
        var video=ccBrollIsVideo(chosen,b.type);
        copy.sourceIndex=ccRawBrolls().indexOf(b);
        copy.selectedContentIndex=index;
        copy.selectedContent=chosen;
        copy.selectedUrl=ccBrollContentURL(chosen,video);
        copy.selectedType=video?'video':'img';
        copy.enabled=true;
        return copy;
    }
    function ccInput(title,id,type,value,more){
        return '<label class="cc-p3-label">'+title+'<input id="'+id+'" type="'+type+'" value="'+ccEsc(value)+'" '+(more||'')+'></label>';
    }
    function ccPanelCSS(){
        if(document.getElementById('ccPage3AddonsCSS'))return;
        var st=document.createElement('style');st.id='ccPage3AddonsCSS';
        st.textContent=''
          +'#ccPage3Dock{position:fixed;right:12px;top:110px;width:270px;max-height:calc(100vh - 135px);overflow-y:auto;background:#17171c;color:#eee;border:1px solid #393940;border-radius:12px;padding:12px;z-index:9998;box-shadow:0 15px 35px #0008;font:12px Arial,sans-serif}'
          +'#ccPage3Dock button,#ccPage3Dock select,#ccPage3Dock input{font:12px Arial,sans-serif}'
          +'#ccPage3Dock button{background:#292930;border:1px solid #484850;border-radius:6px;color:#eee;cursor:pointer;padding:7px}'
          +'#ccPage3Dock button.active{border-color:#4e8aff;background:#213452}'
          +'#ccPage3Dock .cc-p3-title{font-size:13px;font-weight:bold;margin:0 0 9px}'
          +'#ccPage3Dock .cc-p3-label{display:flex;flex-direction:column;gap:4px;margin:8px 0;color:#bdbdc6}'
          +'#ccPage3Dock .cc-p3-label input{max-width:100%;background:#24242a;border:1px solid #43434a;border-radius:5px;padding:5px;color:#eee}'
          +'#ccPage3Dock .cc-p3-tiles{display:grid;grid-template-columns:1fr 1fr;gap:7px}'
          +'#ccPage3Dock .cc-p3-tile{min-height:70px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:4px;text-align:center}'
          +'#ccPage3Dock .cc-p3-note{font-size:11px;color:#aaa;line-height:1.45;margin:8px 0}'
          +'#ccPage3Dock .cc-p3-medias{display:grid;grid-template-columns:1fr 1fr;gap:7px}'
          +'#ccPage3Dock .cc-p3-media{width:100%;overflow:hidden;padding:3px;min-height:84px}'
          +'#ccPage3Dock .cc-p3-media img,#ccPage3Dock .cc-p3-media video{width:100%;height:87px;object-fit:cover;border-radius:4px}'
          +'#ccPage3Dock .cc-p3-sound{display:flex;align-items:center;justify-content:space-between;width:100%;gap:5px;margin-top:6px}'
          +'#ccPage3Dock .cc-p3-sound.active{border-color:#4e8aff}'
          +'#ccP3BrollLane{position:relative;height:33px;min-width:100%;border-top:1px solid #45454d;border-bottom:1px solid #45454d;background:#141b23}'
          +'#ccP3BrollLane .cc-p3-bclip{position:absolute;top:4px;height:25px;background:#224a59;border:1px solid #4195aa;color:#e1f8ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:11px Arial;padding:5px;cursor:move;border-radius:4px;box-sizing:border-box}'
          +'#ccP3BrollLane .cc-p3-bclip.active{background:#305c93;border-color:#80aaff}'
          +'#ccP3BrollLane .cc-p3-bhandle{position:absolute;right:0;top:0;width:8px;height:100%;background:#8dd8f888;cursor:ew-resize}'
          +'#ccP3BrollLabel{color:#9dc4ce;font:11px Arial;padding:4px 8px;background:#182029}'
          +'#ccPage3Dock .cc-p3-tabs{display:flex;gap:5px;margin-bottom:10px;flex-wrap:wrap}'
          +'#ccPage3Dock .cc-p3-tabs button{flex:1;padding:6px 3px}'
          +'#pageEditor:not(.active) #ccPage3Dock{display:none!important}';
        document.head.appendChild(st);
    }
   function ccDock() {
    if (ccEditorDock) return;

    ccPanelCSS();

    var editorPage = document.getElementById('pageEditor');
    if (!editorPage) return;

    ccEditorDock = document.createElement('div');
    ccEditorDock.id = 'ccPage3Dock';

    ccGetSideColumn().appendChild(ccEditorDock);

    ccDrawDock();
}
    // Right-side column inside #editorWorkspace. Both panels (word editor + template/b-roll/sound dock)
    // live here in normal layout flow, so nothing can overlap the Export button any more.
    function ccGetSideColumn(){
        var ws=document.getElementById('editorWorkspace');
        var col=document.getElementById('p3SideCol');
        if(!col){
            col=document.createElement('div');col.id='p3SideCol';
            (ws||document.getElementById('pageEditor')).appendChild(col);
            if(ws)ws.classList.add('has-side');
        }
        return col;
    }
    function ccDrawDock(){
        if(!ccEditorDock)return;
        var tabs=['template','background','caption','broll','sounds'];
        var html='<div class="cc-p3-tabs">';
        for(var i=0;i<tabs.length;i++){
            html+='<button type="button" data-cctab="'+tabs[i]+'" class="'+(ccSelectionKind===tabs[i]?'active':'')+'">'+
                (tabs[i]==='sounds'?'♪ Sound':tabs[i].charAt(0).toUpperCase()+tabs[i].slice(1))+'</button>';
        }
        html+='</div><div id="ccP3Content"></div>';
        ccEditorDock.innerHTML=html;
        ccEditorDock.querySelectorAll('[data-cctab]').forEach(function(b){
            b.onclick=function(){ccSelectionKind=this.dataset.cctab;ccDrawDock();};
        });
        if(ccSelectionKind==='template')ccDrawTemplates();
        if(ccSelectionKind==='background')ccDrawBackground();
        if(ccSelectionKind==='caption')ccDrawCaption();
        if(ccSelectionKind==='broll')ccDrawBroll();
        if(ccSelectionKind==='sounds')ccDrawSounds();
    }
    function ccContent(html){var n=document.getElementById('ccP3Content');if(n)n.innerHTML=html;}
    function ccTemplateKinds(){
        return [
            ['uniform','Same Size','ALL WORDS'],
            ['important','Important','NORMAL / BIG'],
            ['alternating','Alternate','1 ½ 1 ½'],
            ['length','Word Length','SHORT / LONG']
        ];
    }
    function ccDrawTemplates(){
        var state=CapState.get(), seq=state.sequence||{}, portrait=Number(seq.height)>Number(seq.width);
        var ratio=portrait?'9:16 portrait':'16:9 landscape';
        var kinds=ccTemplateKinds();
        var html='<div class="cc-p3-title">Font Size Templates · '+ratio+'</div>'+
            '<div class="cc-p3-note">Size 2 is always half of Size 1. Card layout follows video aspect ratio.</div>'+
            ccInput('Size 1 (px)','ccP3Size','number',ccTemplatePrimary,'min="10" max="400" step="1"')+
            '<div class="cc-p3-note">Size 2: <b id="ccP3Half">'+(ccTemplatePrimary/2)+'</b> px</div>'+
            '<div class="cc-p3-tiles">';
        for(var i=0;i<kinds.length;i++){
            var k=kinds[i], tall=portrait?'height:95px':'height:68px';
            var samples=['CREATE','SMART','VIDEOS'];
            var ratios=[];
            for(var p=0;p<samples.length;p++){
                var large=k[0]==='uniform'||(k[0]==='important'&&p===2)||
                    (k[0]==='alternating'&&p%2===0)||
                    (k[0]==='length'&&samples[p].length<6);
                var size=Math.max(6,Math.min(portrait?15:13,ccTemplatePrimary/7))*(large?1:.5);
                var tx=(state.template||{}).text||{},important=p===2;
                var primary=important?((state.template||{}).importantColor||'#FFD400'):(tx.color||'#FFFFFF');
                var secondary=important?((state.template||{}).importantColor2||primary):(tx.color2||primary);
                var colors=ccGradientStyle(primary,secondary,tx.gradientAngle===undefined?90:tx.gradientAngle);
                var paint=colors.gradient?
                    ';background-image:linear-gradient('+colors.gradientAngle+'deg,'+colors.color+','+colors.color2+');-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent':
                    ';color:'+colors.color;
                ratios.push('<span style="font-size:'+size.toFixed(1)+'px;line-height:1.15'+paint+'">'+samples[p]+'</span>');
            }
            html+='<button class="cc-p3-tile '+(ccTemplateChoice===k[0]?'active':'')+'" data-ccpattern="'+k[0]+'" style="'+tall+'">'+
              '<b>'+ccEsc(k[1])+'</b><span style="display:flex;align-items:baseline;justify-content:center;gap:3px;flex-wrap:wrap">'+ratios.join('')+'</span></button>';
        }
        html+='</div><div class="cc-p3-note">Template click: applies to EVERY caption, recalculates word positions.</div>';
        ccContent(html);
        document.getElementById('ccP3Size').oninput=function(){
            ccTemplatePrimary=Math.max(10,Math.min(400,Number(this.value)||100));
            document.getElementById('ccP3Half').textContent=ccTemplatePrimary/2;
            ccApplyTemplate(ccTemplateChoice);
        };
        document.querySelectorAll('#ccP3Content [data-ccpattern]').forEach(function(b){
            b.onclick=function(){ccApplyTemplate(this.dataset.ccpattern);ccDrawDock();};
        });
    }
    function ccApplyTemplate(choice){
        ccTemplateChoice=choice;
        var items=CapState.get().captions||[],s1=ccS1!==undefined?ccS1:ccTemplatePrimary,s2=s1/2;
        for(var i=0;i<items.length;i++){
            var c=items[i],words=rebuildCaptionWords(c),edits=cloneWordEdits(c);
            var sum=0;
            for(var a=0;a<words.length;a++)sum+=String(words[a].text||'').replace(/[^\w\u0600-\u06ff]/g,'').length;
            var avg=sum/Math.max(1,words.length);
            for(var j=0;j<words.length;j++){
                var importance=wordImportant(c,j),size=s1;
                if(choice==='important')
                    {size=s1;
                        alert(simp2!==undefined?simp2:simp);
                        
                    }
                if(choice==='alternating')
                    {size=j%2===0?s1:s2;}
                if(choice==='length'){
                    var len=String(words[j].text||'').replace(/[^\w\u0600-\u06ff]/g,'').length;
                    size=len<avg?s2:s1;
                }
                if(importance){
                    
                            size=simp2!==undefined?simp2:simp;
                        }
                var ed=edits[String(j)]||{};
                ed.style=ed.style||{};
                ed.style.size=size;
                delete ed.position; // reflow all captions using existing layout engine
                edits[String(j)]=ed;
            }
            CapState.updateCaption(c.id,{wordEdits:edits});
        }
        clearWordLayoutCache();
        resetOverlay();renderTrack();scheduleSave();
    }
    function ccBackgroundConfig(){
        var t=CapState.get().template||{};
        if(!t.background||typeof t.background!=='object')t.background={};
        var bg=t.background;
        if(bg.mode!=='solid'&&bg.mode!=='none')bg.mode=bg.enabled?'solid':'none';
        if(bg.radius==null&&bg.cornerRadius!=null)bg.radius=bg.cornerRadius;
        return bg;
    }
    function ccDrawBackground(){
        var bg=ccBackgroundConfig();
        var html='<div class="cc-p3-title">Caption Background</div>'+
          '<label class="cc-p3-label">Style<select id="ccP3BgMode"><option value="solid">Solid</option><option value="none">None</option></select></label>'+
          ccInput('Color 1','ccP3Bg1','color',bg.color||'#171717')+
          ccInput('Opacity %','ccP3BgOpacity','number',bg.opacity==null?80:bg.opacity,'min="0" max="100"')+
          ccInput('Radius (px)','ccP3BgRadius','number',bg.radius==null?12:bg.radius,'min="0" max="100"')+
          ccInput('Padding (px)','ccP3BgPadding','number',bg.padding==null?8:bg.padding,'min="0" max="80"')+
          '<div class="cc-p3-note">Background preview is local to Page3. Premiere output needs corresponding MOGRT background support.</div>';
        ccContent(html);
        document.getElementById('ccP3BgMode').value=bg.mode||'none';
        ['ccP3BgMode','ccP3Bg1','ccP3BgOpacity','ccP3BgRadius','ccP3BgPadding'].forEach(function(id){
            document.getElementById(id).oninput=function(){
                var b=ccBackgroundConfig();
                b.mode=document.getElementById('ccP3BgMode').value;
                b.color=document.getElementById('ccP3Bg1').value;
                b.opacity=Number(document.getElementById('ccP3BgOpacity').value);
                b.radius=Number(document.getElementById('ccP3BgRadius').value);
                b.cornerRadius=b.radius;
                b.padding=Number(document.getElementById('ccP3BgPadding').value);
                b.enabled=b.mode==='solid';
                renderOverlay();scheduleSave();
            };
        });
    }
    function ccApplyPreviewBackground(el){
        var bg=ccBackgroundConfig();
        if(bg.mode==='none'||!bg.mode){el.style.background='none';el.style.padding='0';el.style.boxShadow='none';el.style.borderRadius='0';return;}
        function rgb(h){
            h=String(h||'#000').replace('#','');
            if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
            var a=clamp(Number(bg.opacity==null?80:bg.opacity),0,100)/100;
            return 'rgba('+parseInt(h.substr(0,2),16)+','+parseInt(h.substr(2,2),16)+','+parseInt(h.substr(4,2),16)+','+a+')';
        }
        el.style.background=rgb(bg.color);
        var z=getPreviewScale();
        // Do not alter word box geometry: it is used for Premiere positioning.
        el.style.padding='0';
        el.style.boxShadow='0 0 0 '+(Math.max(0,Number(bg.padding)||0)*z)+'px '+rgb(bg.color);
        el.style.borderRadius=Math.max(0,Number(bg.radius)||0)*z+'px';
    }
    function ccSelectCaption(id){
        var c=findCaption(id);
        if(!c)return;
        ccSelectionKind='caption';
        ccSelectedCaptionId=c.id;
        if(CapState.setSelectedCaption)CapState.setSelectedCaption(c.id);
        ccDrawDock();renderTrack();
    }
    function ccDrawCaption(){
    var state=CapState.get(),id=ccSelectedCaptionId||state.selectedCaptionId||state.selectedCaption;
    if(id&&typeof id==='object')id=id.id;
    var c=findCaption(id);
    if(!c&&selectedWord)c=findCaption(selectedWord.captionId);
    if(!c){ccContent('<div class="cc-p3-note">Click a caption on the timeline.</div>');return;}
    var s=captionBaseStyle(c);
    var mode=ccCaptionPosMode(c);
    ccContent('<div class="cc-p3-title">Caption · '+ccEsc(c.text||'')+'</div>'+
      ccInput('Font Size (all words in this caption)','ccP3CaptionSize','number',s.size,'min="10" max="400"')+
      ccInput('Color 1','ccP3CaptionColor','color',s.color)+
      ccInput('Color 2','ccP3CaptionColor2','color',wordStyle(c,0).color2||s.color)+
      '<label class="cc-p3-label">Position Mode<select id="ccP3PosMode">'+
        '<option value="default">Default</option>'+
        '<option value="row">Row</option>'+
        '<option value="column">Column</option>'+
        '<option value="square">Square</option>'+
        '<option value="diagonal">Diagonal</option>'+
      '</select></label>'+
      '<button type="button" id="ccP3ResetFamily" style="width:100%;margin-bottom:6px">Reset Family Offset</button>'+
      '<div class="cc-p3-note">Only this caption changes. Word-level overrides remain available in the existing editor.</div>');
    document.getElementById('ccP3PosMode').value=mode;
    function apply(){
        var size=Number(document.getElementById('ccP3CaptionSize').value)||s.size;
        var color=document.getElementById('ccP3CaptionColor').value;
        var color2=document.getElementById('ccP3CaptionColor2').value;
        var edits=cloneWordEdits(c),ws=rebuildCaptionWords(c);
        for(var j=0;j<ws.length;j++){
            var ed=edits[String(j)]||{};
            ed.style=ed.style||{};ed.style.size=size;ed.style.color=color;ed.style.color2=color2;
            ed.style.gradient=color.toLowerCase()!==color2.toLowerCase();
            delete ed.position;edits[String(j)]=ed;
        }
        CapState.updateCaption(c.id,{wordEdits:edits});
        clearWordLayoutCache();renderOverlay();scheduleSave();
    }
    document.getElementById('ccP3CaptionSize').oninput=apply;
    document.getElementById('ccP3CaptionColor').oninput=apply;
    document.getElementById('ccP3CaptionColor2').oninput=apply;
    document.getElementById('ccP3PosMode').onchange=function(){
        CapState.updateCaption(c.id,{layoutMode:ccNormPosMode(this.value)});
        delete ccFamilyOffsets[String(c.id)];
        clearWordLayoutCache();renderOverlay();scheduleSave();
    };
    document.getElementById('ccP3ResetFamily').onclick=function(){
        delete ccFamilyOffsets[String(c.id)];
        clearWordLayoutCache();renderOverlay();scheduleSave();ccDrawCaption();
    };
}
    function ccBrollContentURL(item,isVideo){
        if(typeof item==='string')return item;
        if(!item||typeof item!=='object')return '';
        var v=item.videos||{};
        var sized=v.medium||v.small||v.large||{};
        return (isVideo?(item.videourl||item.videoUrl||item.video_url||item.url||sized.url||item.imgurl):
            (item.imgurl||item.imageUrl||item.largeImageURL||item.url||item.videourl||item.videoUrl))||'';
    }
    function ccDrawBroll(){
        var all=ccBrolls(),b=ccBroll(ccBrollSelected);
        if(!b&&all.length){b=all[0];ccBrollSelected=b.id;}
        if(!all.length){
            ccContent('<div class="cc-p3-note">No active B-Roll. Enable the desired B-Roll clips on Page2 B-Roll timeline.</div>');
            ccSyncBrollPreview();return;
        }
        var html='<div class="cc-p3-title">Active B-Rolls ('+all.length+')</div>'+
            '<div class="cc-p3-note">Select an enabled Page2 B-Roll, then choose its media alternative.</div>';
        for(var a=0;a<all.length;a++){
            var cur=all[a];
            html+='<button type="button" data-ccpickbroll="'+a+'" class="'+
              (b&&String(b.id)===String(cur.id)?'active':'')+'" style="width:100%;text-align:left;margin:3px 0">'+
              'B-Roll '+(a+1)+' · '+fmt(cur.start)+' – '+fmt(cur.end)+' · '+
              ccEsc(String(cur.label||cur.tag||cur.id||'').slice(0,34))+'</button>';
        }
        var contents=b.contents||[];
        html+='<div class="cc-p3-title" style="margin-top:10px">Alternatives · '+
           ccEsc(b.label||b.tag||b.id)+'</div><div class="cc-p3-medias">';
        for(var i=0;i<contents.length;i++){
            var item=contents[i],videoKind=ccBrollIsVideo(item,b.type),
                url=ccBrollContentURL(item,videoKind),
                isVideo=videoKind||/\.(mp4|webm)(\?|$)/i.test(url);
            var thumbnail=isVideo?(item&&item.thumbnail||item&&item.previewURL||item&&item.previewUrl||''):'';
            html+='<button type="button" class="cc-p3-media '+
                (Number(b.selectedContentIndex)===i?'active':'')+'" data-ccasset="'+i+'" title="'+ccEsc(url)+'">'+
                (isVideo?(thumbnail?'<img src="'+ccEsc(thumbnail)+'" alt="B-Roll preview">':
                    '<video muted preload="metadata" src="'+ccEsc(url)+'"></video>'):
                    '<img src="'+ccEsc(url)+'" alt="B-Roll '+(i+1)+'">')+
                '<div>Asset '+(i+1)+'</div></button>';
        }
        html+='</div>';
        if(!contents.length)html+='<div class="cc-p3-note">No media alternatives in this API result.</div>';
        ccContent(html);
        document.querySelectorAll('#ccP3Content [data-ccpickbroll]').forEach(function(el){
            el.onclick=function(){
                var chosen=ccBrolls()[Number(el.dataset.ccpickbroll)];
                if(!chosen)return;
                ccBrollSelected=chosen.id;
                ccDrawBroll();ccRenderBrollLane();
                setTime(Math.min(chosen.end-.001,chosen.start+.01));
            };
        });
        document.querySelectorAll('#ccP3Content [data-ccasset]').forEach(function(el){
            el.onclick=function(){
                ccSetBrollChoice(b,Number(el.dataset.ccasset));
                ccDrawBroll();
                if(currentTime<b.start||currentTime>=b.end)
                    setTime(Math.min(b.end-.001,b.start+.01));
                ccSyncBrollPreview();scheduleSave();
            };
            el.onmouseenter=function(){var v=el.querySelector('video');if(v){var p=v.play();if(p&&p.catch)p.catch(function(){});}};
            el.onmouseleave=function(){var v=el.querySelector('video');if(v)v.pause();};
        });
        ccSyncBrollPreview();
    }
    function ccShowBrollPreview(b){
        var stage=document.getElementById('videoStage');if(!stage)return;
        var old=document.getElementById('ccP3BrollPreview');if(old&&old.parentNode)old.parentNode.removeChild(old);
        if(!b)return;
        var contents=b.contents||[],item=contents[b.selectedContentIndex||0];if(!item)return;
        var videoKind=ccBrollIsVideo(item,b.type);
        var url=ccBrollContentURL(item,videoKind);if(!url)return;
        var isVideo=videoKind||/\.(mp4|webm)(\?|$)/i.test(url);
        var f=videoFrameBox(),el=document.createElement(isVideo?'video':'img');
        el.id='ccP3BrollPreview';el.src=url;
        el.dataset.brollId=b.id;
        el.dataset.assetIndex=String(b.selectedContentIndex||0);
        el.style.cssText='position:absolute;z-index:1;pointer-events:none;object-fit:cover;';
        el.style.left=f.left+'px';el.style.top=f.top+'px';
        el.style.width=f.width+'px';el.style.height=f.height+'px';
        el.style.transform='scale('+(Math.max(1,Number(b.scale)||100)/100)+')';
        el.style.transformOrigin='center center';
        if(isVideo){el.muted=true;el.loop=true;el.autoplay=true;el.playsInline=true;}
        if(overlay&&overlay.parentNode===stage)stage.insertBefore(el,overlay);
        else stage.appendChild(el);
    }
    function ccSyncBrollPreview(){
        var all=ccBrolls(),b=ccBroll(ccBrollSelected);
        // Playback follows the active clip at the playhead, not just the last clicked one.
        if(!b||currentTime<Number(b.start)||currentTime>=Number(b.end)){
            b=null;
            for(var i=0;i<all.length;i++){
                if(currentTime>=Number(all[i].start)&&currentTime<Number(all[i].end)){
                    b=all[i];break;
                }
            }
        }
        var el=document.getElementById('ccP3BrollPreview');
        if(!b){if(el)el.style.display='none';return;}
        if(!el||el.dataset.brollId!==String(b.id)||
            el.dataset.assetIndex!==String(b.selectedContentIndex||0)){
            ccShowBrollPreview(b);
            el=document.getElementById('ccP3BrollPreview');
        }
        if(!el)return;
        el.style.display='block';
        var f=videoFrameBox();el.style.left=f.left+'px';el.style.top=f.top+'px';el.style.width=f.width+'px';el.style.height=f.height+'px';
        el.style.transform='scale('+(Math.max(1,Number(b.scale)||100)/100)+')';
    }
    function ccSetupBrollLane(){
        if(document.getElementById('ccP3BrollLane')||!track)return;
        var label=document.createElement('div');label.id='ccP3BrollLabel';label.textContent='B-Roll';
        var lane=document.createElement('div');lane.id='ccP3BrollLane';
        lane.style.width='var(--timeline-width)';
        track.parentNode.appendChild(label);
        track.parentNode.appendChild(lane);
    }
    function ccRenderBrollLane(){
        ccSetupBrollLane();var lane=document.getElementById('ccP3BrollLane');if(!lane)return;
        lane.innerHTML='';var brolls=ccBrolls();
        for(var i=0;i<brolls.length;i++){
            var b=brolls[i],block=document.createElement('div');
            block.className='cc-p3-bclip'+(String(ccBrollSelected)===String(b.id)?' active':'');
            block.dataset.brollId=b.id;
            block.style.left=(Number(b.start)*PX_PER_SEC)+'px';
            block.style.width=Math.max(18,(Number(b.end)-Number(b.start))*PX_PER_SEC)+'px';
            block.textContent='B-Roll '+(i+1);
            var handle=document.createElement('span');handle.className='cc-p3-bhandle';
            handle.onmousedown=function(ev){ccStartBrollDrag(ev,this.parentNode.dataset.brollId,true);};
            block.onmousedown=function(ev){if(ev.target!==handle)ccStartBrollDrag(ev,this.dataset.brollId,false);};
            block.onclick=function(ev){
                ev.stopPropagation();
                ccBrollSelected=this.dataset.brollId;
                ccSelectionKind='broll';ccDrawDock();ccRenderBrollLane();
                var selected=ccBroll(ccBrollSelected);
                if(selected)setTime(Math.max(0,Math.min(Number(selected.end)-.001,Number(selected.start)+.01)));
            };
            block.appendChild(handle);lane.appendChild(block);
        }
    }
    function ccStartBrollDrag(e,id,resizing){
        var b=ccBroll(id);if(!b)return;
        e.stopPropagation();e.preventDefault();ccBrollSelected=id;
        ccSelectionKind='broll';ccDrawDock();
        if(currentTime<b.start||currentTime>=b.end)
            setTime(Math.min(b.end-.001,b.start+.01));
        drag={type:resizing?'cc-broll-resize':'cc-broll-move',id:id,startX:e.clientX,
            origStart:Number(b.start),origEnd:Number(b.end)};
        document.onmousemove=moveDrag;document.onmouseup=endDrag;
    }
    function ccMoveBrollDrag(e){
        var b=ccBroll(drag.id);if(!b)return;
        var delta=(e.clientX-drag.startX)/PX_PER_SEC;
        if(drag.type==='cc-broll-resize')b.end=clamp(drag.origEnd+delta,Number(b.start)+.05,duration);
        else{
            var len=drag.origEnd-drag.origStart;
            b.start=clamp(drag.origStart+delta,0,Math.max(0,duration-len));b.end=b.start+len;
        }
        // b is a reference inside raw apiBrolls; project and final JSON keep this edit.
        ccRenderBrollLane();ccSyncBrollPreview();scheduleSave();
    }
    function ccSoundFiles(){
        var out=[];
        try{
            if(typeof require==='function'){
                var fs=require('fs'),path=require('path');
                var dir='C:\\Program Files (x86)\\Common Files\\Adobe\\CEP\\extensions\\CapCrush-CEP\\sounds';
                fs.readdirSync(dir).forEach(function(name){
                    if(/\.(mp3|wav|ogg|m4a)$/i.test(name))out.push({name:name,path:path.join(dir,name)});
                });
            }
        }catch(err){console.warn('[CapCrush] Sounds directory:',err.message);}
        return out;
    }
    function ccSoundURL(file){return 'file:///'+String(file).replace(/\\/g,'/').replace(/ /g,'%20');}
    function ccDrawSounds(){
        var a=ccSoundFiles();
        var html='<div class="cc-p3-title">Sound Effects</div><div class="cc-p3-note">Click: listen · Double click: select for project</div>';
        for(var i=0;i<a.length;i++){
            html+='<button class="cc-p3-sound '+(ccSoundFile===a[i].path?'active':'')+'" data-ccsound="'+i+'"><span>'+ccEsc(a[i].name)+'</span><span>▶</span></button>';
        }
        if(!a.length)html+='<div class="cc-p3-note">No audio files found. CEP Node.js integration and the sounds folder must be accessible.</div>';
        ccContent(html);
        document.querySelectorAll('#ccP3Content [data-ccsound]').forEach(function(el){
            var sound=a[Number(el.dataset.ccsound)];
            el.onclick=function(){
                if(ccSoundPreview){ccSoundPreview.pause();ccSoundPreview=null;}
                ccSoundPreview=new Audio(ccSoundURL(sound.path));
                var p=ccSoundPreview.play();if(p&&p.catch)p.catch(function(e){console.warn('[CapCrush] Cannot play sound:',e);});
            };
            el.ondblclick=function(){
                ccSoundFile=sound.path;
                CapState.get().selectedSound={path:sound.path,title:sound.name};
                scheduleSave();ccDrawSounds();
            };
        });
    }

    // ====================================================
    // TIMELINE
    // ====================================================

    function renderTrack(){
        track.innerHTML="";
        ccRenderBrollLane();
        var items=CapState.get().captions||[];

        for(var i=0;i<items.length;i++){
            var c=items[i];
            var block=document.createElement("div");

            var selected=
                selectedWord&&
                String(selectedWord.captionId)===String(c.id);

            block.className=
                "caption-block"+
                (c.important?" important":"")+
                (selected?" selected":"");

            block.dataset.id=c.id;
            block.style.left=(c.start*PX_PER_SEC)+"px";
            block.style.width=
                Math.max(18,(c.end-c.start)*PX_PER_SEC)+"px";

            block.textContent=c.text||"(empty caption)";
            block.title=
                fmt(c.start)+" → "+fmt(c.end)+
                " | click = first word";

            var handle=document.createElement("div");
            handle.className="caption-resize";
            handle.onmousedown=startBlockDrag;

            block.appendChild(handle);
            block.onmousedown=startBlockDrag;

            block.onclick=function(e){
                e.stopPropagation();
                ccSelectCaption(this.dataset.id);
            };

            track.appendChild(block);
        }
    }

    function renderRuler(){
        ruler.innerHTML="";

        var step=duration>180
            ?10
            :duration>60
                ?5
                :1;

        for(var s=0;s<=duration;s+=step){
            var mark=document.createElement("div");

            mark.className=
                "ruler-mark"+
                (s%(step*5)===0?" major":"");

            mark.style.left=(s*PX_PER_SEC)+"px";
            mark.textContent=fmt(s).slice(0,5);

            ruler.appendChild(mark);
        }
    }

    function setMode(mode){
        displayMode=mode;

        CapState.setMode(
            mode==="line-highlight"?"line":mode
        );

        CapState.get().displayMode=mode;

        document.getElementById("lineModeBtn").classList.toggle(
            "active",mode==="line"
        );

        document.getElementById("wordModeBtn").classList.toggle(
            "active",mode==="word"
        );

        var high=document.getElementById("lineHighlightModeBtn");

        if(high){
            high.classList.toggle(
                "active",
                mode==="line-highlight"
            );
        }

        if(overlay){
            resetOverlay();
            scheduleSave();
        }
    }

   function ccProjectSnapshot(){
    var snapshot=CapState.snapshot();
    snapshot.apiBrolls=ccRawBrolls(); // All original API suggestions and alternatives.
    snapshot.brolls=ccBrolls().map(ccSerializeBroll); // Exactly the enabled Page2 API clips, each with its own selected asset.
    snapshot.familyOffsets=JSON.parse(JSON.stringify(ccFamilyOffsets));
    return snapshot;
}
    function scheduleSave(){
        clearTimeout(saveTimer);

        saveTimer=setTimeout(function(){
            CapStorage.writeJSON(
                "capcrush-project.json",
                ccProjectSnapshot()
            );
        },250);
    }

    // ====================================================
    // MEDIA PREVIEW
    // ====================================================

    function loadDirectMedia(info){
        media=info||{};
        mediaReady=false;
        externalAudio=false;
        videoReady=false;
        audioReady=false;

        var placeholder=document.getElementById("videoPlaceholder");
        var hint=document.getElementById("previewHint");
        var message=document.getElementById("editorMessage");

        try{
            video.pause();
            audio.pause();
        }catch(ignore){}

        video.removeAttribute("src");
        audio.removeAttribute("src");

        video.style.display="none";
        placeholder.style.display="flex";

        if(!media.videoPath&&!media.audioPath){
            hint.textContent="No V1/A1 media found in Premiere.";
            message.textContent=
                "Select an active Premiere sequence containing media.";
            return;
        }

        hint.textContent="Preparing compatible video preview...";
        message.textContent=
            "Converting Premiere media for CEP. "+
            "First video preview can take some time; "+
            "the original file is unchanged.";

        AdobeBridge.preparePreview(
            media,
            {
                audio:true,
                video:!!media.videoPath
            },
            function(result){
                if(!result.ok){
                    hint.textContent="Preview could not be prepared.";
                    message.textContent=
                        result.error||"Local preview service failed";
                    return;
                }

                externalAudio=!!result.audioUrl;

                if(result.audioError){
                    message.textContent=
                        "Audio track unavailable: "+result.audioError;
                }

                if(result.audioUrl){
                    audio.onloadedmetadata=function(){
                        audioReady=true;
                        mediaReady=true;

                        setMediaTime(currentTime);

                        if(!result.videoUrl){
                            hint.textContent=
                                "Audio-only preview (no V1 video).";
                            message.textContent=
                                "Audio ready. Caption editor works without V1 video.";
                        }else if(!videoReady){
                            message.textContent=
                                "Audio ready. Waiting for video preview...";
                        }
                    };

                    audio.onerror=function(){
                        audioReady=false;
                        message.textContent=
                            "CEP failed to play generated WAV audio "+
                            "(check preview server / local URL).";
                    };

                    audio.src=result.audioUrl;
                    audio.preload="auto";
                    audio.load();
                }

                if(result.videoUrl){
                    video.onloadedmetadata=function(){
                        videoReady=true;
                        mediaReady=true;

                        placeholder.style.display="none";
                        video.style.display="block";
                        message.textContent=
                            "Compatible video"+
                            (audioReady?" + audio":" (loading audio)")+
                            " ready.";

                        setMediaTime(currentTime);
                        updateSafeGuide();
                        clearWordLayoutCache();
                        renderOverlay();
                    };

                    video.onerror=function(){
                        videoReady=false;
                        video.style.display="none";
                        placeholder.style.display="flex";

                        hint.textContent=
                            "Video preview failed; audio can still play.";

                        message.textContent=
                            "Generated WebM could not be decoded by CEP; "+
                            "check Premiere CEP version and FFmpeg output.";

                        document.getElementById("playBtn").textContent="▶";
                    };

                    video.muted=true;
                    video.src=result.videoUrl;
                    video.preload="auto";
                    video.load();
                }else if(!media.videoPath){
                    hint.textContent="Audio-only sequence preview.";
                }
            }
        );
    }

    // Sequence width/height arrive asynchronously (after enter() already rendered
    // with defaults), so everything that depends on them must be refreshed here.
    // Sequence size aate hi UI aur red box update karne ka function
    function onSequenceSizeChanged(){
        clearWordLayoutCache();   // Purane 1920x1080 wale sizes delete karega
        updateSafeGuide();        // Red bounding box ko sahi ratio par set karega
        if(typeof ccDrawDock === 'function') ccDrawDock();
        renderOverlay();          // Words ko naye canvas ke hisab se render karega
    }

    function readPremiere(){
        var status=document.getElementById("sequenceStatus");
        status.textContent="Reading active Premiere sequence...";

        AdobeBridge.getSequenceInfo(function(info){
            if(!info.ok){
                status.textContent=info.error||"Could not read active sequence.";
                loadDirectMedia({});
                return;
            }

            duration=Math.max(1,parseFloat(info.duration)||30);
            setTimelineWidth();
            renderRuler();
            renderTrack();

            document.getElementById("durationLabel").textContent=fmt(duration);
            status.textContent=(info.name||"Sequence")+" • "+fmt(duration)+" • reading V1/A1...";

            AdobeBridge.getActiveMedia(function(m){
                if(!m.ok){
                    status.textContent=(info.name||"Sequence")+" • "+fmt(duration)+" • "+(m.error||"V1/A1 unavailable");
                    loadDirectMedia({});
                    return;
                }

                var combined={};
                for(var key in info) combined[key]=info[key];
                for(var key in m) combined[key]=m[key];

                combined.width = info.width;
                combined.height = info.height;

                CapState.setSequence(combined);
                
                // JAB DATA AA JAYE, TAB SAB KUCH SAHI SIZE PAR DRAW KAREIN!
                onSequenceSizeChanged();
                setTime(0); // <---- Yahan Time zero par set karein taake playhead start par aa jaye!

                status.textContent=(info.name||"Sequence")+" • "+fmt(duration)+" • V1/A1 connected";
                loadDirectMedia(m);
            });
        });
    }
    // ====================================================
    // MOGRT EXPORT
    // ====================================================

    function buildRenderItems(snapshot){
    var out=[];
    var items=snapshot.captions||[];
    var mode=snapshot.displayMode||snapshot.mode||"line";

    var template=snapshot.template||{};

    var accent=
        template.importantColor||
        template.highlightColor||
        (template.text&&template.text.highlightColor)||
        "#FFD400";

    var normal=
        (template.text&&template.text.color)||
        "#FFFFFF";

    for(var i=0;i<items.length;i++){
        var c=items[i];

        if(
            (!c.words||!c.words.length)&&
            CapState.rebuildWords
        ){
            CapState.rebuildWords(c);
        }

        var words=c.words||[];
        var resolvedMode=ccCaptionPosMode(c);
        var basePositions=measureWordPositions(c,words,resolvedMode);

        for(var j=0;j<words.length;j++){
            var w=words[j];
            var style=wordStyle(c,j);

            var layout=basePositions[j]||{
                x:.5,
                y:.82,
                size:style.size
            };

            var pos=effectiveWordPosition(
                c,j,basePositions
            );

            pos=ccClampWordLayoutPosition(pos,w,style,layout);

            style.size=layout.size;

            // Extra metadata only: do not change the UI, stored X/Y,
            // font size, wrapping, or animation. The host uses this to
            // align visible ink centers *relative* to a shared row Y.
            var inkMetrics=measureWordInkCenter(w.text,style,layout.size);
            // Reference ink (full ascender+descender) so the host can cancel per-word
            // ink-box anchor shifts (g/y/p words riding up, t/l words dropping).
            var inkRef=measureWordInkCenter("Hg",style,layout.size);

            var common={
                id:w.id||c.id+"_w"+j,
                parentId:c.id,
                wordIndex:j,
                text:w.text,
                important:wordImportant(c,j),
                position:{
                    x:pos.x,
                    y:pos.y
                },
                style:copyStyle(style),
                gradient:!!style.gradient&&!ccOnlyEmoji(w.text),
                gradientAngle:style.gradientAngle,
                isEmoji:ccOnlyEmoji(w.text),
                containsEmoji:ccSplitEmojiRuns(w.text).some(function(run){return run.emoji;}),
                skipTextColor:ccOnlyEmoji(w.text),
                inkMetrics:inkMetrics,
                inkRef:inkRef,
                timingMode:mode,
                layoutMode:resolvedMode
            };

            if(common.isEmoji){
                // Host can honor skipTextColor to preserve the native emoji glyph.
                common.style.gradient=false;
                common.style.color='#FFFFFF';
                common.style.color2='#FFFFFF';
            }

            if(mode==="line-highlight"){
                var base=JSON.parse(
                    JSON.stringify(common)
                );

                base.id=common.id+"_base";
                base.layer="base";
                base.start=c.start;
                base.end=c.end;
                base.important=false;
                base.style.color=normal;
                base.style.color2=(template.text||{}).color2||normal;
                base.style.gradient=base.style.color.toLowerCase()!==String(base.style.color2).toLowerCase();
                base.gradient=common.isEmoji?false:base.style.gradient;
                if(common.isEmoji){base.style.gradient=false;base.style.color='#FFFFFF';base.style.color2='#FFFFFF';}

                out.push(base);

                var active=JSON.parse(
                    JSON.stringify(common)
                );

                active.id=common.id+"_highlight";
                active.layer="highlight";
                active.start=Math.max(
                    c.start,
                    Number(w.start)
                );

                active.end=Math.min(
                    c.end,
                    Number(w.end)
                );

                if(active.end<=active.start){
                    active.end=active.start+.05;
                }

                active.important=true;
                active.style.color=accent;
                active.style.color2=template.importantColor2||accent;
                active.style.gradient=active.style.color.toLowerCase()!==String(active.style.color2).toLowerCase();
                active.gradient=common.isEmoji?false:active.style.gradient;
                if(common.isEmoji){active.style.gradient=false;active.style.color='#FFFFFF';active.style.color2='#FFFFFF';}

                out.push(active);
            }else{
                common.start=
                    mode==="line"
                        ?c.start
                        :w.start;

                common.end=
                    mode==="line"
                        ?c.end
                        :w.end;

                out.push(common);
            }
        }
    }

    return out;
}

function finalPayload(){
    var snapshot=ccProjectSnapshot();
    snapshot.template=snapshot.template||{};
    snapshot.template.text=snapshot.template.text||{};
    var tx=snapshot.template.text;
    tx.color2=tx.color2||tx.color||'#FFFFFF';
    snapshot.template.importantColor2=snapshot.template.importantColor2||snapshot.template.importantColor||'#FFD400';
    tx.gradientAngle=clamp(Number(tx.gradientAngle===undefined?90:tx.gradientAngle),0,360);
    snapshot.template.gradient=(String(tx.color||'#FFFFFF').toLowerCase()!==String(tx.color2).toLowerCase()||
        String(snapshot.template.importantColor||'#FFD400').toLowerCase()!==String(snapshot.template.importantColor2).toLowerCase());
    var bg=snapshot.template.background||{};
    bg.mode=bg.mode==='solid'||(!bg.mode&&bg.enabled)?'solid':'none';
    bg.enabled=bg.mode==='solid';
    bg.cornerRadius=bg.radius===undefined?(bg.cornerRadius||0):bg.radius;
    snapshot.template.background=bg;

    snapshot.mode=currentDisplayMode();
    snapshot.displayMode=currentDisplayMode();
    snapshot.renderItems=buildRenderItems(snapshot);
    snapshot.renderItemType="word";

    return snapshot;
}
    // ====================================================
    // CEP ASSET PREPARATION (JavaScript only, no Python helper)
    // Only called by Apply to Timeline; the editor UI / position math is untouched.
    // ====================================================
    function ccAssetNode(){
        try{
            var req=global.cep_node&&global.cep_node.require;
            if(typeof req!=='function'&&typeof require==='function')req=require;
            if(typeof req==='function')return {fs:req('fs'),path:req('path'),http:req('http'),https:req('https'),crypto:req('crypto'),url:req('url')};
        }catch(e){}
        return null;
    }
    function ccAssetCacheDirectory(){
        if(!global.CapStorage||!CapStorage.isCEP()||typeof CapStorage.userDataDir!=='function')
            throw new Error('CEP user data directory unavailable');
        var parent=String(CapStorage.userDataDir()).replace(/[\\/]+$/,'');
        var dir=parent+'/asset_cache';
        var node=ccAssetNode();
        if(node){
            node.fs.mkdirSync(dir,{recursive:true});
        }else if(global.cep&&global.cep.fs){
            var mk=window.cep.fs.makedir(dir);
            if(mk&&mk.err!==0&&(window.cep.fs.stat(dir)||{}).err!==0)
                throw new Error('Could not create cache directory: '+dir+' ('+mk.err+')');
        }else throw new Error('CEP filesystem unavailable');
        return dir;
    }
    function ccAssetFileExists(file){
        if(!file)return false;
        var node=ccAssetNode();
        try{if(node)return node.fs.existsSync(file)&&node.fs.statSync(file).size>0;
            if(global.cep&&global.cep.fs){var r=window.cep.fs.stat(file);return !!(r&&r.err===0&&r.data&&r.data.isFile!==false&&r.data.size!==0);}
        }catch(e){}
        return false;
    }
    function ccAssetHash(str){
        var node=ccAssetNode();
        if(node)return node.crypto.createHash('sha256').update(String(str),'utf8').digest('hex').slice(0,24);
        // Stable key, no collisions with normal filenames; cache content is URL-specific.
        var a=2166136261,b=1315423911,input=String(str);
        for(var i=0;i<input.length;i++){
            a=(((a^input.charCodeAt(i))*16777619)>>>0);
            b=((b<<5)+b+(b>>>2))^input.charCodeAt(i);b>>>=0;
        }
        return ('00000000'+a.toString(16)).slice(-8)+('00000000'+b.toString(16)).slice(-8);
    }
    function ccAssetBinaryWrite(file,base64){
        var node=ccAssetNode();
        if(node){
            var BufferClass=global.cep_node&&global.cep_node.Buffer || (typeof Buffer!=='undefined'?Buffer:null);
            if(!BufferClass)throw new Error('Node.js Buffer unavailable');
            node.fs.writeFileSync(file,BufferClass.from(base64,'base64'));
        }else{
            if(!global.cep||!window.cep.fs||!window.cep.encoding)
                throw new Error('CEP binary file API is unavailable');
            var result=window.cep.fs.writeFile(file,base64,window.cep.encoding.Base64);
            if(!result||result.err!==0)throw new Error('CEP binary write failed: '+file);
        }
        if(!ccAssetFileExists(file))throw new Error('Asset file was not saved: '+file);
        return file;
    }
    function ccAssetArrayBufferToBase64(buffer){
        var bytes=new Uint8Array(buffer),text='';
        for(var pos=0;pos<bytes.length;pos+=8192)
            text+=String.fromCharCode.apply(null,bytes.subarray(pos,Math.min(bytes.length,pos+8192)));
        return btoa(text);
    }
    function ccAssetDownloadNode(url,dest,redirects){
        return new Promise(function(resolve,reject){
            var node=ccAssetNode();if(!node)return reject(new Error('CEP Node.js not enabled'));
            if(redirects>5)return reject(new Error('Too many URL redirects'));
            var http=/^https:/i.test(url)?node.https:node.http;
            var finished=false,req=null;
            function fail(err){if(finished)return;finished=true;try{node.fs.unlinkSync(dest+'.part');}catch(e){}reject(err);}
            try{
                req=http.get(url,{headers:{'User-Agent':'CapCrush/1.0','Accept':'image/*,video/*;q=0.9,*/*;q=0.8'}},function(res){
                    var status=res.statusCode||0;
                    if(status>=300&&status<400&&res.headers.location){
                        var next=res.headers.location;
                        try{next=node.url.resolve(url,next);}catch(e){
                            // Resolve relative HTTP redirects without relying on a modern Node URL global.
                            if(next.charAt(0)==='/')next=url.match(/^https?:\/\/[^/]+/i)[0]+next;
                        }
                        res.resume();
                        if(!ccAssetPublicURL(next))return fail(new Error('Redirected to an invalid/private URL'));
                        finished=true;
                        ccAssetDownloadNode(next,dest,redirects+1).then(resolve,reject);return;
                    }
                    if(status!==200){res.resume();return fail(new Error('HTTP '+status));}
                    var contentType=String(res.headers['content-type']||'').toLowerCase();
                    if(contentType&&/^(text\/html|text\/plain|application\/json)/.test(contentType)){
                        res.resume();return fail(new Error('Media URL returned '+contentType+' instead of a photo/video'));
                    }
                    var length=0,stream=node.fs.createWriteStream(dest+'.part');
                    res.on('data',function(chunk){
                        length+=chunk.length;
                        if(length>500*1024*1024){res.destroy();stream.destroy();fail(new Error('Media exceeds 500MB'));}
                    });
                    res.on('error',fail);stream.on('error',fail);
                    stream.on('finish',function(){
                        if(finished)return;
                        if(length<100)return fail(new Error('Empty media response'));
                        try{node.fs.renameSync(dest+'.part',dest);finished=true;resolve(dest);}catch(e){fail(e);}
                    });
                    res.pipe(stream);
                });
                req.setTimeout(35000,function(){req.destroy(new Error('Media download timed out'));});
                req.on('error',fail);
            }catch(e){fail(e);}
        });
    }
    function ccAssetPublicURL(value){
        var url=String(value||'');
        if(!/^https?:\/\/\S+$/i.test(url))return false;
        var authority=/^https?:\/\/([^/?#]+)/i.exec(url);
        if(!authority||authority[1].indexOf('@')!==-1)return false;
        var host=authority[1].replace(/:\d+$/,'').toLowerCase();
        if(!host||host==='localhost'||/\.localhost$|\.local$/.test(host))return false;
        if(/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host))return false;
        if(host.charAt(0)==='[')return false; // No link-local/loopback IPv6 literals.
        return true;
    }
    function ccAssetDownloadXHR(url,dest){
        // Node-disabled CEP fallback; remote servers must permit CORS in this case.
        return new Promise(function(resolve,reject){
            try{
                var req=new XMLHttpRequest();req.open('GET',url,true);req.responseType='arraybuffer';req.timeout=35000;
                req.onload=function(){
                    if(req.status!==200||!req.response)return reject(new Error('XHR HTTP '+req.status));
                    if(req.response.byteLength>500*1024*1024)return reject(new Error('Media exceeds 500MB'));
                    try{resolve(ccAssetBinaryWrite(dest,ccAssetArrayBufferToBase64(req.response)));}
                    catch(e){reject(e);}
                };
                req.onerror=function(){reject(new Error('Cross-origin download blocked. Enable CEP Node.js (--enable-nodejs) for B-Roll URLs.'));};
                req.ontimeout=function(){reject(new Error('Media download timed out'));};req.send();
            }catch(e){reject(e);}
        });
    }
    function ccAssetImageFromFile(file){
        return new Promise(function(resolve,reject){
            function load(dataURI){
                var img=new Image();img.onload=function(){resolve(img);};img.onerror=function(){reject(new Error('Could not decode image: '+file));};
                img.src=dataURI;
            }
            try{
                var node=ccAssetNode();
                if(node){
                    var BufferClass=global.cep_node&&global.cep_node.Buffer||(typeof Buffer!=='undefined'?Buffer:null);
                    var buf=node.fs.readFileSync(file);
                    var ext=/\.(png|webp|gif)$/i.test(file)?'png':'jpeg';
                    if(/\.webp$/i.test(file))ext='webp';if(/\.gif$/i.test(file))ext='gif';
                    load('data:image/'+ext+';base64,'+buf.toString('base64'));
                }else if(window.cep&&window.cep.fs){
                    var read=window.cep.fs.readFile(file,window.cep.encoding.Base64);
                    if(read.err!==0)throw new Error('Could not read local image');
                    var ext2=/\.(png|webp|gif)$/i.test(file)?file.split('.').pop().toLowerCase():'jpeg';
                    load('data:image/'+ext2+';base64,'+read.data);
                }else throw new Error('Image decode requires CEP filesystem');
            }catch(e){reject(e);}
        });
    }
    function ccAssetFitImage(file,cacheDir,seqW,seqH,key){
        var path=cacheDir+'/frame_'+ccAssetHash(key+'|'+seqW+'x'+seqH)+'.png';
        if(ccAssetFileExists(path))return Promise.resolve(path);
        return ccAssetImageFromFile(file).then(function(img){
            var canvas=document.createElement('canvas');canvas.width=seqW;canvas.height=seqH;
            var ctx=canvas.getContext('2d');
            if(!ctx)throw new Error('Canvas 2D unavailable for B-Roll photo');
            var scale=Math.max(seqW/img.width,seqH/img.height);
            ctx.drawImage(img,(seqW-img.width*scale)/2,(seqH-img.height*scale)/2,img.width*scale,img.height*scale);
            return ccAssetBinaryWrite(path,canvas.toDataURL('image/png').split(',')[1]);
        });
    }
    function ccAssetPrepareEmoji(item,cacheDir,canvasSize){
        var text=String(item.text||''),size=Math.max(1,Number(item.style&&item.style.size)||100);
        var width=canvasSize.width,height=canvasSize.height;
        var pos=item.position||{x:.5,y:.82};
        var key=JSON.stringify([text,size,width,height,pos.x,pos.y]);
        var file=cacheDir+'/emoji_'+ccAssetHash(key)+'.png';
        if(ccAssetFileExists(file))return file;
        var canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        var ctx=canvas.getContext('2d');
        if(!ctx)throw new Error('Canvas 2D unavailable for emoji PNG');
        ctx.clearRect(0,0,width,height);
        ctx.font=size+'px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji","Segoe UI Symbol",sans-serif';
        ctx.textAlign='center';ctx.textBaseline='middle';
        // Do not apply page1 text gradient, fill, shadow, or stroke to emoji.
        ctx.fillText(text,Number(pos.x)*width,Number(pos.y)*height);
        var pixels=ctx.getImageData(0,0,width,height).data,drawn=false;
        for(var i=3;i<pixels.length;i+=4){if(pixels[i]>0){drawn=true;break;}}
        if(!drawn)throw new Error('Emoji glyph was not drawn in the CEP canvas');
        item.assetCanvasWidth=width;item.assetCanvasHeight=height;
        return ccAssetBinaryWrite(file,canvas.toDataURL('image/png').split(',')[1]);
    }
    function ccPrepareRenderAssets(data,onProgress){
        if(!CapStorage.isCEP())return Promise.resolve(data);
        var folder=ccAssetCacheDirectory(),node=ccAssetNode();
        var seq=CapState.get().sequence||{},canvasSize=getMogrtCanvas();
        var sw=Math.round(Number(seq.width)||canvasSize.width),sh=Math.round(Number(seq.height)||canvasSize.height);
        sw=clamp(sw,32,7680);sh=clamp(sh,32,7680);
        var all=data.brolls||[],items=data.renderItems||[],jobs=[],total=0,done=0;
        function announce(){done++;if(typeof onProgress==='function')onProgress(done,total);}
        for(var i=0;i<all.length;i++)(function(b){
            if(!b||b.enabled!==true)return;
            var url=String(b.selectedUrl||''),ext=/\.([a-z0-9]+)(?:[?#]|$)/i.exec(url);
            var local=String(b.localPath||'');
            if(local&&ccAssetFileExists(local)&&(!b.assetSourceUrl||b.assetSourceUrl===url))return;
            if(!ccAssetPublicURL(url)){
                jobs.push(Promise.reject(new Error('B-Roll '+b.id+': invalid HTTP(S) URL or local path')));return;
            }
            var extName=ext?ext[1].toLowerCase():'';
            if(!/^(jpg|jpeg|png|webp|gif|mp4|mov|webm)$/.test(extName)){
                var typ=String(b.selectedType||b.type||'').toLowerCase();
                extName=/video|vid/.test(typ)?'mp4':'jpg';
            }
            var base=folder+'/broll_'+ccAssetHash(url),target=base+'.'+extName;
            total++;
            jobs.push((ccAssetFileExists(target)?Promise.resolve(target):
                (node?ccAssetDownloadNode(url,target,0):ccAssetDownloadXHR(url,target)))
                .then(function(file){
                    if(/\.(jpg|jpeg|png|webp|gif)$/i.test(file))
                        return ccAssetFitImage(file,folder,sw,sh,url);
                    return file;
                }).then(function(path){b.localPath=path;b.assetSourceUrl=url;announce();})
                .catch(function(e){throw new Error('B-Roll '+String(b.id)+': '+e.message);}));
        })(all[i]);
        for(var j=0;j<items.length;j++)(function(item,index){
            if(!item||!(item.isEmoji||item.skipTextColor||ccOnlyEmoji(item.text)))return;
            total++;
            jobs.push(Promise.resolve().then(function(){
                item.localPath=ccAssetPrepareEmoji(item,folder,canvasSize);
                item.assetCanvasWidth=canvasSize.width;item.assetCanvasHeight=canvasSize.height;
                announce();
            }).catch(function(e){throw new Error('Emoji '+index+': '+e.message);}));
        })(items[j],j);
        // Wait for ALL assets even on older CEP engines without Promise.allSettled.
        var settled=jobs.map(function(job){
            return Promise.resolve(job).then(function(){return null;},
                function(error){return String(error&&error.message||error);});
        });
        return Promise.all(settled).then(function(results){
            var errors=results.filter(function(value){return value!==null;});
            if(errors.length)throw new Error(errors.join(' | '));
            return data;
        });
    }
    // ====================================================
    // CAPCRUSH EXPORTING ANIMATION & OVERLAY
    // ====================================================
    function ccInjectExportAnimationCSS() {
        if (document.getElementById('ccExportAnimCSS')) return;
        var style = document.createElement('style');
        style.id = 'ccExportAnimCSS';
        style.textContent = ''
            + '#ccExportOverlay { position: fixed; inset: 0; background: rgba(10, 10, 14, 0.85); backdrop-filter: blur(6px); z-index: 99999; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: Arial, sans-serif; color: #fff; transition: opacity 0.3s ease; }'
            + '.cc-spinner { width: 56px; height: 56px; border: 4px solid rgba(78, 138, 255, 0.15); border-top: 4px solid #4e8aff; border-radius: 50%; animation: ccSpin 0.9s cubic-bezier(0.68, -0.55, 0.27, 1.55) infinite; margin-bottom: 20px; box-shadow: 0 0 20px rgba(78, 138, 255, 0.4); }'
            + '@keyframes ccSpin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }'
            + '.cc-export-title { font-size: 18px; font-weight: bold; letter-spacing: 0.5px; margin-bottom: 8px; color: #f0f0f5; }'
            + '.cc-export-sub { font-size: 13px; color: #9999a6; text-align: center; max-width: 320px; line-height: 1.4; }';
        document.head.appendChild(style);
    }

    function ccPlayExportAnimation(messageText) {
        ccInjectExportAnimationCSS();
        var existing = document.getElementById('ccExportOverlay');
        if (existing) existing.remove();

        var overlayDiv = document.createElement('div');
        overlayDiv.id = 'ccExportOverlay';
        overlayDiv.innerHTML = ''
            + '<div class="cc-spinner"></div>'
            + '<div class="cc-export-title">CapCrush Exporting...</div>'
            + '<div class="cc-export-sub" id="ccExportAnimMsg">' + ccEsc(messageText || 'Placing B-rolls, backgrounds, and captions onto the Premiere timeline.') + '</div>';
        document.body.appendChild(overlayDiv);
    }

    function ccUpdateExportAnimationMessage(text) {
        var sub = document.getElementById('ccExportAnimMsg');
        if (sub && text) sub.textContent = text;
    }

    function ccStopExportAnimation() {
        var overlayDiv = document.getElementById('ccExportOverlay');
        if (overlayDiv) {
            overlayDiv.style.opacity = '0';
            setTimeout(function() {
                if (overlayDiv.parentNode) overlayDiv.parentNode.removeChild(overlayDiv);
            }, 300);
        }
    }
function exportProject() {
    var btn = document.getElementById("exportBtn");
    var message = document.getElementById("editorMessage");
    var data = finalPayload();

    console.log("[CapCrush][exportProject] Started", {
        isCEP: !!(window.CapStorage && typeof CapStorage.isCEP === "function" && CapStorage.isCEP()),
        itemCount: (data && Array.isArray(data.renderItems)) ? data.renderItems.length : 0
    });

    if (!CapStorage.isCEP()) {
        CapStorage.downloadJSON("capcrush-final.json", data);
        message.textContent = "Browser mode: final JSON downloaded.";
        console.log("[CapCrush][exportProject] Browser mode export complete.");
        return;
    }

    if (btn) btn.disabled = true;
    if (message) message.textContent = "Preparing selected B-Rolls and emoji PNGs...";

    // Export animation play karein taake user bore na ho
    if (typeof ccPlayExportAnimation === "function") {
        ccPlayExportAnimation("Preparing selected B-Rolls and rendering assets...");
    }

    ccPrepareRenderAssets(data, function (done, total) {
        if (message) message.textContent = "Preparing render assets " + done + " / " + total + "...";
        if (typeof ccUpdateExportAnimationMessage === "function") {
            ccUpdateExportAnimationMessage("Preparing render assets " + done + " / " + total + "...");
        }
        console.log("[CapCrush][exportProject] Asset progress:", done + "/" + total);
    }).then(function (prepared) {
        console.log("[CapCrush][exportProject] Assets prepared:", {
            renderItems: (prepared && prepared.renderItems) ? prepared.renderItems.length : 0
        });

        var saved = CapStorage.writeJSON("capcrush-final.json", prepared);
        if (!saved || !saved.ok) {
            throw new Error("Could not write final JSON.");
        }
        console.log("[CapCrush][exportProject] Saved final JSON:", saved.path);

        var totalItems = (prepared && prepared.renderItems) ? prepared.renderItems.length : 0;
        if (message) message.textContent = "Creating " + totalItems + " word item(s) in Premiere...";
        if (typeof ccUpdateExportAnimationMessage === "function") {
            ccUpdateExportAnimationMessage("Writing " + totalItems + " captions & B-rolls to Premiere timeline...");
        }

        AdobeBridge.sendFinalJSONFile(saved.path, function (result) {
            if (btn) btn.disabled = false;
            if (typeof ccStopExportAnimation === "function") {
                ccStopExportAnimation();
            }

            console.log("[CapCrush][exportProject] AdobeBridge result:", result);

            var ok = !!(result && result.ok);
            if (ok) {
                if (message) {
                    message.textContent = result.message || ("Created " + (result.created || 0) + " word item(s). Successfully finished!");
                }
            } else {
                var detail = (result && (result.error || result.message))
                    || (result && result.errors && result.errors.length ? result.errors[0] : "")
                    || "ExtendScript export failed.";
                var counts = (result && typeof result.created !== "undefined")
                    ? " (created: " + result.created + ", failed: " + (result.failed || 0) + ")"
                    : "";
                if (message) {
                    message.textContent = "ExtendScript export failed" + counts + ": " + detail;
                }
                console.error("[CapCrush][exportProject] ExtendScript failed:", detail, result);
            }
        });
    }).catch(function (error) {
        if (btn) btn.disabled = false;
        if (typeof ccStopExportAnimation === "function") {
            ccStopExportAnimation();
        }
        var errMsg = (error && error.message) ? error.message : String(error);
        if (message) message.textContent = "Asset preparation failed: " + errMsg;
        console.error("[CapCrush][exportProject] Asset preparation failed:", error);
    });
}    // PLAYBACK
    // ====================================================

    // requestAnimationFrame is needed for smooth live preview; media ontimeupdate
    // alone only fires a few times per second.  Scrubbing still uses setTime().
    function stopPreviewAnimationLoop(){
        if(previewAnimationFrame&&global.cancelAnimationFrame){
            global.cancelAnimationFrame(previewAnimationFrame);
        }
        previewAnimationFrame=0;
        previewFrameLastTime=0;
    }
    function tickPreviewAnimation(now){
        previewAnimationFrame=0;
        var master=videoReady?video:audio;
        if(!mediaReady||!master||master.paused||master.ended)return;
        // 30fps max; keep the editor responsive even with many captions.
        if(!previewFrameLastTime||now-previewFrameLastTime>=32){
            previewFrameLastTime=now;
            var t=timelineTimeFromVideo();
            if(t>=0&&t<=duration)setTime(t,true);
        }
        if(global.requestAnimationFrame){
            previewAnimationFrame=global.requestAnimationFrame(tickPreviewAnimation);
        }
    }
    function startPreviewAnimationLoop(){
        if(!previewAnimationFrame&&global.requestAnimationFrame){
            previewAnimationFrame=global.requestAnimationFrame(tickPreviewAnimation);
        }
    }

    function playToggle(){
        var message=document.getElementById("editorMessage");
        var btn=document.getElementById("playBtn");
        var master=videoReady?video:audio;

        if(!mediaReady||(!videoReady&&!audioReady)){
            message.textContent=
                "Preview not ready yet. Wait for local WAV/WebM "+
                "conversion or check the error above.";
            return;
        }

        if(master.paused){
            setMediaTime(currentTime);

            if(audioReady){
                var ap=audio.play();

                if(ap&&ap.catch){
                    ap.catch(function(e){
                        message.textContent=
                            "Audio playback failed: "+
                            (e&&e.message||e);
                    });
                }
            }

            if(videoReady){
                var vp=video.play();

                if(vp&&vp.catch){
                    vp.catch(function(e){
                        message.textContent=
                            "Video playback failed: "+
                            (e&&e.message||e);

                        videoReady=false;
                        video.style.display="none";

                        document.getElementById(
                            "videoPlaceholder"
                        ).style.display="flex";
                    });
                }
            }

            btn.textContent="❚❚";
            startPreviewAnimationLoop();
            //export button
            var btn=document.createElement("button");
                        btn.textContent="Export";
                        btn.className="btn primary";
                        btn.id="exportBtn";
                        
                        btn.type="button";
                        document.body.appendChild(btn);
                       
        }else{
            if(videoReady)video.pause();
            if(audioReady)audio.pause();
            btn.textContent="▶";
            stopPreviewAnimationLoop();
        }
    }

    function bindApplyAllShortcut(){
        document.addEventListener("keydown",function(e){
            var key=String(e.key||"").toLowerCase();

            var tag=e.target&&e.target.tagName
                ?e.target.tagName.toLowerCase()
                :"";

            var typing=
                tag==="input"||
                tag==="textarea"||
                (e.target&&e.target.isContentEditable);

            if(typing)return;

            if(e.ctrlKey&&key==="a"){
                applyAllArmed=true;
                e.preventDefault();

                setTimeout(function(){
                    applyAllArmed=false;
                },1200);

                return;
            }

            if(e.ctrlKey&&applyAllArmed&&key==="l"){
                e.preventDefault();
                applyAllArmed=false;
                applySelectedToAll();
            }
        });
    }

    // ====================================================
    // INITIALIZATION
    // ====================================================

    function init(){
        video=document.getElementById("videoPreview");
        audio=document.getElementById("audioPreview");
        overlay=document.getElementById("captionOverlay");
        track=document.getElementById("captionTrack");
        ruler=document.getElementById("ruler");
        playhead=document.getElementById("playhead");
       

        trackViewport=document.getElementById(
            "captionTrackViewport"
        );

        rulerViewport=document.getElementById(
            "rulerViewport"
        );

        createSafeGuide();
        createWordEditor();
        ccDock();
        ccSetupBrollLane();
        bindApplyAllShortcut();
        ensureHighlightButton();

        rulerViewport.onclick=function(e){
            setTime(
                timeFromClientX(e.clientX,rulerViewport)
            );
        };

        rulerViewport.onmousedown=function(e){
            drag={type:"playhead"};

            setTime(
                timeFromClientX(e.clientX,rulerViewport)
            );

            document.onmousemove=function(ev){
                if(drag&&drag.type==="playhead"){
                    setTime(
                        timeFromClientX(
                            ev.clientX,
                            rulerViewport
                        )
                    );
                }
            };

            document.onmouseup=endDrag;
        };

        rulerViewport.onscroll=function(){
            trackViewport.scrollLeft=rulerViewport.scrollLeft;
        };

        trackViewport.onscroll=function(){
            rulerViewport.scrollLeft=trackViewport.scrollLeft;
        };

        document.getElementById("playBtn").onclick=playToggle;

        video.ontimeupdate=function(){
            if(!drag&&mediaReady&&videoReady){
                var t=timelineTimeFromVideo();

                if(t>=0&&t<=duration){
                    setTime(t,true);
                }

                if(
                    audioReady&&
                    Math.abs(
                        audio.currentTime-sourceTime("audio",t)
                    )>.20
                ){
                    try{
                        audio.currentTime=sourceTime("audio",t);
                    }catch(e){}
                }
            }
        };

        audio.ontimeupdate=function(){
            if(
                !drag&&
                mediaReady&&
                !videoReady&&
                audioReady
            ){
                var t=
                    (parseFloat(media.audioStart)||0)+
                    (
                        audio.currentTime-
                        (parseFloat(media.audioIn)||0)
                    );

                if(t>=0&&t<=duration){
                    setTime(t,true);
                }
            }
        };

        // Some CEP video backends start play() asynchronously.
        // Restart the preview loop on actual playback, not only button press.
        video.onplay=startPreviewAnimationLoop;
        audio.onplay=function(){if(!videoReady)startPreviewAnimationLoop();};

        video.onpause=function(){
            stopPreviewAnimationLoop();
            if(audioReady)audio.pause();
            document.getElementById("playBtn").textContent="▶";
        };

        video.onended=function(){
            stopPreviewAnimationLoop();
            if(audioReady)audio.pause();
            document.getElementById("playBtn").textContent="▶";
        };

        audio.onpause=function(){
            if(!videoReady)stopPreviewAnimationLoop();
            if(!videoReady){
                document.getElementById("playBtn").textContent="▶";
            }
        };

        audio.onended=function(){
            stopPreviewAnimationLoop();
            if(videoReady)video.pause();
            document.getElementById("playBtn").textContent="▶";
        };

        document.getElementById("lineModeBtn").onclick=function(){
            setMode("line");
        };

        document.getElementById("wordModeBtn").onclick=function(){
            setMode("word");
        };

        document.getElementById("exportBtn").onclick=exportProject;

        document.getElementById("editorBackBtn").onclick=function(){
            stopPreviewAnimationLoop();
            video.pause();
            audio.pause();
            CapApp.go(2);
        };

        window.addEventListener("resize",function(){
            clearWordLayoutCache();
            updateSafeGuide();
            renderOverlay();
        });

        if(
            document.fonts&&
            document.fonts.ready&&
            typeof document.fonts.ready.then==="function"
        ){
            document.fonts.ready.then(function(){
                clearWordLayoutCache();
                updateSafeGuide();
                renderOverlay();
            });
        }
    }

    function enter(){
        stopPreviewAnimationLoop();
        selectedWord=null;
        ccBrollSelected=null;
        ccLoadBrollsFromPage2();
        ccSelectedCaptionId=null;
        ccSelectionKind="template";
        clearWordLayoutCache();
        ccDrawDock();
        
        var state=CapState.get();
        var template=state.template||{};
        var chosen=
            state.displayMode||
            (template.defaults&&template.defaults.displayMode)||
            state.mode||
            "line";

        setMode(chosen);

        if(editorPanel){
            editorPanel.style.display="none";
        }

        // Yahan sirf readPremiere chale ga. Baqi rendering tab hogi jab data aa jayega!
        readPremiere(); 

        // ❌ YAHAN SE renderTrack(); resetOverlay(); aur setTime(0); HATA DIYE GAYE HAIN!
    }
    global.Page3={
        init:init,
        enter:enter,
        renderTrack:renderTrack,
        renderOverlay:renderOverlay,
        finalPayload:finalPayload,
        setDisplayMode:setMode
    };

})(window);