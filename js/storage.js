(function(global){
    function cepAvailable(){return !!(global.__adobe_cep__&&global.cep&&global.cep.fs);}
    function cleanPath(value){
        if(!value) return "";
        value=decodeURI(value);
        value=value.replace(/^file:\/\/\//i,"");
        value=value.replace(/^file:\/\//i,"");
        return value;
    }
    function userDataDir(){
        if(!cepAvailable()) return "";
        try{return cleanPath(global.__adobe_cep__.getSystemPath("userData"))+"/CapCrush";}catch(e){return "";}
    }
    function ensureDir(){
        var dir=userDataDir();
        if(dir&&global.cep.fs.makedir) global.cep.fs.makedir(dir);
        return dir;
    }
    function writeJSON(name,data){
        var json=JSON.stringify(data,null,2);
        try{localStorage.setItem("capcrush:"+name,json);}catch(e){}
        if(cepAvailable()){
            var dir=ensureDir();
            if(dir){
                var path=dir+"/"+name;
                var result=global.cep.fs.writeFile(path,json);
                return {ok:!result.err,path:path,error:result.err||0};
            }
        }
        return {ok:true,path:"localStorage://"+name,error:0};
    }
    function downloadJSON(name,data){
        var blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
        var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href);},1000);
    }
    global.CapStorage={isCEP:cepAvailable,userDataDir:userDataDir,writeJSON:writeJSON,downloadJSON:downloadJSON};
})(window);
