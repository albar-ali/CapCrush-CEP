(function(global){

    function cleanExtensionPath(path){

        path=String(path||"");

        try{
            path=decodeURI(path);
        }catch(e){}


        /*
            file:///C:/folder
            ↓
            C:/folder
        */
        path=
            path.replace(
                /^file:\/\/\//i,
                ""
            );  


        /*
            /C:/folder
            ↓
            C:/folder
        */
        if(
            /^\/[A-Za-z]:/.test(path)
        ){
            path=
                path.substring(1);
        }


        return path.replace(
            /\\/g,
            "/"
        );
    }


    function joinPath(a,b){

        return (
            String(a)
            .replace(/[\/\\]+$/,"")
            +
            "/"
            +
            String(b)
            .replace(/^[\/\\]+/,"")
        );
    }


    function extensionPath(){

        try{

            return cleanExtensionPath(
                window.__adobe_cep__
                    .getSystemPath(
                        "extension"
                    )
            );

        }catch(e){

            console.error(
                "Could not get extension path:",
                e
            );

            return "";
        }
    }


    function addTemplate(
        list,
        data,
        fileName,
        index
    ){

        if(!data){
            return;
        }


        if(!data.id){

            data.id=
                fileName
                .replace(/\.json$/i,"")
                +
                (
                    index!==undefined
                    ?"-"+index
                    :""
                );
        }


        if(!data.name){

            data.name=
                fileName
                .replace(/\.json$/i,"");
        }


        data.__fileName=
            fileName;


        list.push(
            data
        );
    }


    function loadAll(callback){

        var root=
            extensionPath();


        if(!root){

            callback([]);
            return;
        }


        var folder=
            joinPath(
                root,
                "templates"
            );


        console.log(
            "[CapTemplates] Scanning:",
            folder
        );


        var result=
            window.cep.fs.readdir(
                folder
            );


        if(
            !result||
            result.err!==0
        ){

            console.error(
                "[CapTemplates] Could not read folder:",
                folder,
                result
            );

            callback([]);

            return;
        }


        var files=
            result.data||[];

        var templates=[];


        for(var i=0;i<files.length;i++){

            var fileName=
                files[i];


            /*
                Sirf JSON templates
            */
            if(
                !/\.json$/i.test(
                    fileName
                )
            ){
                continue;
            }


            var fullPath=
                joinPath(
                    folder,
                    fileName
                );


            var read=
                window.cep.fs.readFile(
                    fullPath
                );


            if(
                !read||
                read.err!==0
            ){

                console.error(
                    "[CapTemplates] Read failed:",
                    fileName
                );

                continue;
            }


            try{

                var json=
                    JSON.parse(
                        read.data
                    );


                /*
                    Ek file mein array ho
                    tab bhi support
                */
                if(
                    Object.prototype
                        .toString
                        .call(json)
                    ==="[object Array]"
                ){

                    for(
                        var j=0;
                        j<json.length;
                        j++
                    ){

                        addTemplate(
                            templates,
                            json[j],
                            fileName,
                            j
                        );
                    }

                }else{

                    addTemplate(
                        templates,
                        json,
                        fileName
                    );
                }


            }catch(error){

                console.error(
                    "[CapTemplates] Invalid JSON:",
                    fileName,
                    error
                );
            }
        }


        templates.sort(
            function(a,b){

                return String(
                    a.name||a.id||""
                ).localeCompare(
                    String(
                        b.name||b.id||""
                    )
                );
            }
        );


        console.log(
            "[CapTemplates] Loaded:",
            templates.length
        );


        callback(
            templates
        );
    }


    global.CapTemplates={
        loadAll:loadAll
    };

})(window);