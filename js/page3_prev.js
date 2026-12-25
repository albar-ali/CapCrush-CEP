
(function(global){
    "use strict";

    var PX_PER_SEC=60,currentTime=0,duration=30,drag=null,saveTimer=null;
    var mediaReady=false,externalAudio=false,videoReady=false,audioReady=false;
    var overlayNodes={},safeGuide=null,editorPanel=null,applyAllArmed=false;
    var video,audio,overlay,track,ruler,playhead,trackViewport,rulerViewport;
    var media={videoPath:"",audioPath:"",videoStart:0,videoIn:0,audioStart:0,audioIn:0};
    var selectedWord=null,displayMode="line";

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

    function copyStyle(s){
        return {
            font:s.font,
            size:s.size,
            color:s.color,
            tracking:s.tracking
        };
    }

    function captionBaseStyle(c){
        var t=CapState.get().template||{};
        var tx=t.text||{};
        var s=c&&c.style?c.style:{};
        return {
            font:s.font||tx.font||"Arial",
            size:Number(s.size!==undefined?s.size:(tx.size||100)),
            color:s.color||(c&&c.important?importantColor():baseColor()),
            tracking:Number(s.tracking!==undefined?s.tracking:(tx.tracking||0))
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
                    tracking:e.style.tracking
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
                    tracking:patch.style.tracking!==undefined?patch.style.tracking:bs.tracking
                };
            }
        }

        if(next.position===null)delete next.position;
        if(next.style===null)delete next.style;
        edits[key]=next;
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

    function wordStyle(c,index){
        var base=captionBaseStyle(c);
        var e=getWordEdit(c,index);
        var s=e.style||{};
        var important=wordImportant(c,index);
        var customColor=c&&c.style&&c.style.color?c.style.color:null;
        return {
            font:s.font||base.font,
            size:Number(s.size!==undefined?s.size:base.size),
            color:s.color||(important?importantColor():(customColor||baseColor())),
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

        var explicitW=Number(t.mogrtCanvasWidth||t.mogrtWidth);
        var explicitH=Number(t.mogrtCanvasHeight||t.mogrtHeight);

        if(explicitW>0&&explicitH>0){
            return {width:explicitW,height:explicitH};
        }

        var w=Number(seq.width||(t.resolution&&t.resolution.width))||1920;
        var h=Number(seq.height||(t.resolution&&t.resolution.height))||1080;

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

    function measureWordWidth(text,style,sizeOverride){
        var size=Math.max(
            .1,
            Number(sizeOverride!==undefined?sizeOverride:style.size)||1
        );
        return measureRenderedText(text,style,size).width;
    }

    function measureSpaceWidth(style,size){
        return Math.max(
            measureRenderedText(" ",style,size).width,
            size*.24
        );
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

        var vw=(video&&video.videoWidth)||0;
        var vh=(video&&video.videoHeight)||0;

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
            height:h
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
            "border:1px dashed rgba(255,55,55,.95);"+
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

    function measureWordPositions(c,words){
        if(!words||!words.length)return [];

        var canvas=getMogrtCanvas();
        var W=canvas.width;
        var H=canvas.height;

        var safeL=SAFE.left*W;
        var safeR=SAFE.right*W;
        var safeT=SAFE.top*H;
        var safeB=SAFE.bottom*H;

        // Padding between letters and red safe-area border.
        var padX=W*.012;
        var padY=H*.008;

        var innerL=safeL+padX;
        var innerR=safeR-padX;
        var innerT=safeT+padY;
        var innerB=safeB-padY;

        var safeW=Math.max(1,innerR-innerL);
        var safeH=Math.max(1,innerB-innerT);

        var desiredX=clamp(
            Number(
                c.position&&c.position.x!==undefined
                    ?c.position.x
                    :.5
            ),
            SAFE.left,
            SAFE.right
        )*W;

        var keyParts=[W,H,desiredX,SAFE.bottom,words.length];

        for(var k=0;k<words.length;k++){
            var ks=wordStyle(c,k);
            keyParts.push(
                words[k].text,
                ks.font,
                ks.size,
                ks.tracking
            );
        }

        var key=keyParts.join("|");
        var cacheId=String(c.id);

        if(
            wordLayoutCache[cacheId]&&
            wordLayoutCache[cacheId].key===key
        ){
            return wordLayoutCache[cacheId].positions;
        }

        function makeLayout(scale){
            var sizes=[];
            var widths=[];
            var heights=[];
            var gaps=[];
            var rows=[];
            var row=null;
            var i;

            for(i=0;i<words.length;i++){
                var style=wordStyle(c,i);
                var size=Math.max(.1,style.size*scale);
                var metrics=measureRenderedText(
                    words[i].text,
                    style,
                    size
                );

                // A single long word should never cross the box.
                if(metrics.width>safeW){
                    var lo=.1;
                    var hi=size;

                    for(var n=0;n<20;n++){
                        var mid=(lo+hi)/2;
                        var testWidth=measureRenderedText(
                            words[i].text,
                            style,
                            mid
                        ).width;

                        if(testWidth<=safeW){
                            lo=mid;
                        }else{
                            hi=mid;
                        }
                    }

                    size=lo;
                    metrics=measureRenderedText(
                        words[i].text,
                        style,
                        size
                    );
                }

                sizes.push(size);
                widths.push(metrics.width);
                heights.push(metrics.height);
                gaps.push(measureSpaceWidth(style,size));
            }

            // Wrap words into separate rows.
            for(i=0;i<words.length;i++){
                if(!row){
                    row={
                        indexes:[],
                        width:0,
                        height:0
                    };
                }

                var leading=row.indexes.length
                    ?gaps[i-1]
                    :0;

                if(
                    row.indexes.length&&
                    row.width+leading+widths[i]>safeW
                ){
                    rows.push(row);
                    row={
                        indexes:[],
                        width:0,
                        height:0
                    };
                    leading=0;
                }

                row.indexes.push(i);
                row.width+=leading+widths[i];
                row.height=Math.max(row.height,heights[i]);
            }

            if(row&&row.indexes.length){
                rows.push(row);
            }

            var blockH=0;

            for(i=0;i<rows.length;i++){
                blockH+=rows[i].height;

                if(i){
                    blockH+=Math.min(
                        rows[i-1].height,
                        rows[i].height
                    )*.16;
                }
            }

            return {
                rows:rows,
                sizes:sizes,
                widths:widths,
                gaps:gaps,
                height:blockH
            };
        }

        // Shrink whole block only when vertical space is exceeded.
        var scale=1;
        var layout=makeLayout(scale);
        var iteration=0;

        while(layout.height>safeH&&iteration<16){
            scale*=Math.max(
                .05,
                (safeH/layout.height)*.98
            );

            layout=makeLayout(scale);
            iteration++;
        }

        // Last row stays at bottom.
        // Additional rows grow upward.
        var top=Math.max(
            innerT,
            innerB-layout.height
        );

        var results=new Array(words.length);
        var yCursor=top;

        for(var r=0;r<layout.rows.length;r++){
            var row=layout.rows[r];
            var rowCenterY=yCursor+row.height/2;

            var left=clamp(
                desiredX-row.width/2,
                innerL,
                Math.max(innerL,innerR-row.width)
            );

            var cursor=left;

            for(var j=0;j<row.indexes.length;j++){
                var wi=row.indexes[j];
                var width=layout.widths[wi];

                if(j){
                    cursor+=layout.gaps[wi-1];
                }

                results[wi]={
                    x:(cursor+width/2)/W,
                    y:rowCenterY/H,
                    size:layout.sizes[wi]
                };

                cursor+=width;
            }

            yCursor+=row.height;

            if(r<layout.rows.length-1){
                yCursor+=Math.min(
                    row.height,
                    layout.rows[r+1].height
                )*.16;
            }
        }

        wordLayoutCache[cacheId]={
            key:key,
            positions:results
        };

        return results;
    }

    function effectiveWordPosition(c,index,basePositions){
        var e=getWordEdit(c,index);
        var p=e.position||basePositions[index]||{x:.5,y:.82};
        return {
            x:Number(p.x),
            y:Number(p.y)
        };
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

        for(var i=0;i<captions.length;i++){
            var c=captions[i];
            var words=rebuildCaptionWords(c);
            var basePositions=measureWordPositions(c,words);

            for(var j=0;j<words.length;j++){
                var w=words[j];
                var key=wordKey(c.id,j);

                if(!wordIsVisible(c,w,mode))continue;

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

                if(mode==="line-highlight"){
                    var on=
                        currentTime>=Number(w.start)&&
                        currentTime<Number(w.end);

                    el.style.color=on
                        ?importantColor()
                        :baseColor();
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

                var pos=safePosition(
                    el,rawPos.x,rawPos.y
                );

                setOverlayPosition(el,pos);
                seen[key]=true;
            }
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
    }

    function resetOverlay(){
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
                    '<label style="display:block;font-size:11px;color:#999;margin-bottom:3px">Color</label>'+
                    '<input id="ccEditColor" type="color" style="width:100%;height:30px;padding:0;border:1px solid #444;border-radius:5px;background:#222">'+
                '</div>'+
            '</div>'+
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

        document.body.appendChild(editorPanel);

        document.getElementById("ccCloseEditor").onclick=function(){
            editorPanel.style.display="none";
        };

        document.getElementById("ccEditFont").oninput=updateSelectedWordStyle;
        document.getElementById("ccEditSize").oninput=updateSelectedWordStyle;
        document.getElementById("ccEditColor").oninput=updateSelectedWordStyle;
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

        document.getElementById("ccWordName").textContent=
            d.word.text||"(word)";

        document.getElementById("ccEditFont").value=d.style.font;
        document.getElementById("ccEditSize").value=d.style.size;
        document.getElementById("ccEditColor").value=d.style.color;
        document.getElementById("ccEditImportant").checked=!!d.important;

        document.getElementById("ccWordPosition").textContent=
            "Position  X "+d.position.x.toFixed(3)+
            "   Y "+d.position.y.toFixed(3);

        editorPanel.style.display="block";
    }

    function updateSelectedWordStyle(){
        var d=selectedWordData();
        if(!d)return;

        var style={
            font:document.getElementById("ccEditFont").value||d.style.font,
            size:Number(document.getElementById("ccEditSize").value)||d.style.size,
            color:document.getElementById("ccEditColor").value||d.style.color,
            tracking:d.style.tracking
        };

        updateWordEdit(d.caption,d.index,{style:style});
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
            if(!e.style.font&&!e.style.size&&!e.style.tracking){
                delete e.style;
            }
        }

        edits[key]=e;
        CapState.updateCaption(d.caption.id,{wordEdits:edits});

        var updated=selectedWordData();
        if(updated){
            document.getElementById("ccEditColor").value=updated.style.color;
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
        if(drag&&drag.type==="word"){
            showSafeGuide(false);
        }

        drag=null;
        document.onmousemove=null;
        document.onmouseup=null;
    }

    // ====================================================
    // TIMELINE
    // ====================================================

    function renderTrack(){
        track.innerHTML="";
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
                selectWord(this.dataset.id,0);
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

    function scheduleSave(){
        clearTimeout(saveTimer);

        saveTimer=setTimeout(function(){
            CapStorage.writeJSON(
                "capcrush-project.json",
                CapState.snapshot()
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

    function readPremiere(){
        var status=document.getElementById("sequenceStatus");
        status.textContent="Reading active Premiere sequence...";

        AdobeBridge.getSequenceInfo(function(info){
            if(!info.ok){
                status.textContent=
                    info.error||"Could not read active sequence.";

                loadDirectMedia({});
                return;
            }

            CapState.setSequence(info);

            duration=Math.max(
                1,
                parseFloat(info.duration)||30
            );

            setTimelineWidth();
            renderRuler();
            renderTrack();

            document.getElementById("durationLabel").textContent=
                fmt(duration);

            status.textContent=
                (info.name||"Sequence")+
                " • "+fmt(duration)+
                " • reading V1/A1...";

            AdobeBridge.getActiveMedia(function(m){
                if(!m.ok){
                    status.textContent=
                        (info.name||"Sequence")+
                        " • "+fmt(duration)+
                        " • "+(m.error||"V1/A1 unavailable");

                    loadDirectMedia({});
                    return;
                }

                var combined={};

                for(var key in info){
                    combined[key]=info[key];
                }

                for(key in m){
                    combined[key]=m[key];
                }

                CapState.setSequence(combined);

                status.textContent=
                    (info.name||"Sequence")+
                    " • "+fmt(duration)+
                    " • V1/A1 connected";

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
            var basePositions=measureWordPositions(c,words);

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

                var mc=getMogrtCanvas();

                var halfW=
                    measureWordWidth(w.text,style,layout.size)/
                    (2*mc.width);

                var halfH=
                    measureWordHeight(style,layout.size)/
                    (2*mc.height);

                var minX=SAFE.left+halfW;
                var maxX=SAFE.right-halfW;
                var minY=SAFE.top+halfH;
                var maxY=SAFE.bottom-halfH;

                if(minX>maxX)minX=maxX=(SAFE.left+SAFE.right)/2;
                if(minY>maxY)minY=maxY=(SAFE.top+SAFE.bottom)/2;

                pos.x=clamp(pos.x,minX,maxX);
                pos.y=clamp(pos.y,minY,maxY);

                style.size=layout.size;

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
                    timingMode:mode
                };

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
        var snapshot=CapState.snapshot();

        snapshot.mode=currentDisplayMode();
        snapshot.displayMode=currentDisplayMode();
        snapshot.renderItems=buildRenderItems(snapshot);
        snapshot.renderItemType="word";

        return snapshot;
    }

    function exportProject(){
        var btn=document.getElementById("exportBtn");
        var message=document.getElementById("editorMessage");

        var data=finalPayload();

        var saved=CapStorage.writeJSON(
            "capcrush-final.json",
            data
        );

        if(!saved.ok){
            message.textContent="Could not write final JSON.";
            return;
        }

        if(!CapStorage.isCEP()){
            CapStorage.downloadJSON(
                "capcrush-final.json",
                data
            );

            message.textContent=
                "Browser mode: final JSON downloaded.";
            return;
        }

        btn.disabled=true;

        message.textContent=
            "Creating "+data.renderItems.length+
            " word MOGRT item(s) in Premiere...";

        AdobeBridge.sendFinalJSONFile(
            saved.path,
            function(result){
                btn.disabled=false;

                if(result.ok){
                    message.textContent=
                        result.message||
                        ("Created "+(result.created||0)+
                        " word MOGRT item(s).");
                }else{
                    message.textContent=
                        result.error||
                        "ExtendScript export failed.";
                }
            }
        );
    }

    // ====================================================
    // PLAYBACK
    // ====================================================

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
        }else{
            if(videoReady)video.pause();
            if(audioReady)audio.pause();
            btn.textContent="▶";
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

        video.onpause=function(){
            if(audioReady)audio.pause();
            document.getElementById("playBtn").textContent="▶";
        };

        video.onended=function(){
            if(audioReady)audio.pause();
            document.getElementById("playBtn").textContent="▶";
        };

        audio.onpause=function(){
            if(!videoReady){
                document.getElementById("playBtn").textContent="▶";
            }
        };

        audio.onended=function(){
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
        selectedWord=null;
        clearWordLayoutCache();

        var state=CapState.get();
        var template=state.template||{};

        var chosen=
            state.displayMode||
            (template.defaults&&template.defaults.displayMode)||
            state.mode||
            "line";

        setMode(chosen);
        readPremiere();
        renderTrack();
        resetOverlay();
        setTime(0);

        if(editorPanel){
            editorPanel.style.display="none";
        }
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
