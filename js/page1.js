(function(global){

    var templates=[];
    var selectedId=null;

    var grid;
    var search;
    var nextBtn;
    var empty;

    var customDraft=null;
    var favorites={};
    var saveTimer=null;
    var FAVORITE_KEY="capcrush:favorites:v1";
    var USER_TEMPLATES_KEY="capcrush:personal-templates:v1";

    function safeJSON(v,fallback){try{return JSON.parse(v);}catch(e){return fallback;}}
    function personalFolder(){
        if(!global.CapStorage || !CapStorage.isCEP())return "";
        return CapStorage.userDataDir()+"/templates";
    }
    function loadFavorites(){
        favorites=safeJSON(localStorage.getItem(FAVORITE_KEY),{})||{};
        // File backup survives storage resets on CEP, if available.
        try{
            if(global.CapStorage&&CapStorage.isCEP()){
                var f=window.cep.fs.readFile(CapStorage.userDataDir()+"/capcrush-favorites.json");
                if(f&&f.err===0){favorites=safeJSON(f.data,favorites)||favorites;}
            }
        }catch(e){}
    }
    function saveFavorites(){
        try{localStorage.setItem(FAVORITE_KEY,JSON.stringify(favorites));}catch(e){}
        if(global.CapStorage)CapStorage.writeJSON("capcrush-favorites.json",favorites);
    }
    function personalTemplates(){
        var result=[];
        try{
            if(global.CapStorage&&CapStorage.isCEP()){
                var dir=personalFolder(), listing=window.cep.fs.readdir(dir);
                if(listing&&listing.err===0){
                    for(var j=0;j<listing.data.length;j++){
                        var name=listing.data[j];
                        if(!/\.json$/i.test(name))continue;
                        var read=window.cep.fs.readFile(dir+"/"+name);
                        if(!read||read.err!==0)continue;
                        var json=safeJSON(read.data,null);
                        if(json&&json.id&&json.text){json.__personal=true;json.__fileName=name;result.push(json);}
                    }
                    return result;
                }
            }
        }catch(e){console.warn("Personal template folder read failed",e);}
        return safeJSON(localStorage.getItem(USER_TEMPLATES_KEY),[])||[];
    }
    function savePersonal(t){
        if(!t||!t.__personal)return true;
        stripSecondaryColors(t);
        var file=t.__fileName||String(t.id).replace(/[^a-z0-9_-]/gi,"-")+".json";
        t.__fileName=file;
        try{
            var all=personalTemplates(),exists=false;
            for(var n=0;n<all.length;n++)if(all[n].id===t.id){all[n]=cloneObject(t);exists=true;break;}
            if(!exists)all.push(cloneObject(t));
            localStorage.setItem(USER_TEMPLATES_KEY,JSON.stringify(all));
            if(global.CapStorage&&CapStorage.isCEP()){
                var dir=personalFolder();
                window.cep.fs.makedir(CapStorage.userDataDir());
                window.cep.fs.makedir(dir);
                var r=window.cep.fs.writeFile(dir+"/"+file,JSON.stringify(t,null,2));
                if(!r||r.err!==0){console.warn("Could not save "+file+" to "+dir,r);return false;}
            }
            return true;
        }catch(e){console.warn("Personal template save failed",e);return false;}
    }
    function persistCustomizer(){
        if(!customDraft||!selectedId)return;
        readCustomizer();
        stripSecondaryColors(customDraft);
        try{localStorage.setItem("capcrush:template-override:"+selectedId,JSON.stringify(customDraft));}catch(e){}
        for(var i=0;i<templates.length;i++){
            if((templates[i].id||templates[i].name)===selectedId){templates[i]=cloneObject(customDraft);break;}
        }
        savePersonal(customDraft);
    }
    function scheduleCustomizerSave(){
        if(saveTimer)clearTimeout(saveTimer);
        saveTimer=setTimeout(function(){saveTimer=null;persistCustomizer();render(search.value);},260);
    }
    function flushCustomizerSave(){
        if(saveTimer){clearTimeout(saveTimer);saveTimer=null;}
        persistCustomizer();
        render(search.value);
    }
function normalizeBackground(t) {
    if (!t) return;

    var bg = t.background || {};

    t.background = {
        enabled: !!bg.enabled,
        color: /^#[0-9a-fA-F]{6}$/.test(bg.color || "")
            ? bg.color
            : "#000000",
        opacity: Math.max(0, Math.min(100, num(bg.opacity, 75))),
        cornerRadius: Math.max(0, Math.min(100, num(bg.cornerRadius, 12)))
    };
}

    function goNext(){
        if(customDraft)flushCustomizerSave();
        var selected=getSelectedTemplate();
        if(!selected)return;
        var cleanSelected=stripSecondaryColors(cloneObject(selected));
	normalizeBackground(cleanSelected);
        CapState.setTemplate(cleanSelected);
        CapStorage.writeJSON("capcrush-template.json",cleanSelected);
        CapApp.go(2);
    }

    function createPersonalTemplate(){
        var raw=prompt("New template name (saved as a JSON file):","My Template");
        if(raw===null)return;
        var name=String(raw).replace(/^\s+|\s+$/g,"");
        if(!name){alert("Template name required.");return;}
        var slug=name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"")||"template";
        var candidate=slug,idx=2,used={};
        for(var i=0;i<templates.length;i++)used[String(templates[i].id||templates[i].name)]=true;
        while(used[candidate])candidate=slug+"-"+(idx++);
        var base=getSelectedTemplate()||templates[0]||{};
        var t=stripSecondaryColors(cloneObject(base));
        delete t.__fileName;
        t.id=candidate;t.name=name;t.__personal=true;t.__fileName=candidate+".json";
        t.text=t.text||{};
        t.text.font=t.text.font||"Poppins-Bold";
        t.text.size=t.text.size||100;
        t.text.color=t.text.color||"#FFFFFF";
        t.importantColor=t.importantColor||"#FFCC32";
        t.stroke=t.stroke||{enabled:true,color:"#000000",width:5};
        t.stroke.enabled=true;
        t.animation=t.animation||{};t.glow=t.glow||{};t.shadow=t.shadow||{};
         normalizeBackground(t);
        // Using userData because Program Files/Adobe/CEP extensions is often write-protected.
        templates.push(t);selectedId=candidate;
        if(!savePersonal(t))alert("Template is in local storage, but disk save failed. Check folder write permissions.");
        render(search.value);
        openCustomizer();
    }


    function cloneObject(obj){
        return JSON.parse(JSON.stringify(obj));
    }


    function num(value,fallback){
        var n=parseFloat(value);
        return isNaN(n)?fallback:n;
    }


    function rgba(hex,opacity){

        hex=(hex||"#FFFFFF").replace("#","");

        if(hex.length===3){
            hex=
                hex[0]+hex[0]+
                hex[1]+hex[1]+
                hex[2]+hex[2];
        }

        var r=parseInt(hex.substr(0,2),16);
        var g=parseInt(hex.substr(2,2),16);
        var b=parseInt(hex.substr(4,2),16);

        var a=opacity===undefined?1:opacity/100;

        return "rgba("+r+","+g+","+b+","+a+")";
    }


    /* =====================================================
       PREVIEW LOOP CSS
    ===================================================== */

    function ensurePreviewCSS(){

        if(document.getElementById("capCrushPreviewCSS")){
            return;
        }

        var style=document.createElement("style");

        style.id="capCrushPreviewCSS";

        style.textContent=
        "@keyframes capCrushTemplateLoop{"+
            "0%{"+
                "opacity:var(--cc-start-opacity);"+
                "transform:translate(var(--cc-x),var(--cc-y)) scale(var(--cc-zoom));"+
                "filter:blur(var(--cc-blur));"+
            "}"+
            "20%{"+
                "opacity:1;"+
                "transform:translate(0,0) scale(var(--cc-bounce));"+
                "filter:blur(0);"+
            "}"+
            "32%{"+
                "opacity:1;"+
                "transform:translate(0,0) scale(1);"+
                "filter:blur(0);"+
            "}"+
            "82%{"+
                "opacity:1;"+
                "transform:translate(0,0) scale(1);"+
                "filter:blur(0);"+
            "}"+
            "100%{"+
                "opacity:0;"+
                "transform:translate(0,0) scale(1);"+
                "filter:blur(0);"+
            "}"+
        "}";

        style.textContent +=
            ".template-card{display:flex;flex-direction:column;min-height:180px;}"+
            ".template-card .template-name{height:34px;order:0;border-bottom:1px solid #2c3443;font-weight:700;}"+
            ".template-card .template-preview{height:auto;flex:1;min-height:102px;order:1;}"+
            ".template-card .cc-card-actions{order:2;height:36px;display:flex;justify-content:flex-end;gap:8px;padding:4px 9px;background:#161920;border-top:1px solid #29303b;}"+
            ".cc-card-action{width:29px;height:27px;border:1px solid #384153;background:#242a36;color:#aab5c9;border-radius:6px;cursor:pointer;font-size:17px;line-height:1;}"+
            ".cc-card-action:hover{border-color:#7388ac;color:#fff;}"+
            ".cc-card-action.is-favorite{color:#ffca48;border-color:#c29834;}"+
            ".cc-add-template{display:flex;align-items:center;justify-content:center;flex-direction:column;border:2px dashed #3e516e;gap:8px;}"+
            ".cc-add-template .cc-plus{font-size:54px;line-height:1;color:#a7c8ff;}"+
            ".cc-add-template .cc-add-label{font-size:12px;font-weight:700;color:#c3d6ee;}"+
            ".cc-custom-file{font-size:11px;color:#9aaac3;margin-top:-8px;margin-bottom:11px;}"+
            ".cc-custom-grid .cc-field input[type=checkbox]{width:16px;height:16px;accent-color:#3b82f6;}";
style.textContent += `
/* Main modal */
.cc-customizer {
    width: 96vw !important;
    max-width: none !important;
    height: 90vh !important;
    max-height: 90vh !important;
    padding: 16px !important;
    box-sizing: border-box !important;
    overflow: hidden !important;
}

/* 60% preview / 40% settings */
.cc-custom-layout {
    display: grid !important;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr) !important;
    gap: 16px !important;
    flex: 1 !important;
    min-height: 0 !important;
    overflow: hidden !important;
}

/* Left: fixed preview */
.cc-custom-left {
    display: flex !important;
    flex-direction: column !important;
    min-width: 0 !important;
    min-height: 0 !important;
    overflow: hidden !important;
}

.cc-custom-preview {
    flex: 1 !important;
    min-height: 0 !important;
    width: 100% !important;
    overflow: hidden !important;
}

/* Buttons below preview */
.cc-custom-left .cc-actions {
    display: flex !important;
    justify-content: flex-end !important;
    padding: 12px 0 0 !important;
    flex-shrink: 0 !important;
}

/* Right: only this scrolls */
.cc-custom-right {
    height: 100% !important;
    min-height: 0 !important;
    min-width: 0 !important;
    overflow-y: auto !important;
    overflow-x: hidden !important;
    box-sizing: border-box !important;
    padding: 6px 12px !important;
}

/* One column settings to prevent label wrapping */
.cc-custom-right .cc-custom-grid {
    display: grid !important;
    grid-template-columns: minmax(0, 1fr) !important;
    gap: 12px !important;
}

.cc-custom-right .cc-section {
    grid-column: 1 / -1 !important;
    margin-top: 16px !important;
}

/* Inputs */
.cc-custom-right .cc-field {
    width: 100% !important;
    min-width: 0 !important;
}

.cc-custom-right .cc-field input:not([type="checkbox"]) {
    width: 100% !important;
    box-sizing: border-box !important;
}

.cc-custom-right .cc-field input[type="checkbox"] {
    width: 16px !important;
}

/* Long labels */
.cc-custom-right .cc-field span {
    line-height: 1.35;
}

/* Smaller CEP panels */
@media (max-width: 650px) {
    .cc-custom-layout {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
        gap: 10px !important;
    }

    .cc-customizer {
        padding: 10px !important;
    }
}
`;
        document.head.appendChild(style);
    }


    // Keep both gradient colors in the template JSON, including older saved formats.
    // A gradient is enabled automatically only when at least one color pair differs.
    function stripSecondaryColors(t){
        if(!t)return t;
        t.text=t.text||{};
        var tx=t.text;
        var normal=tx.color||"#FFFFFF";
        var important=t.importantColor||t.highlightColor||tx.highlightColor||"#FFD400";
        tx.color2=tx.color2||t.color2||normal;
        t.importantColor2=t.importantColor2||t.impColor2||tx.importantColor2||tx.impColor2||important;
        tx.gradientAngle=Math.max(0,Math.min(360,num(tx.gradientAngle!==undefined?tx.gradientAngle:t.gradientAngle,90)));
        t.gradient=(normal.toLowerCase()!==String(tx.color2).toLowerCase()||
                    important.toLowerCase()!==String(t.importantColor2).toLowerCase());
        return t;
    }

    function stylePreviewSpan(span,primary,stroke,scale,secondary,angle){
        var different=secondary&&String(primary).toLowerCase()!==String(secondary).toLowerCase();
        span.style.color=primary;
        span.style.backgroundImage=different
            ?"linear-gradient("+num(angle,90)+"deg,"+primary+","+secondary+")"
            :"none";
        span.style.webkitBackgroundClip=different?"text":"";
        span.style.backgroundClip=different?"text":"";
        span.style.webkitTextFillColor=different?"transparent":"";
        span.style.webkitTextStroke=(stroke&&stroke.enabled?Math.max(0,num(stroke.width,0))*scale:0)+"px "+(stroke&&stroke.color||"#000000");
    }
    function applyBackgroundPreview(node, t) {
    var bg = t.background || {};

    if (bg.enabled) {
        node.style.backgroundColor = rgba(
            bg.color || "#000000",
            num(bg.opacity, 75)
        );

        node.style.borderRadius =
            Math.max(0, num(bg.cornerRadius, 12)) / 3 + "px";

        // Automatic padding
        var fontSize = parseFloat(
            window.getComputedStyle(node).fontSize
        ) || 30;

        node.style.padding =
            (fontSize * 0.18) + "px " +
            (fontSize * 0.30) + "px";

    } else {
        node.style.backgroundColor = "transparent";
        node.style.borderRadius = "0px";
        node.style.padding = "0px";
    }
}
    function applyTextStyle(node,t){
        var text=t.text||{};

        node.style.color=text.color||"#FFFFFF";

        node.style.fontFamily=
            '"'+(text.font||"Arial")+'",Arial,sans-serif';
        if(global.CapFonts) CapFonts.load(text.font||"Arial");

        var desiredSize=Math.max(21,(text.size||90)/3);
        // Only scale the CARD preview down when its example text would be clipped.
        // The actual saved template size is untouched.
        if(node.parentNode&&node.parentNode.classList.contains("template-preview")){
            try{
                var canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
                ctx.font=desiredSize+'px "'+String(text.font||"Arial").replace(/["\\]/g,"")+'"';
                var measured=ctx.measureText("HELLO WORLD").width;
                if(measured>230)desiredSize=Math.max(12,desiredSize*230/measured);
            }catch(e){}
        }
        node.style.fontSize=desiredSize+"px";

        node.style.letterSpacing=
            ((text.tracking||0)/10)+"px";


        var shadows=[];


        if(t.shadow&&t.shadow.enabled){

            var angle=
                (t.shadow.angle||0)*
                Math.PI/180;

            var distance=
                t.shadow.distance||0;

            shadows.push(
                (Math.cos(angle)*distance)+"px "+
                (Math.sin(angle)*distance)+"px "+
                ((t.shadow.blur||0)/3)+"px "+
                rgba(
                    t.shadow.color,
                    t.shadow.opacity
                )
            );
        }


        if(t.glow&&t.glow.enabled){

            var size=
                (t.glow.size||20)/5;

            var color=
                rgba(
                    t.glow.color,
                    t.glow.opacity
                );

            shadows.push(
                "0 0 "+size+"px "+color
            );

            shadows.push(
                "0 0 "+(size*2)+"px "+color
            );
        }


        node.style.textShadow=shadows.join(",");
        // Individual preview letters use a single fill color (plus optional stroke).
        node.style.webkitTextStroke="0px transparent";
    }


    /* =====================================================
       CONTINUOUS ANIMATION
    ===================================================== */

    function animatePreview(node,t){
        ensurePreviewCSS();
        var a=t.animation||{};
        var slideX=(a.slideX||0)/4,slideY=(a.slideY||0)/4;
        var zoom=a.zoom>0?(a.zoom>=10?a.zoom/100:.05):1;
        var blur=(a.blur||0)/3;
        var bounce=1+((a.zoomBounce||a.slideBounce||0)/100);
        var animationTime=Math.max(a.fadeDuration||0,a.slideDuration||0,
            a.zoomDuration||0,a.blurDuration||0,.45);
        var cycle=Math.max(2.4,animationTime+1.7);
        var startOpacity=(a.fadeDuration||0)>0?0:1;

        var text="HELLO WORLD";
        var highlight=String(t.previewHighlightWord||"WORLD").toUpperCase();
        var at=text.toUpperCase().lastIndexOf(highlight);
        if(at<0||!highlight){highlight="WORLD";at=6;}
	

        node.innerHTML="";
        node.style.animation="none";

        // Animate the whole text as ONE unit, not separate letters.
        var line=document.createElement("span");
        line.className="cc-preview-whole-line";
        line.style.display="inline-block";
        line.style.whiteSpace="pre";
        line.style.transformOrigin="center center";
	// Background aur text dono ek hi animated wrapper mein
	applyBackgroundPreview(line, t);

        var normal=(t.text||{}).color||"#FFFFFF";
        var important=t.importantColor||t.highlightColor||
            (t.text||{}).highlightColor||"#FFD400";
        var normal2=(t.text||{}).color2||t.color2||normal;
        var important2=t.importantColor2||t.impColor2||important;
        var gradientAngle=num((t.text||{}).gradientAngle,90);
        var strokeScale=Math.max(.1,
            (num(t.text&&t.text.size,100)/3)/Math.max(1,num(t.text&&t.text.size,100)));

        // Group adjacent letters of the same color to preserve word kerning.
        var start=0,lastImportant=false;
        for(var i=0;i<=text.length;i++){
            var isImportant=i>=at&&i<at+highlight.length;
            if(i===0){lastImportant=isImportant;continue;}
            if(i===text.length||isImportant!==lastImportant){
               var part = document.createElement("span");

part.textContent = text.substring(start, i);
part.style.whiteSpace = "pre";

stylePreviewSpan(
    part,
    lastImportant ? important : normal,
    t.stroke,
    strokeScale,
    lastImportant ? important2 : normal2,
    gradientAngle
);

// Important words ka separate font size
if (lastImportant) {
    var tx = t.text || {};

    var normalSize = Number(tx.size) || 90;
    var importantSize = Number(tx.importantFontSize);

    if (!importantSize || importantSize <= 0) {
        importantSize = normalSize;
    }

    var normalPreviewSize = parseFloat(node.style.fontSize);

    if (!normalPreviewSize || normalPreviewSize <= 0) {
        normalPreviewSize = Math.max(21, normalSize / 3);
    }

    part.style.fontSize =
        (normalPreviewSize * importantSize / normalSize) + "px";
}

line.appendChild(part);
                start=i;
                lastImportant=isImportant;
            }
        }

        line.style.setProperty("--cc-x",slideX+"px");
        line.style.setProperty("--cc-y",slideY+"px");
        line.style.setProperty("--cc-zoom",zoom);
        line.style.setProperty("--cc-bounce",bounce);
        line.style.setProperty("--cc-blur",blur+"px");
        line.style.setProperty("--cc-start-opacity",startOpacity);
        line.style.animation="capCrushTemplateLoop "+cycle+
            "s cubic-bezier(.175,.885,.32,1.275) infinite both";
        line.style.animationDelay="0s";
        node.appendChild(line);
    }


    /* =====================================================
       TEMPLATE CARD
    ===================================================== */

    function card(t){
        var id=t.id||t.name,el=document.createElement("div");
        el.className="template-card"+(id===selectedId?" selected":"");
        el.dataset.id=id;
        var name=document.createElement("div");name.className="template-name";
        var title=document.createElement("span");title.className="template-title";
        title.textContent=t.name||t.id||"Template";name.appendChild(title);
        var preview=document.createElement("div");preview.className="template-preview";
        var text=document.createElement("div");text.className="template-preview-text";
preview.appendChild(text);
applyTextStyle(text, t);

// Preview structure banao, lekin animation default mein band rakho
animatePreview(text, t);

function stopCardAnimation() {
    var line = text.querySelector(".cc-preview-whole-line");
    if (!line) return;

    line.style.animation = "none";
    line.style.opacity = "1";
    line.style.transform = "none";
    line.style.filter = "none";
}

stopCardAnimation();

// Sirf hover wale card ki animation chale
el.addEventListener("mouseenter", function () {
    applyTextStyle(text, t);
    animatePreview(text, t);
});

// Mouse hatne par text normal static state mein aa jaye
el.addEventListener("mouseleave", function () {
    stopCardAnimation();
});        var actions=document.createElement("div");actions.className="cc-card-actions";
        var star=document.createElement("button");star.type="button";
        star.className="cc-card-action"+(favorites[id]?" is-favorite":"");
        star.textContent=favorites[id]?"★":"☆";star.title=favorites[id]?"Remove from Favorites":"Add to Favorites";
        star.setAttribute("aria-label",star.title);
        star.onclick=function(e){
            e.stopPropagation();
            if(favorites[id])delete favorites[id];else favorites[id]=true;
            saveFavorites();render(search.value);
        };
        var settings=document.createElement("button");settings.type="button";
        settings.className="cc-card-action";settings.textContent="⚙";
        settings.title="Customize template";settings.setAttribute("aria-label",settings.title);
        settings.onclick=function(e){e.stopPropagation();selectedId=id;render(search.value);openCustomizer();};
        star.ondblclick=settings.ondblclick=function(e){e.stopPropagation();};
        actions.appendChild(star);actions.appendChild(settings);
        el.appendChild(name);el.appendChild(preview);el.appendChild(actions);
        el.onclick=function(){
            selectedId=id;
            var cards=grid.querySelectorAll(".template-card");
            for(var i=0;i<cards.length;i++)cards[i].classList.toggle("selected",cards[i].dataset.id===id);
        };
        el.ondblclick=function(e){
            if(e.target&&e.target.tagName==="BUTTON")return;
            selectedId=id;goNext();
        };
        return el;
    }
    function addCard(){
        var el=document.createElement("div");
        el.className="template-card cc-add-template";
        el.title="Create a personal subtitle template";
        el.setAttribute("role","button");el.tabIndex=0;
        var icon=document.createElement("div");icon.className="cc-plus";icon.textContent="+";
        var label=document.createElement("div");label.className="cc-add-label";label.textContent="Create New Template";
        el.appendChild(icon);el.appendChild(label);
        el.onclick=createPersonalTemplate;
        el.onkeydown=function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();createPersonalTemplate();}};
        return el;
    }
    function render(query){
        query=String(query||"").toLowerCase().trim();
        grid.innerHTML="";
        var matches=[];
        for(var i=0;i<templates.length;i++){
            var t=templates[i],hay=((t.name||"")+" "+(t.id||"")).toLowerCase();
            if(!query||hay.indexOf(query)!==-1)matches.push(t);
        }
        matches.sort(function(a,b){
            var af=!!favorites[a.id||a.name],bf=!!favorites[b.id||b.name];
            return af===bf?0:(af?-1:1);
        });
        for(var k=0;k<matches.length;k++)grid.appendChild(card(matches[k]));
        grid.appendChild(addCard());
        empty.classList.toggle("hidden",matches.length>0);
    }


    /* =====================================================
       LOAD TEMPLATE FOLDER
    ===================================================== */

    function loadTemplates(query){

        CapTemplates.loadAll(
            function(list){

                templates=list||[];
                var userTemplates=personalTemplates(),found={};
                for(var u=0;u<templates.length;u++)found[templates[u].id||templates[u].name]=true;
                for(var pi=0;pi<userTemplates.length;pi++){
                    var pers=userTemplates[pi];
                    if(pers&&pers.text&&!found[pers.id||pers.name]){
                        templates.push(pers);found[pers.id||pers.name]=true;
                    }
                }
                // Persist edits without requiring write privileges under Program Files.
                for(var ti=0;ti<templates.length;ti++){
                    var identity=templates[ti].id||templates[ti].name;
                    try{
                        var stored=localStorage.getItem("capcrush:template-override:"+identity);
                        if(stored){
                            var customized=JSON.parse(stored);
                            if(customized&&customized.text)templates[ti]=customized;
                        }
                    }catch(storageError){}
                }

                // Clear previously stored secondary colors from active templates.
                for(var cleanIndex=0;cleanIndex<templates.length;cleanIndex++){
                    stripSecondaryColors(templates[cleanIndex]);
                }
                render(
                    query||
                    (
                        search
                        ?search.value
                        :""
                    )
                );
                // Re-render every template AFTER its actual bundled font loads.
                if(global.CapFonts) CapFonts.preloadTemplates(templates,function(){
                    //render(search?search.value:"");
                });
            }
        );
    }


    function getSelectedTemplate(){

        for(var i=0;i<templates.length;i++){

            var id=
                templates[i].id||
                templates[i].name;

            if(id===selectedId){
                return templates[i];
            }
        }

        return null;
    }


    /* =====================================================
       CUSTOMIZER WINDOW
    ===================================================== */

    function ensureCustomizer(){

        if(
            document.getElementById(
                "capCrushCustomizer"
            )
        ){
            return;
        }


        var style=
            document.createElement("style");

        style.textContent = `
.cc-customizer-bg {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,.78);
    z-index: 99999;
    display: flex;
    align-items: center;
    justify-content: center;
}

.cc-customizer-bg.hidden {
    display: none;
}

.cc-customizer {
    width: min(1200px, 96vw);
    height: min(700px, 90vh);
    background: #202020;
    border: 1px solid #444;
    border-radius: 12px;
    padding: 18px;
    color: white;

    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-sizing: border-box;
}

.cc-customizer h2 {
    margin: 0 0 14px;
    flex-shrink: 0;
}

.cc-custom-layout {
    display: grid;
    grid-template-columns: minmax(0, 60fr) minmax(0, 40fr);
    gap: 18px;
    flex: 1;
    min-height: 0;
}

.cc-custom-left {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    gap: 14px;
}

.cc-custom-preview {
    flex: 1;
    min-height: 0;
    background: #111;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    border-radius: 8px;
}

.cc-custom-right {
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 4px 10px 8px 2px;
    scrollbar-width: thin;
    scrollbar-color: #5a6475 #202020;
}

.cc-custom-right::-webkit-scrollbar {
    width: 7px;
}

.cc-custom-right::-webkit-scrollbar-thumb {
    background: #5a6475;
    border-radius: 8px;
}

.cc-custom-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px 12px;
}

.cc-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
}

.cc-field input {
    background: #151515;
    border: 1px solid #444;
    color: white;
    padding: 8px;
    border-radius: 5px;
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
}

.cc-field input[type="checkbox"] {
    width: 16px;
}

.cc-section {
    grid-column: 1 / -1;
    font-weight: bold;
    font-size: 15px;
    margin-top: 10px;
    padding-bottom: 5px;
    border-bottom: 1px solid #444;
}

.cc-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    flex-shrink: 0;
}

.cc-actions button {
    padding: 10px 20px;
    cursor: pointer;
}
`;


        document.head.appendChild(style);


        var modal=
            document.createElement("div");

        modal.id=
            "capCrushCustomizer";

        modal.className=
            "cc-customizer-bg hidden";


        modal.innerHTML=

    '<div class="cc-customizer">'+

        '<h2>Customize Template</h2>'+

        '<div class="cc-custom-layout">'+

            // LEFT 60% - fixed preview
            '<div class="cc-custom-left">'+

                '<div class="cc-custom-preview">'+
                    '<div id="ccCustomPreview"></div>'+
                '</div>'+

                '<div class="cc-actions">'+
                    '<button id="ccCancel">Close</button>'+
                    '<button id="ccNext">Apply</button>'+
                '</div>'+

            '</div>'+

            // RIGHT 40% - scrollable settings
            '<div class="cc-custom-right">'+

                '<div id="ccCustomFile" class="cc-custom-file"></div>'+

                '<div class="cc-custom-grid">'+

            '<div class="cc-custom-grid">'+

                '<div class="cc-section">Template</div>'+
                '<label class="cc-field"><span>Name</span><input id="ccTemplateName" type="text"></label>'+
                '<div class="cc-field"><span>Storage</span><div style="padding:9px 4px;font-size:11px;color:#a2b2cd">Changes save automatically</div></div>'+
                '<div class="cc-section">Text</div>'+

                '<label class="cc-field">'+
                    '<span>Font</span>'+
                    '<input id="ccFont" type="text" list="ccFontSuggestions">'+
                '</label>'+
		'<label class="cc-field">'+
    		'<span>Important Font Size</span>'+
    		'<input id="ccImportantSize" type="number" min="1" step="1">'+
		'</label>'+

                '<label class="cc-field">'+
                    '<span>Font Size</span>'+
                    '<input id="ccSize" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Text Color</span>'+
                    '<input id="ccColor" type="color">'+
                '</label>'+
                '<label class="cc-field">'+
                    '<span>Text Color 2 (Gradient)</span>'+
                    '<input id="ccColor2" type="color">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Important Color</span>'+
                    '<input id="ccImportantColor" type="color">'+
                '</label>'+
                '<label class="cc-field">'+
                    '<span>Important Color 2 (Gradient)</span>'+
                    '<input id="ccImportantColor2" type="color">'+
                '</label>'+
                '<label class="cc-field">'+
                    '<span>Gradient Angle (degrees)</span>'+
                    '<input id="ccGradientAngle" type="number" min="0" max="360" step="1">'+
                '</label>'+
                '<div class="cc-section">Stroke / Outline</div>'+
                '<label class="cc-field"><span><input id="ccStrokeEnabled" type="checkbox"> Enable Stroke</span></label>'+
                '<label class="cc-field"><span>Stroke Color</span><input id="ccStrokeColor" type="color"></label>'+
                '<label class="cc-field"><span>Stroke Width</span><input id="ccStrokeWidth" type="number" min="0" max="40" step="0.5"></label>'+
                '<label class="cc-field">'+
                    '<span>Tracking</span>'+
                    '<input id="ccTracking" type="number">'+
                '</label>'+


                '<div class="cc-section">Animation</div>'+

                '<label class="cc-field">'+
                    '<span>Fade Duration</span>'+
                    '<input id="ccFadeDuration" type="number" step="0.05">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Slide Duration</span>'+
                    '<input id="ccSlideDuration" type="number" step="0.05">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Slide X</span>'+
                    '<input id="ccSlideX" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Slide Y</span>'+
                    '<input id="ccSlideY" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Slide Bounce</span>'+
                    '<input id="ccSlideBounce" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Zoom</span>'+
                    '<input id="ccZoom" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Zoom Duration</span>'+
                    '<input id="ccZoomDuration" type="number" step="0.05">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Zoom Bounce</span>'+
                    '<input id="ccZoomBounce" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Blur</span>'+
                    '<input id="ccBlur" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Blur Duration</span>'+
                    '<input id="ccBlurDuration" type="number" step="0.05">'+
                '</label>'+

		'<div class="cc-section">Background</div>'+

'<label class="cc-field">'+
    '<span><input id="ccBackgroundEnabled" type="checkbox"> Enable Background</span>'+
'</label>'+

'<label class="cc-field">'+
    '<span>Background Color</span>'+
    '<input id="ccBackgroundColor" type="color" value="#000000">'+
'</label>'+

'<label class="cc-field">'+
    '<span>Background Opacity (%)</span>'+
    '<input id="ccBackgroundOpacity" type="number" min="0" max="100" step="1" value="75">'+
'</label>'+

'<label class="cc-field">'+
    '<span>Corner Radius</span>'+
    '<input id="ccBackgroundRadius" type="number" min="0" max="100" step="1" value="12">'+
'</label>'+
                '<div class="cc-section">Glow</div>'+

                '<label class="cc-field">'+
                    '<span>'+
                        '<input id="ccGlowEnabled" type="checkbox"> Enabled'+
                    '</span>'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Glow Color</span>'+
                    '<input id="ccGlowColor" type="color">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Glow Opacity</span>'+
                    '<input id="ccGlowOpacity" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Glow Size</span>'+
                    '<input id="ccGlowSize" type="number">'+
                '</label>'+


                '<div class="cc-section">Shadow</div>'+

                '<label class="cc-field">'+
                    '<span>'+
                        '<input id="ccShadowEnabled" type="checkbox"> Enabled'+
                    '</span>'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Shadow Color</span>'+
                    '<input id="ccShadowColor" type="color">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Shadow Opacity</span>'+
                    '<input id="ccShadowOpacity" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Shadow Blur</span>'+
                    '<input id="ccShadowBlur" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Shadow Distance</span>'+
                    '<input id="ccShadowDistance" type="number">'+
                '</label>'+

                '<label class="cc-field">'+
                    '<span>Shadow Angle</span>'+
                    '<input id="ccShadowAngle" type="number">'+
                '</label>'+

            '</div>'+


               '</div>'+  // cc-custom-grid

'</div>'+      // cc-custom-right

'</div>'+      // cc-custom-layout

'</div>'; 


        document.body.appendChild(modal);
        if(global.CapFonts){
            var choices=document.createElement("datalist");choices.id="ccFontSuggestions";
            CapFonts.available.forEach(function(n){var option=document.createElement("option");option.value=n;choices.appendChild(option);});
            modal.appendChild(choices);
        }

        modal.querySelector(
            "#ccCancel"
        ).onclick=
            closeCustomizer;


        modal.querySelector("#ccNext").onclick=function(){flushCustomizerSave();closeCustomizer();goNext();};


        var inputs=
            modal.querySelectorAll(
                "input"
            );


        for(var i=0;i<inputs.length;i++){

            inputs[i].oninput=
                updateCustomizer;

            inputs[i].onchange=
                updateCustomizer;
        }
    }


    function field(id){
        return document.getElementById(id);
    }


    function setField(id,value){

        var el=field(id);

        if(!el){
            return;
        }

        el.value=value;
    }


    function fillCustomizer(t){

        var tx=t.text||{};
        setField("ccTemplateName",t.name||t.id||"Template");
        field("ccCustomFile").textContent=t.__personal?
            "JSON: "+(CapStorage&&CapStorage.isCEP()?personalFolder()+"/":"Local storage / ")+(t.__fileName||t.id+".json"):
            "Bundled template · edits saved as an override";
        var stroke=t.stroke||{};
        field("ccStrokeEnabled").checked=!!stroke.enabled;
        setField("ccStrokeColor",stroke.color||"#000000");
        setField("ccStrokeWidth",stroke.width!==undefined?stroke.width:5);
        var a=t.animation||{};
        var glow=t.glow||{};
        var shadow=t.shadow||{};
	var bg = t.background || {};

field("ccBackgroundEnabled").checked = !!bg.enabled;

setField("ccBackgroundColor", bg.color || "#000000");
setField(
    "ccImportantSize",
    t.text && t.text.importantFontSize != null
        ? t.text.importantFontSize
        : (t.text && t.text.size) || 100
);

setField(
    "ccBackgroundOpacity",
    bg.opacity !== undefined ? bg.opacity : 75
);

setField(
    "ccBackgroundRadius",
    bg.cornerRadius !== undefined ? bg.cornerRadius : 12
);

        setField(
            "ccFont",
            tx.font||"Arial"
        );

        setField(
            "ccSize",
            tx.size||100
        );

        setField(
            "ccColor",
            tx.color||"#FFFFFF"
        );
        setField("ccColor2",tx.color2||t.color2||tx.color||"#FFFFFF");
        setField("ccGradientAngle",tx.gradientAngle!==undefined?tx.gradientAngle:90);

        setField(
            "ccImportantColor",
            t.importantColor||
            t.highlightColor||
            tx.highlightColor||
            "#FFD400"
        );
        setField("ccImportantColor2",t.importantColor2||t.impColor2||
            t.importantColor||t.highlightColor||tx.highlightColor||"#FFD400");

        setField(
            "ccTracking",
            tx.tracking||0
        );


        setField(
            "ccFadeDuration",
            a.fadeDuration||0
        );

        setField(
            "ccSlideDuration",
            a.slideDuration||0
        );

        setField(
            "ccSlideX",
            a.slideX||0
        );

        setField(
            "ccSlideY",
            a.slideY||0
        );

        setField(
            "ccSlideBounce",
            a.slideBounce||0
        );

        setField(
            "ccZoom",
            a.zoom||0
        );

        setField(
            "ccZoomDuration",
            a.zoomDuration||0
        );

        setField(
            "ccZoomBounce",
            a.zoomBounce||0
        );

        setField(
            "ccBlur",
            a.blur||0
        );

        setField(
            "ccBlurDuration",
            a.blurDuration||0
        );


        field("ccGlowEnabled").checked=
            !!glow.enabled;

        setField(
            "ccGlowColor",
            glow.color||"#FFFFFF"
        );

        setField(
            "ccGlowOpacity",
            glow.opacity||0
        );

        setField(
            "ccGlowSize",
            glow.size||0
        );


        field("ccShadowEnabled").checked=
            !!shadow.enabled;
	setField(
    "ccImportantSize",
    t.importantFontSize !== undefined
        ? t.importantFontSize
        : (t.text && t.text.size) || 100
);
        setField(
            "ccShadowColor",
            shadow.color||"#000000"
        );

        setField(
            "ccShadowOpacity",
            shadow.opacity||0
        );

        setField(
            "ccShadowBlur",
            shadow.blur||0
        );

        setField(
            "ccShadowDistance",
            shadow.distance||0
        );

        setField(
            "ccShadowAngle",
            shadow.angle||0
        );
    }


    function readCustomizer(){

        if(!customDraft){
            return;
        }


        customDraft.name=field("ccTemplateName").value||customDraft.name;
        if(!customDraft.text){
            customDraft.text={};
        }

        if(!customDraft.animation){
            customDraft.animation={};
        }

        if(!customDraft.glow){
            customDraft.glow={};
        }

        if(!customDraft.shadow){
            customDraft.shadow={};
        }
	customDraft.importantFontSize = Math.max(
    1,
    num(
        field("ccImportantSize").value,
        customDraft.text.size
    )
);

        customDraft.text.font=
            field("ccFont").value||
            "Arial";

        customDraft.text.size=
            num(
                field("ccSize").value,
                100
            );

	customDraft.text.importantFontSize = Math.max(
    1,
    num(
        field("ccImportantSize").value,
        customDraft.text.size
    )
);
        customDraft.text.color=
            field("ccColor").value;
        customDraft.text.color2=field("ccColor2").value;
        customDraft.text.gradientAngle=Math.max(0,Math.min(360,
            num(field("ccGradientAngle").value,90)));

        customDraft.text.tracking=
            num(
                field("ccTracking").value,
                0
            );


        customDraft.importantColor=field("ccImportantColor").value;
        customDraft.importantColor2=field("ccImportantColor2").value;
        stripSecondaryColors(customDraft);
        customDraft.stroke={
            enabled:field("ccStrokeEnabled").checked,
            color:field("ccStrokeColor").value,
            width:Math.max(0,num(field("ccStrokeWidth").value,5))
        };


        var a=customDraft.animation;

        a.fadeDuration=
            num(field("ccFadeDuration").value,0);

        a.slideDuration=
            num(field("ccSlideDuration").value,0);

        a.slideX=
            num(field("ccSlideX").value,0);

        a.slideY=
            num(field("ccSlideY").value,0);

        a.slideBounce=
            num(field("ccSlideBounce").value,0);

        a.zoom=
            num(field("ccZoom").value,0);

        a.zoomDuration=
            num(field("ccZoomDuration").value,0);

        a.zoomBounce=
            num(field("ccZoomBounce").value,0);

        a.blur=
            num(field("ccBlur").value,0);

        a.blurDuration=
            num(field("ccBlurDuration").value,0);


        var glow=customDraft.glow;

        glow.enabled=
            field("ccGlowEnabled").checked;

        glow.color=
            field("ccGlowColor").value;

        glow.opacity=
            num(field("ccGlowOpacity").value,0);

        glow.size=
            num(field("ccGlowSize").value,0);
	customDraft.background = {
    enabled: field("ccBackgroundEnabled").checked,

    color: field("ccBackgroundColor").value,

    opacity: Math.max(
        0,
        Math.min(100, num(field("ccBackgroundOpacity").value, 75))
    ),

    cornerRadius: Math.max(
        0,
        Math.min(100, num(field("ccBackgroundRadius").value, 12))
    )
};

        var shadow=customDraft.shadow;

        shadow.enabled=
            field("ccShadowEnabled").checked;

        shadow.color=
            field("ccShadowColor").value;

        shadow.opacity=
            num(field("ccShadowOpacity").value,0);

        shadow.blur=
            num(field("ccShadowBlur").value,0);

        shadow.distance=
            num(field("ccShadowDistance").value,0);

        shadow.angle=
            num(field("ccShadowAngle").value,0);
    }


    function updateCustomizer(){

        if(!customDraft){
            return;
        }

        var prevText=customDraft.text||{};
        var oldNormal=prevText.color||"#FFFFFF";
        var oldNormal2=prevText.color2||customDraft.color2||oldNormal;
        if(String(oldNormal).toLowerCase()===String(oldNormal2).toLowerCase()&&
           field("ccColor").value.toLowerCase()!==String(oldNormal).toLowerCase()){
            setField("ccColor2",field("ccColor").value);
        }
        var oldImportant=customDraft.importantColor||customDraft.highlightColor||prevText.highlightColor||"#FFD400";
        var oldImportant2=customDraft.importantColor2||customDraft.impColor2||oldImportant;
        if(String(oldImportant).toLowerCase()===String(oldImportant2).toLowerCase()&&
           field("ccImportantColor").value.toLowerCase()!==String(oldImportant).toLowerCase()){
            setField("ccImportantColor2",field("ccImportantColor").value);
        }

        readCustomizer();
        if(global.CapFonts&&customDraft&&customDraft.text){
            var font=customDraft.text.font;
            if(!CapFonts.isLoaded(font)) CapFonts.whenReady(font,function(){if(customDraft) updateCustomizer();});
        }

        var preview=
            field("ccCustomPreview");

        applyTextStyle(
            preview,
            customDraft
        );

       animatePreview(preview, customDraft);
        scheduleCustomizerSave();
    }


    function openCustomizer(){

        var selected=
            getSelectedTemplate();

        if(!selected){

            alert(
                "Pehle koi template select karo."
            );

            return;
        }


        ensureCustomizer();


        customDraft=
            cloneObject(selected);


        fillCustomizer(
            customDraft
        );


        field(
            "capCrushCustomizer"
        ).classList.remove(
            "hidden"
        );


        updateCustomizer();
    }


    function closeCustomizer(){

        if(customDraft)flushCustomizerSave();
        field(
            "capCrushCustomizer"
        ).classList.add(
            "hidden"
        );

        customDraft=null;
    }


    /* =====================================================
       INIT
    ===================================================== */

    function init(){

        ensurePreviewCSS();
        ensureCustomizer();
        loadFavorites();
       


        grid=
            document.getElementById(
                "templateGrid"
            );

        search=
            document.getElementById(
                "templateSearch"
            );

        nextBtn=
            document.getElementById(
                "templateNextBtn"
            );

        empty=
            document.getElementById(
                "templateEmpty"
            );


        /*
            Disk se actual templates load honge
        */
        loadTemplates("");


        document.getElementById(
            "templateSearchBtn"
        ).onclick=function(){

            /*
                search press karne par folder bhi
                dubara scan hoga
            */
            loadTemplates(
                search.value
            );
        };


        search.oninput=function(){

            render(
                search.value
            );
        };


        var oldCustomize=document.getElementById("customizeBtn");
        if(oldCustomize)oldCustomize.style.display="none";
        // Navigation is by double-clicking a card or via Settings -> Next.
        nextBtn.style.display="none";


        nextBtn.onclick=goNext;
	// Temporary MOGRT properties inspection
  }


    global.Page1={

        init:init,

        /*
            page1 dobara open hogi to
            folder dobara scan hoga
        */
        refresh:function(){

            loadTemplates(
                search
                ?search.value
                :""
            );
        }
    };

})(window);