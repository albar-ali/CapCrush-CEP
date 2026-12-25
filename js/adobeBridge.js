(function(global){
    var TRANSCRIBE_API_URL = "https://capcrush.duckdns.org/transcribe";
    var LICENSE_FILE = "capcrush-license.json";
    const {spawn} = require("child_process");
    const path = require("path");

    function available(){ return !!global.__adobe_cep__; }
    function evalScript(script, callback){
        if(!available()) { if(callback) callback("__NO_CEP__"); return; }
        global.__adobe_cep__.evalScript(script, function(result){ if(callback) callback(result); });
    }
    function call(name, args, callback){
        args = args || [];
        var encoded = [];
        for(var i=0; i<args.length; i++) encoded.push(JSON.stringify(args[i]));
        evalScript(name + "(" + encoded.join(",") + ")", callback);
    }
    function parseResult(result){
        if(result === "__NO_CEP__") return {ok:false, error:"CEP host not available"};
        try { return JSON.parse(result); }
        catch(e){ return {ok:false, error:String(result || "Invalid host response")}; }
    }
    function getSequenceInfo(callback){
        if(!available()) {
            callback({ok:true,browserMode:true,name:"Browser Preview",duration:30,width:1920,height:1080});
            return;
        }
        call("capCrushGetSequenceInfo", [], function(r){ callback(parseResult(r)); });
    }
    function getActiveMedia(callback){
        if(!available()) {
            callback({ok:false,browserMode:true,error:"Open inside Premiere CEP to read V1 / A1 media."});
            return;
        }
        call("capCrushGetActiveMedia", [], function(r){ callback(parseResult(r)); });
    }
    function sendFinalJSONFile(path, callback){
        if(!available()) { if(callback) callback({ok:false,error:"CEP host not available"}); return; }
        call("capCrushReceiveFinalJSONFile", [path], function(r){ if(callback) callback(parseResult(r)); });
    }
       function dataDir(){
        try{
            if(global.CapStorage && CapStorage.userDataDir) return CapStorage.userDataDir();
        }catch(e){}
        try{
            if(global.CSInterface && global.SystemPath){
                var p = new CSInterface().getSystemPath(SystemPath.USER_DATA);
                return decodeURIComponent(String(p).replace(/^file:\/\/\//,"")) + "/CapCrush";
            }
        }catch(e){}
        return "";
    }

    // FastAPI requires multipart/form-data: 'audio' (file) and 'language' (text).
    // Streams directly from disk; does not load an entire video into memory.
    // Requires CEP Node.js integration to be enabled.
function readLicenseFile(){
    var empty = { key: null, mac_address: null };

    try {
        if (typeof require === "function") {
            var fs = require("fs");
            var path = require("path");
            var f = path.join(dataDir(), LICENSE_FILE);

            if (fs.existsSync(f)) {
                var k = JSON.parse(fs.readFileSync(f, "utf8"));

                return {
                    key: k.key || null,
                    mac_address: k.mac_address || null
                };
            }
        }
    } catch(e) {
        console.warn("[CapCrush] license read failed", e);
    }

    return empty;
}
function requestTranscription(audioPath, language, brollOptions, callback) {
    if (typeof brollOptions === "function") {
        callback = brollOptions;
        brollOptions = {};
    }

    brollOptions = brollOptions || {};
    var done = false;
    

    function finish(data) {
        if (done) return;
        done = true;
        if (typeof callback === "function") callback(data);
    }

    try {
        if (typeof require !== "function")
            throw new Error("CEP Node.js integration is disabled.");

        var fs = require("fs");
        var path = require("path");
        var url = require("url");
        var http = require("http");
        var https = require("https");

        var file = String(audioPath || "");

        if (/^file:/i.test(file)) {
            file = url.fileURLToPath
                ? url.fileURLToPath(file)
                : decodeURIComponent(file.replace(/^file:\/\/\/?/i, ""));
        }

        var stat = fs.statSync(file);

        if (!stat.isFile()) throw new Error("Invalid media file: " + file);
        var license = readLicenseFile();
        //alert(JSON.stringify(license, null, 2));
        if (!license.key) {
            throw new Error("License key not found. Please activate CapCrush.");
        }

        var boundary = "----CapCrush" + Date.now().toString(16);
        var fields = {
            language: language || "ur",
            broll_enabled: brollOptions.enabled ? "true" : "false",
            broll_mode: brollOptions.mode || "image",

            broll_style: brollOptions.broll_style || "all",
            broll_lightning:brollOptions.broll_lightning,
            total_brolls:brollOptions.total_broll,
            orientation: brollOptions.orientation || "",
            key:license.key
        };
        

        var header = "";

        Object.keys(fields).forEach(function(key) {
            header += "--" + boundary + "\r\n" +
                'Content-Disposition: form-data; name="' + key + '"\r\n\r\n' +
                fields[key] + "\r\n";
        });

        header += "--" + boundary + "\r\n" +
            'Content-Disposition: form-data; name="audio"; filename="' +
            path.basename(file).replace(/["\r\n]/g, "_") +
            '"\r\nContent-Type: application/octet-stream\r\n\r\n';

        var head = Buffer.from(header, "utf8");
        var foot = Buffer.from("\r\n--" + boundary + "--\r\n", "utf8");
        var api = url.parse(TRANSCRIBE_API_URL);
        var transport = api.protocol === "https:" ? https : http;

        console.log("[CapCrush] Transcribing:", file, fields);

        var req = transport.request({
            hostname: api.hostname,
            port: api.port || (api.protocol === "https:" ? 443 : 80),
            path: api.path,
            method: "POST",
            headers: {
                "Content-Type": "multipart/form-data; boundary=" + boundary,
                "Content-Length": head.length + stat.size + foot.length
            }
        }, function(res) {
            var chunks = [];

            res.on("data", function(chunk) {
                chunks.push(chunk);
            });

            res.on("error", function(err) {
                finish({ ok: false, error: err.message });
            });

            res.on("end", function() {
                try {
                    var data = JSON.parse(Buffer.concat(chunks).toString("utf8"));

                    if (res.statusCode < 200 || res.statusCode >= 300) {
                        return finish({
                            ok: false,
                            error: "HTTP " + res.statusCode + ": " +
                                JSON.stringify(data.detail || data)
                        });
                    }

                    if (Array.isArray(data))
                        data = { ok: true, captions: data };

                    if (data.ok == null) data.ok = !!data.captions;
                    finish(data);

                } catch (err) {
                    finish({ ok: false, error: "Invalid API response: " + err.message });
                }
            });
        });

        req.on("error", function(err) {
            finish({ ok: false, error: "Upload failed: " + err.message });
        });

        req.write(head);

        var stream = fs.createReadStream(file);

        stream.on("error", function(err) {
            finish({ ok: false, error: "File read failed: " + err.message });
            req.destroy();
        });

        stream.on("end", function() {
            req.end(foot);
        });

        stream.pipe(req, { end: false });

    } catch (err) {
        finish({ ok: false, error: err.message });
    }
}


    // Unlike the transcription endpoint, preview converts local Premiere media
    // to browser-compatible WAV (audio) / VP8 WebM (video) through FastAPI.
    // This avoids unsupported H.264/HEVC and blocked file:/// loads in CEP.
    var PREVIEW_API_ORIGIN = "https://capcrush.duckdns.org";
    var previewCache = {};
    
function preparePreview(media, options, callback) {
    try {
        // 1. Payload tayyar karein (bilkul wahi format jo Python script ko chahiye)
        const payload = {
            videoPath: media.videoPath || "",
            audioPath: media.audioPath || "",
            audioClips: media.audioClips || [],
            videoClips: media.videoClips || [],
            needAudio: options && options.audio !== undefined ? Boolean(options.audio) : true,
            needVideo: options && options.video !== undefined ? Boolean(options.video) : false
        };

        // 2. Python script ka exact path (CEP extension folder ke andar)
        // Agar script 'python/' sub-folder mein hai to: path.join(__dirname, "python", "capcrush_local_preview.py")
   var extRoot = window.__adobe_cep__ 
    ? window.__adobe_cep__.getSystemPath("extension") 
    : __dirname;

    // File URI (file:///) ko clean local Windows path mein badalne ke liye:
    extRoot = decodeURIComponent(String(extRoot).replace(/^file:\/\/\/?/i, ""));

    var scriptPath = path.join(extRoot, "js", "fscript.py");
        // Windows par 'python', Mac/Linux par 'python3'
        const pyCmd = process.platform === "win32" ? "python" : "python3";

        // 3. Local Python script spawn karein
        const pyProcess = spawn(pyCmd, [scriptPath]);

        let stdoutData = "";
        let stderrData = "";

        pyProcess.stdout.on("data", function(chunk) {
            stdoutData += chunk.toString();
        });

        pyProcess.stderr.on("data", function(chunk) {
            stderrData += chunk.toString();
        });

        pyProcess.on("error", function(err) {
            callback({
                ok: false,
                error: "Python start nahi ho saka: " + err.message
            });
        });

        pyProcess.on("close", function(code) {
            try {
                const result = JSON.parse(stdoutData.trim());
                if (code === 0 && result.ok) {
                    // result mein { ok: true, audioUrl: "file:///...", videoUrl: "file:///..." } hoga
                    callback(result);
                } else {
                    callback({
                        ok: false,
                        error: result.error || stderrData || ("Preview failed (Exit code " + code + ")")
                    });
                }
            } catch (parseErr) {
                callback({
                    ok: false,
                    error: "Invalid Python output: " + (stderrData || stdoutData)
                });
            }
        });

        // 4. Data ko stdin ke zariye Python ko bhejein
        pyProcess.stdin.write(JSON.stringify(payload));
        pyProcess.stdin.end();

    } catch (err) {
        callback({ ok: false, error: err.message });
    }
}
    global.AdobeBridge = {
        available:available,
        getSequenceInfo:getSequenceInfo,
        getActiveMedia:getActiveMedia,
        sendFinalJSONFile:sendFinalJSONFile,
        requestTranscription:requestTranscription,
        preparePreview:preparePreview
    };
})(window);
