/* =========================================================================
   CapCrush license gate + credits
   - key + mac are kept in a FILE (CEP userData folder), not cookies/localStorage
   - gate is shown BEFORE Page 1; Page 1 only becomes usable after /api/valid -> success:true
   - Page 2 shows a live "Total credits" label (polls every second)
   ========================================================================= */
(function(global){

    // ---- CHANGE THIS to your FastAPI server ----
    var API_BASE = "https://capcrush.duckdns.org";
    var LICENSE_FILE = "capcrush-license.json";
    var REVALIDATE_ON_LAUNCH = true;   // stored key is re-checked each launch (set false to trust the file)
    var CREDIT_POLL_MS = 60000;

    var state = { key: null, mac: null, ok: false };
    var gate, creditTimer = null, creditBusy = false;

    /* ---------- file helpers (CEP) ---------- */
    function fsAvailable(){ return !!(global.cep && global.cep.fs); }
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
    function readLicenseFile(){
        var empty = { key: null, mac_address: null };
        try{
            if(fsAvailable()){
                var r = global.cep.fs.readFile(dataDir() + "/" + LICENSE_FILE);
                if(r && r.err === 0){
                    var j = JSON.parse(r.data);
                    return { key: j.key || null, mac_address: j.mac_address || null };
                }
            }else if(typeof require === "function"){
                var fs = require("fs"), path = require("path");
                var f = path.join(dataDir(), LICENSE_FILE);
                if(fs.existsSync(f)){
                    var k = JSON.parse(fs.readFileSync(f, "utf8"));
                    return { key: k.key || null, mac_address: k.mac_address || null };
                }
            }
        }catch(e){ console.warn("[CapCrush] license read failed", e); }
        return empty;
    }
    function writeLicenseFile(obj){
        var text = JSON.stringify(obj, null, 2);
        try{
            var dir = dataDir();
            if(fsAvailable()){
                global.cep.fs.makedir(dir);
                var r = global.cep.fs.writeFile(dir + "/" + LICENSE_FILE, text);
                return !!(r && r.err === 0);
            }else if(typeof require === "function"){
                var fs = require("fs"), path = require("path");
                fs.mkdirSync(dir, { recursive: true });
                fs.writeFileSync(path.join(dir, LICENSE_FILE), text, "utf8");
                return true;
            }
        }catch(e){ console.warn("[CapCrush] license write failed", e); }
        return false;
    }

    /* ---------- MAC address ---------- */
    function detectMac(){
        try{
            if(typeof require === "function"){
                var nets = require("os").networkInterfaces(), names = Object.keys(nets);
                for(var i = 0; i < names.length; i++){
                    var list = nets[names[i]] || [];
                    for(var j = 0; j < list.length; j++){
                        var n = list[j];
                        if(!n.internal && n.mac && n.mac !== "00:00:00:00:00:00") return n.mac.toUpperCase();
                    }
                }
            }
        }catch(e){ console.warn("[CapCrush] MAC detect failed", e); }
        return null;
    }

    /* ---------- API ---------- */
    function postJSON(url, body){
        return fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        }).then(function(res){
            return res.json().catch(function(){ return {}; }).then(function(data){
                data.__status = res.status;
                return data;
            });
        });
    }
    function validate(key, mac){
        return postJSON(API_BASE + "/api/valid", { key: key, mac_address: mac }).then(function(d){
            if(d && d.success === true) return { ok: true, data: d };
            
            var msg = (d && (d.message || d.detail)) || "Invalid key.";
            alert(msg);
            if(typeof msg !== "string") msg = "Invalid key.";
            return { ok: false, error: msg };
        });
    }

    /* ---------- gate UI ---------- */
    function buildGate(){
        if(gate) return gate;
        gate = document.createElement("div");
        gate.id = "ccLicenseGate";
        gate.innerHTML =
            '<div class="cc-lic-card">' +
              '<h2>Activate CapCrush</h2>' +
              '<p>Enter your CapCrush key to continue.</p>' +
              '<label for="ccLicKey">Enter your CapCrush key</label>' +
              '<input id="ccLicKey" type="text" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX">' +
              '<div id="ccLicMsg" class="cc-lic-msg"></div>' +
              '<div class="cc-lic-row"><button id="ccLicNext" class="btn primary" type="button">Next</button></div>' +
            '</div>';
        document.body.appendChild(gate);
        var input = gate.querySelector("#ccLicKey"), btn = gate.querySelector("#ccLicNext");
        btn.onclick = submitKey;
        input.onkeydown = function(e){ if(e.key === "Enter") submitKey(); };
        return gate;
    }
    function msg(text, kind){
        var m = document.getElementById("ccLicMsg");
        if(!m) return;
        m.textContent = text || "";
        m.className = "cc-lic-msg" + (kind ? " " + kind : "");
    }
    function showGate(prefill, message){
        buildGate();
        gate.classList.remove("hidden");
        var input = gate.querySelector("#ccLicKey");
        input.value = prefill || "";
        msg(message || "", message ? "err" : "");
        setTimeout(function(){ input.focus(); }, 30);
    }
    function openApp(){
        state.ok = true;
        if(gate) gate.classList.add("hidden");
        startCreditPolling();
        document.dispatchEvent(new CustomEvent("capcrush:licensed"));
    }

    function submitKey(){
        var input = document.getElementById("ccLicKey"), btn = document.getElementById("ccLicNext");
        var key = String(input.value || "").replace(/^\s+|\s+$/g, "");
        if(!key){ msg("Please enter your key.", "err"); return; }
        var mac = state.mac || detectMac();
        if(!mac){ msg("Could not read this device's MAC address.", "err"); return; }
        btn.disabled = true; msg("Checking key...");
        validate(key, mac).then(function(r){
            btn.disabled = false;
            if(!r.ok){ msg(r.error, "err"); return; }
            state.key = key; state.mac = mac;
            if(!writeLicenseFile({ key: key, mac_address: mac })){
                console.warn("[CapCrush] key accepted but could not be saved to file");
            }
            msg("Key accepted.", "ok");
            openApp();
        }).catch(function(err){
            btn.disabled = false;
            msg("Cannot reach server. Check your internet and try again.", "err");
            console.warn("[CapCrush] validate failed", err);
        });
    }

    /* ---------- boot: runs before Page 1 is usable ---------- */
    function boot(){
        state.mac = detectMac();
        var saved = readLicenseFile();
        if(saved.key && saved.mac_address && !state.mac) state.mac = saved.mac_address;
        if(!saved.key){
            showGate("");            // key null -> show input first
            return;
        }
        if(!REVALIDATE_ON_LAUNCH){
            state.key = saved.key; openApp(); return;
        }
        buildGate(); gate.classList.remove("hidden"); msg("Checking license...");
        validate(saved.key, state.mac || saved.mac_address).then(function(r){
            if(r.ok){ state.key = saved.key; state.mac = state.mac || saved.mac_address; openApp(); }
            else showGate(saved.key, r.error);
        }).catch(function(){
            showGate(saved.key, "Cannot reach server. Check your internet and press Next to retry.");
        });
    }

    /* ---------- credits label (Page 2) ---------- */
    function mountCreditsLabel(){
        var host = document.getElementById("tabAi");
        if(!host || document.getElementById("ccCredits")) return;
        var el = document.createElement("div");
        el.id = "ccCredits"; el.className = "cc-credits";
        el.innerHTML = '<span class="cc-dot"></span><span>Total credits:</span><b id="ccCreditsValue">--</b>';
        host.insertBefore(el, host.firstChild);
        if(state.ok) refreshCredits();
    }
    function setCredits(value, failed){
        var el = document.getElementById("ccCredits"), v = document.getElementById("ccCreditsValue");
        if(!el || !v) return;
        el.classList.toggle("err", !!failed);
        if(value !== null && value !== undefined){
            v.textContent = value;
            el.classList.toggle("low", Number(value) <= 5);
        }
    }
    function refreshCredits(){
        if(!state.ok || creditBusy) return;
        creditBusy = true;
        var url = API_BASE + "/pluggin/get-total-credits?key=" + encodeURIComponent(state.key || "") +
                  "&mac_address=" + encodeURIComponent(state.mac || "");
        fetch(url).then(function(r){ return r.json(); }).then(function(d){
            creditBusy = false;
            if(d && d.success) setCredits(d.total_credits, false); else setCredits(null, true);
        }).catch(function(){ creditBusy = false; setCredits(null, true); });
    }
    function startCreditPolling(){
        if(creditTimer) return;
        refreshCredits();
        creditTimer = setInterval(function(){
            // only poll while the credits label exists and the window is visible
            if(document.hidden || !document.getElementById("ccCredits")) return;
            refreshCredits();
        }, CREDIT_POLL_MS);
    }

    /* ---------- optional: auto-add key to /transcribe multipart requests ----------
       The clean way is to append "key" yourself where the FormData is built
       (see adobeBridge.requestTranscription). This hook is a fallback so the key is
       sent even if you forget; it never overrides a key that is already there.     */
    function attachToTranscribe(){
        function decorate(fd){
            try{
                if(fd && typeof fd.has === "function" && !fd.has("key")){
                    fd.append("key", state.key || "");
                    fd.append("mac_address", state.mac || "");
                }
            }catch(e){}
        }
        if(global.fetch && !global.fetch.__ccPatched){
            var f0 = global.fetch;
            global.fetch = function(input, init){
                try{
                    var u = typeof input === "string" ? input : (input && input.url) || "";
                    if(/\/transcribe(\?|$)/.test(u) && init && init.body instanceof FormData) decorate(init.body);
                }catch(e){}
                return f0.apply(this, arguments);
            };
            global.fetch.__ccPatched = true;
        }
        var X = global.XMLHttpRequest && global.XMLHttpRequest.prototype;
        if(X && !X.__ccPatched){
            var open0 = X.open, send0 = X.send;
            X.open = function(m, url){ this.__ccUrl = String(url || ""); return open0.apply(this, arguments); };
            X.send = function(body){
                try{ if(/\/transcribe(\?|$)/.test(this.__ccUrl || "") && body instanceof FormData) decorate(body); }catch(e){}
                return send0.apply(this, arguments);
            };
            X.__ccPatched = true;
        }
    }

    global.CapLicense = {
        API_BASE: API_BASE,
        getKey: function(){ return state.key; },
        getMac: function(){ return state.mac; },
        isLicensed: function(){ return state.ok; },
        mountCreditsLabel: mountCreditsLabel,
        refreshCredits: refreshCredits,
        attachToTranscribe: attachToTranscribe
    };

    attachToTranscribe();
    if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();

})(window);
