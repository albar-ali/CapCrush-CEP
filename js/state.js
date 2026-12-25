(function(global){
    var state={version:"1.1.0",template:null,captions:[],mode:"line",sequence:{name:"",duration:30,width:1920,height:1080,videoPath:"",audioPath:"",videoStart:0,videoIn:0,videoEnd:0,audioStart:0,audioIn:0,audioEnd:0},selectedCaptionId:null,updatedAt:null};
    function clone(v){return JSON.parse(JSON.stringify(v));}
    function id(){return "cap_"+Date.now()+"_"+Math.floor(Math.random()*100000);}
    function num(v){v=parseFloat(v);return isFinite(v)?Math.max(0,v):0;}
    function normalizeCaption(raw){var start=num(raw.start),end=num(raw.end);if(end<=start) end=start+2;return {id:raw.id||id(),text:String(raw.text||""),important:!!raw.important,start:start,end:end,position:raw.position?clone(raw.position):{x:.5,y:.82},style:raw.style?clone(raw.style):undefined,wordEdits:raw.wordEdits?clone(raw.wordEdits):{},words:raw.words||[]};}
    function rebuildWords(c){var words=String(c.text||"").trim().split(/\s+/).filter(Boolean);c.words=[];for(var i=0;i<words.length;i++){var start=c.start+(i*.2);if(start>=c.end) start=Math.max(c.start,c.end-.02);c.words.push({id:c.id+"_w"+i,text:words[i],start:start,end:c.end,important:c.important,wordIndex:i});}return c.words;}
    function touch(){state.updatedAt=new Date().toISOString();}
    global.CapState={
        get:function(){return state;},snapshot:function(){touch();return clone(state);},setTemplate:function(t){state.template=clone(t);touch();},
        addCaptions:function(items){for(var i=0;i<items.length;i++){var c=normalizeCaption(items[i]);rebuildWords(c);state.captions.push(c);}touch();},
        replaceCaptions:function(items){state.captions=[];this.addCaptions(items);},
        insertCaptionAt:function(index,raw){var c=normalizeCaption(raw);rebuildWords(c);state.captions.splice(Math.max(0,Math.min(state.captions.length,index)),0,c);touch();return c;},
        shiftCaptionsFrom:function(index,seconds){seconds=Math.max(0,Number(seconds)||0);for(var i=index;i<state.captions.length;i++){var c=state.captions[i];c.start+=seconds;c.end+=seconds;rebuildWords(c);}touch();},
        splitCaption:function(idValue){
            for(var i=0;i<state.captions.length;i++){
                var c=state.captions[i];if(c.id!==idValue) continue;
                var midpoint=(c.start+c.end)/2,words=String(c.text||'').trim().split(/\s+/).filter(Boolean);
                var cut=Math.ceil(words.length/2),before=words.slice(0,cut).join(' '),after=words.slice(cut).join(' ');
                var leftEdits={},rightEdits={},edits=c.wordEdits||{},k,n;
                for(k in edits) if(Object.prototype.hasOwnProperty.call(edits,k)){
                    n=parseInt(k,10);if(!isFinite(n))continue;
                    if(n<cut)leftEdits[String(n)]=clone(edits[k]);else rightEdits[String(n-cut)]=clone(edits[k]);
                }
                var second=normalizeCaption({text:after,start:midpoint,end:c.end,important:c.important,position:c.position,style:c.style,wordEdits:rightEdits});
                c.text=before;c.end=midpoint;c.wordEdits=leftEdits;rebuildWords(c);rebuildWords(second);
                state.captions.splice(i+1,0,second);touch();return {first:c,second:second};
            }
            return null;
        },
        updateCaption:function(idValue,patch){for(var i=0;i<state.captions.length;i++) if(state.captions[i].id===idValue){var c=state.captions[i],k;for(k in patch) if(Object.prototype.hasOwnProperty.call(patch,k)) c[k]=patch[k];c.start=num(c.start);c.end=Math.max(c.start+.02,num(c.end));rebuildWords(c);touch();return c;}return null;},
        removeCaption:function(idValue){state.captions=state.captions.filter(function(c){return c.id!==idValue;});touch();},
        setMode:function(mode){state.mode=mode==="word"?"word":"line";for(var i=0;i<state.captions.length;i++) rebuildWords(state.captions[i]);touch();},
        setSequence:function(data){data=data||{};var s=state.sequence,k;for(k in s) if(Object.prototype.hasOwnProperty.call(data,k)&&data[k]!==undefined&&data[k]!==null) s[k]=data[k];s.duration=parseFloat(s.duration)||30;s.width=parseInt(s.width,10)||1920;s.height=parseInt(s.height,10)||1080;touch();},
        setSelectedCaption:function(idValue){state.selectedCaptionId=idValue;},rebuildWords:rebuildWords
    };
})(window);
