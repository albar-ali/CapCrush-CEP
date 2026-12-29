DAILY_TASKS:

aj 21 december 
mene thek kia x kee Nan position ko 
root cause:template me imporatant font size ni tha 


ALERTS:
templates me impFontSize ni hai 

FOR TOMMORROW:
Step 1 — host.jsx Include CheckLine 1 par #include "json2.js" rakho (jsx/ folder ke andar json2.js maujood hai). VS Code ki red squiggly ko ignore karo agar runtime mein load ho raha hai; zaroorat ho to File($.fileName).parent fallback use karo.   json2.js ke baad for..in loops ya capCrushJson mein koi clash ho to usay isolate rakho.Step 2 — addCaptions Mein Unknown error exception Isolate KaroPehle INK_FIX off karke test karo (CAPCRUSH_INK_FIX_TEXT = false, CAPCRUSH_INK_FIX_DEGRADE = false).Per-word try/catch mein exact stage (fileExists, importMOGT, trackIndex, ticks, getMGTComponent, setValue) aur err.line log karo.importMOGT se pehle yeh 3 cheezein verify karo:new File(mogrtPath).exists === trueseq.videoTracks.numTracks aur seq.audioTracks.numTracks ke mutabiq track index valid hoticks valid numeric/integer value ho (overlap ya locked/hidden track na ho)Step 3 — Decision: Premiere Pro v23 vs v25v23 mein MOGRT aur ExtendScript support hai, is liye sirf MOGRT ke shak par v25 reinstall mat karo.Agar Step 2 ke logs se pata chale ke v23 mein specific importMOGT / property API bug hai jo workaround nahi ho raha, tabhi v25 test/reinstall ka faisla karo.Step 4 — Docs & Guardrails Clean-UpREADME.md / PAGE3_DOCS.md mein 2026-12-21 changelog entry save rakho (importantFontSize fallback, json2.js in jsx/, cclogFile over prompt()).ccWarnOnce() ko p3_01_state_utils.js mein rakho aur production mein window.CC_DEBUG_ALERTS = false rakho

aj 26 decemeber
pro v25 check krna acc ni , or ab positioning manage kr rha 

current frame ke caption me individual pos algo apply krne iye 
[Current Time / Progress Status]
                 │
                 ▼
  Select active / nearby caption families (e.g. window around playhead)
                 │
                 ▼
  Resolve mode for that family (video rule / template / section override)
                 │
                 ▼
  measureWordPositions(c, words, resolvedMode)  ──▶ cache key mein mode + params shamil
                 │
                 ▼
  effectiveWordPosition() -> ccClampWordLayoutPosition() -> render / export
  ye idea 


  iske ilawa algorithm test krliye new file paste krdi neeche , v25 pe test hote hee code push krdein ge new or upper box b bnra 



  aj date 29 december 2026 hai , production ready hogya humara project lekin isme pos algo add krne wla 


uske liye ai kee traf se btai gye kuch test cases hia


Documentation Test Cases (measureWordPositions)
Default fallback (2 args): measureWordPositions(c, words) → mode 'default' treat ho, purane call sites bina change ke kaam karein.

Cache invalidation on mode/MOGRT change: Same c aur words par 'default' ke baad 'diagonal' call karein → cached purana layout return na ho, naya key banay.

Row mode RTL/LTR: 4–5 words par sab y values same hon, isRTL true hone par right-to-left order maintain rahe.

Column mode vertical fit: Lambi list par sab x values desiredX / W ke qareeb hon aur vertical overflow par scale down ho.

Square mode grid bounds: cols = ceil(sqrt(n)), sab points SAFE ke andar clamp hon.

Diagonal mode staircase: Short alternating pairs (groupDiagonalWords) stepX/stepY ke saath stair banayein.




ye dono files jo mje page 3 me implament krni:
page1 : 
drag : 
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Drag Guides (Draw.io Style)</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: #0f1116;
      color: #f8fafc;
      font-family: system-ui, -apple-system, sans-serif;
    }

    /* Outer container (lines stay strictly inside this div) */
    #stage {
      position: relative;
      width: min(92vw, 900px);
      height: min(72vh, 540px);
      background: #161a22;
      border: 1.5px solid #2e3646;
      border-radius: 12px;
      overflow: hidden;
      user-select: none;
    }

    /* Dotted guide lines */
    .guide-h,
    .guide-v {
      position: absolute;
      display: none;
      pointer-events: none;
      z-index: 5;
    }
    .guide-h {
      left: 0;
      right: 0;
      height: 0;
      border-top: 1.5px dashed #38bdf8;
    }
    .guide-v {
      top: 0;
      bottom: 0;
      width: 0;
      border-left: 1.5px dashed #38bdf8;
    }
    .guide-h.snap,
    .guide-v.snap {
      border-color: #f5c542;
    }

    /* Draggable text/card */
    #draggableText {
      position: absolute;
      left: 260px;
      top: 210px;
      padding: 14px 22px;
      background: #1f2633;
      border: 1.5px solid #64748b;
      border-radius: 10px;
      font-size: 28px;
      font-weight: 700;
      line-height: 1.1;
      cursor: grab;
      touch-action: none;
      z-index: 10;
      white-space: nowrap;
    }
    #draggableText.dragging {
      cursor: grabbing;
      border-color: #f5c542;
    }

    .hud {
      position: absolute;
      left: 12px;
      top: 12px;
      font-size: 12px;
      color: #cbd5e1;
      background: rgba(15, 17, 22, 0.78);
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid #2e3646;
      z-index: 20;
      font-variant-numeric: tabular-nums;
    }
  </style>
</head>
<body>
  <div id="stage">
    <div class="hud" id="hud">Drag the caption box</div>

    <!-- 4 edge lines + 2 center snap lines -->
    <div class="guide-v" id="gLeft"></div>
    <div class="guide-v" id="gRight"></div>
    <div class="guide-h" id="gTop"></div>
    <div class="guide-h" id="gBottom"></div>
    <div class="guide-v snap" id="gCenterX"></div>
    <div class="guide-h snap" id="gCenterY"></div>

    <div id="draggableText">CapCrush Caption</div>
  </div>

  <script>
    (function () {
      const stage = document.getElementById('stage');
      const box = document.getElementById('draggableText');
      const hud = document.getElementById('hud');

      const guides = {
        left: document.getElementById('gLeft'),
        right: document.getElementById('gRight'),
        top: document.getElementById('gTop'),
        bottom: document.getElementById('gBottom'),
        centerX: document.getElementById('gCenterX'),
        centerY: document.getElementById('gCenterY')
      };

      const SNAP_PX = 6;
      let dragging = false;
      let offsetX = 0;
      let offsetY = 0;

      function clamp(v, min, max) {
        return Math.max(min, Math.min(max, v));
      }

      function hideGuides() {
        Object.values(guides).forEach(el => { el.style.display = 'none'; });
      }

      function updateGuides(x, y, w, h, stageW, stageH) {
        const right = x + w;
        const bottom = y + h;
        const cx = x + w / 2;
        const cy = y + h / 2;

        guides.left.style.display = 'block';
        guides.left.style.left = x + 'px';

        guides.right.style.display = 'block';
        guides.right.style.left = right + 'px';

        guides.top.style.display = 'block';
        guides.top.style.top = y + 'px';

        guides.bottom.style.display = 'block';
        guides.bottom.style.top = bottom + 'px';

        const nearCenterX = Math.abs(cx - stageW / 2) <= SNAP_PX;
        const nearCenterY = Math.abs(cy - stageH / 2) <= SNAP_PX;

        guides.centerX.style.display = nearCenterX ? 'block' : 'none';
        guides.centerX.style.left = (stageW / 2) + 'px';

        guides.centerY.style.display = nearCenterY ? 'block' : 'none';
        guides.centerY.style.top = (stageH / 2) + 'px';

        hud.textContent =
          `L:${Math.round(x)} R:${Math.round(stageW - right)} | T:${Math.round(y)} B:${Math.round(stageH - bottom)}` +
          (nearCenterX ? ' [Center X]' : '') +
          (nearCenterY ? ' [Center Y]' : '');
      }

      box.addEventListener('pointerdown', (e) => {
        const stageRect = stage.getBoundingClientRect();
        const boxRect = box.getBoundingClientRect();

        dragging = true;
        offsetX = e.clientX - boxRect.left;
        offsetY = e.clientY - boxRect.top;

        box.classList.add('dragging');
        box.setPointerCapture(e.pointerId);

        const x = boxRect.left - stageRect.left;
        const y = boxRect.top - stageRect.top;
        updateGuides(x, y, boxRect.width, boxRect.height, stageRect.width, stageRect.height);
      });

      box.addEventListener('pointermove', (e) => {
        if (!dragging) return;

        const stageRect = stage.getBoundingClientRect();
        const boxW = box.offsetWidth;
        const boxH = box.offsetHeight;

        let x = clamp(e.clientX - stageRect.left - offsetX, 0, Math.max(0, stageRect.width - boxW));
        let y = clamp(e.clientY - stageRect.top - offsetY, 0, Math.max(0, stageRect.height - boxH));

        // Optional center snap
        const cx = x + boxW / 2;
        const cy = y + boxH / 2;
        if (Math.abs(cx - stageRect.width / 2) <= SNAP_PX) {
          x = clamp(stageRect.width / 2 - boxW / 2, 0, Math.max(0, stageRect.width - boxW));
        }
        if (Math.abs(cy - stageRect.height / 2) <= SNAP_PX) {
          y = clamp(stageRect.height / 2 - boxH / 2, 0, Math.max(0, stageRect.height - boxH));
        }

        box.style.left = x + 'px';
        box.style.top = y + 'px';
        updateGuides(x, y, boxW, boxH, stageRect.width, stageRect.height);
      });

      function stopDrag() {
        if (!dragging) return;
        dragging = false;
        box.classList.remove('dragging');
        hideGuides();
      }

      box.addEventListener('pointerup', stopDrag);
      box.addEventListener('pointercancel', stopDrag);
    })();
  </script>
</body>
</html>


  page2 :pos:
  <!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CapCrush Page3 — measureWordPositions Sandbox</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Noto+Nastaliq+Urdu:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg-studio: #0c0d10;
      --bg-panel: #14161c;
      --accent-gold: #f5c542;
      --accent-cream: #fff3c4;
      --safe-red: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      background-color: var(--bg-studio);
      color: #f1f5f9;
      overflow-x: hidden;
    }
    #wordMeasureProbe {
      position: fixed;
      left: -99999px;
      top: -99999px;
      visibility: hidden;
      pointer-events: none;
      white-space: nowrap;
      line-height: 1.05;
      font-weight: 800;
    }
    input[type="range"] {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 6px;
      border-radius: 9999px;
      background: #272b36;
      outline: none;
    }
    input[type="range"]::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: var(--accent-gold);
      cursor: pointer;
      border: 2px solid #0c0d10;
    }

    /* Parent Box (NO text label) — sits behind words so word hover wins */
    #parentBox {
      position: absolute;
      border: 1.5px dashed rgba(245, 197, 66, 0.55);
      border-radius: 6px;
      cursor: grab;
      pointer-events: auto;
      touch-action: none;
      z-index: 15;
      transition: border-color 0.12s ease, background-color 0.12s ease;
    }
    #parentBox:hover,
    #parentBox.active {
      border: 2px solid var(--accent-gold);
      background: rgba(245, 197, 66, 0.08);
    }
    #parentBox:active { cursor: grabbing; }
    #anchorCenterDot {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 10px;
      height: 10px;
      transform: translate(-50%, -50%);
      border-radius: 9999px;
      background: var(--accent-gold);
      border: 2px solid #0c0d10;
      pointer-events: none;
    }

    /* Caption overlay lets empty-space clicks fall through to #parentBox */
    #captionOverlay {
      pointer-events: none;
      z-index: 20;
    }

    .cc-word {
      position: absolute;
      transform: translate(-50%, -50%);
      white-space: nowrap;
      font-weight: 800;
      line-height: 1.05;
      color: #ffffff;
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.85), 0 0 2px rgba(0, 0, 0, 0.9);
      cursor: grab;
      user-select: none;
      touch-action: none;
      pointer-events: auto;
      z-index: 25;
    }
    .cc-word:hover {
      outline: 1.5px solid #38bdf8;
      background: rgba(56, 189, 248, 0.12);
    }
    .cc-word:active { cursor: grabbing; }
    .cc-word.show-box {
      outline: 1px dashed rgba(96, 165, 250, 0.85);
      background: rgba(59, 130, 246, 0.08);
    }
    .cc-word.is-override {
      outline: 1.5px solid var(--accent-gold);
      background: rgba(245, 197, 66, 0.12);
    }
    .cc-word .word-tooltip {
      position: absolute;
      bottom: calc(100% + 6px);
      left: 50%;
      transform: translateX(-50%);
      background: rgba(12, 13, 16, 0.94);
      border: 1px solid var(--accent-gold);
      color: var(--accent-cream);
      font-size: 10px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 6px;
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      z-index: 40;
    }
    .cc-word:hover .word-tooltip,
    .cc-word.selected .word-tooltip { opacity: 1; }

    #safeGuide {
      position: absolute;
      border: 1.5px dashed var(--accent-gold);
      pointer-events: none;
      z-index: 10;
    }
    #safeGuideInner {
      position: absolute;
      border: 1px dotted rgba(255, 243, 196, 0.35);
      pointer-events: none;
    }
    .safe-dot {
      position: absolute;
      width: 8px;
      height: 8px;
      background: var(--safe-red);
      border: 1.5px solid #fff;
      border-radius: 9999px;
      transform: translate(-50%, -50%);
    }
    .stage-grid {
      background-image:
        linear-gradient(rgba(255, 255, 255, 0.03) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255, 255, 255, 0.03) 1px, transparent 1px);
      background-size: 28px 28px;
    }
    .rtl-font { font-family: 'Noto Nastaliq Urdu', 'Inter', sans-serif; }
  </style>
</head>
<body class="min-h-screen flex flex-col">
  <span id="wordMeasureProbe"></span>

  <header class="w-full border-b border-[#2a2e39] bg-[#14161c]/95 sticky top-0 z-30">
    <div class="max-w-[1600px] mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <div class="w-9 h-9 rounded-xl bg-gradient-to-br from-[#f5c542] to-[#d97706] flex items-center justify-center text-[#0c0d10] font-black text-lg">CC</div>
        <div>
          <h1 class="text-sm sm:text-base font-bold text-white">
            CapCrush Page3 — <span class="text-[#f5c542]">measureWordPositions</span> Sandbox
          </h1>
          <p class="text-[11px] text-slate-400">Default, Row, Column, Square & Diagonal modes + Live Anchor [x,y,w,h] + Word-level drag</p>
        </div>
      </div>

      <div class="flex items-center gap-1.5 bg-[#0c0d10] p-1 rounded-xl border border-[#2a2e39]" id="orientationGroup">
        <button data-orient="vertical" class="orient-btn px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#f5c542] text-[#0c0d10]">Vertical 9:16</button>
        <button data-orient="horizontal" class="orient-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:bg-[#1b1e26]">Horizontal 16:9</button>
        <button data-orient="square" class="orient-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:bg-[#1b1e26]">Square 1:1</button>
      </div>
    </div>
  </header>

  <main class="flex-1 w-full max-w-[1600px] mx-auto p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
    <section class="lg:col-span-7 xl:col-span-8 flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-2 bg-[#14161c] border border-[#2a2e39] rounded-xl px-3.5 py-2 text-xs">
        <div class="flex flex-wrap items-center gap-3">
          <span class="text-slate-400">Canvas: <strong id="statCanvas" class="text-[#fff3c4]">1080 × 1920</strong></span>
          <span class="text-slate-400">Mode: <strong id="statMode" class="text-[#f5c542]">default</strong></span>
          <span class="text-slate-400">Dir: <strong id="statDir" class="text-sky-400">LTR</strong></span>
          <span class="text-slate-400">Scale: <strong id="statScale" class="text-emerald-400">1.00×</strong></span>
          <span class="text-slate-400">Groups: <strong id="statRows" class="text-amber-400">0</strong></span>
          <span class="text-slate-400">Overrides: <strong id="statOverrides" class="text-rose-400">0</strong></span>
        </div>
        <button id="btnResetAll" class="px-2.5 py-1 rounded-lg bg-[#272b36] hover:bg-[#353b4a] text-[#fff3c4] font-semibold text-[11px] border border-[#3a4052]">
          Reset / Reflow All
        </button>
      </div>

      <div id="stageOuter" class="w-full min-h-[420px] sm:min-h-[540px] lg:min-h-[620px] bg-[#0a0b0e] border border-[#2a2e39] rounded-2xl flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
        <div id="videoFrame" class="relative bg-gradient-to-b from-[#1a1d26] via-[#12141b] to-[#0d0f14] stage-grid border border-[#333847] rounded-xl shadow-2xl overflow-hidden">
          <div id="desiredXLine" class="absolute top-0 bottom-0 border-l border-dashed border-sky-400/40 pointer-events-none z-0"></div>
          <div id="safeGuide">
            <div id="safeGuideInner"></div>
            <span class="safe-dot" style="left:0%;top:0%"></span>
            <span class="safe-dot" style="left:50%;top:0%"></span>
            <span class="safe-dot" style="left:100%;top:0%"></span>
            <span class="safe-dot" style="left:100%;top:50%"></span>
            <span class="safe-dot" style="left:100%;top:100%"></span>
            <span class="safe-dot" style="left:50%;top:100%"></span>
            <span class="safe-dot" style="left:0%;top:100%"></span>
            <span class="safe-dot" style="left:0%;top:50%"></span>
          </div>

          <!-- Parent Bounding Box (clickable/draggable, no label text) -->
          <div id="parentBox"><div id="anchorCenterDot"></div></div>

          <!-- Words Layer -->
          <div id="captionOverlay" class="absolute inset-0"></div>
        </div>
      </div>
    </section>

    <aside class="lg:col-span-5 xl:col-span-4 flex flex-col gap-3">
      <div class="bg-[#14161c] border border-[#2a2e39] rounded-2xl p-4 flex flex-col gap-3">
        <div class="flex items-center justify-between">
          <h2 class="text-xs font-bold uppercase tracking-wider text-[#f5c542]">Layout Mode (optional arg)</h2>
          <span class="text-[10px] text-slate-400">default = wrap</span>
        </div>
        <div class="grid grid-cols-3 gap-1.5" id="modeGroup">
          <button data-mode="default" class="mode-btn px-2 py-1.5 rounded-lg text-xs font-semibold bg-[#f5c542] text-[#0c0d10]">Default</button>
          <button data-mode="row" class="mode-btn px-2 py-1.5 rounded-lg text-xs font-semibold bg-[#1b1e26] text-slate-200 border border-[#2a2e39]">Row</button>
          <button data-mode="column" class="mode-btn px-2 py-1.5 rounded-lg text-xs font-semibold bg-[#1b1e26] text-slate-200 border border-[#2a2e39]">Column</button>
          <button data-mode="square" class="mode-btn px-2 py-1.5 rounded-lg text-xs font-semibold bg-[#1b1e26] text-slate-200 border border-[#2a2e39]">Square</button>
          <button data-mode="diagonal" class="mode-btn col-span-2 px-2 py-1.5 rounded-lg text-xs font-semibold bg-[#1b1e26] text-slate-200 border border-[#2a2e39]">Diagonal (Staircase)</button>
        </div>
      </div>

      <div class="bg-[#14161c] border border-[#2a2e39] rounded-2xl p-4 flex flex-col gap-3">
        <div class="flex items-center justify-between">
          <h2 class="text-xs font-bold uppercase tracking-wider text-[#f5c542]">Caption Words Input</h2>
          <span class="text-[10px] text-slate-400" id="wordCountBadge">0 words</span>
        </div>
        <textarea id="wordsInput" rows="2" class="w-full rounded-xl bg-[#0c0d10] border border-[#2a2e39] focus:border-[#f5c542] focus:outline-none p-2.5 text-sm text-white">Yeh yah sirf ek test hai wah</textarea>
        <div class="flex flex-wrap gap-1.5">
          <button data-sample="staircase" class="sample-btn px-2.5 py-1 rounded-lg bg-[#1b1e26] hover:bg-[#272b36] border border-[#2a2e39] text-[11px] text-slate-200">Staircase</button>
          <button data-sample="english" class="sample-btn px-2.5 py-1 rounded-lg bg-[#1b1e26] hover:bg-[#272b36] border border-[#2a2e39] text-[11px] text-slate-200">English</button>
          <button data-sample="urdu" class="sample-btn px-2.5 py-1 rounded-lg bg-[#1b1e26] hover:bg-[#272b36] border border-[#2a2e39] text-[11px] text-slate-200">Urdu RTL</button>
          <button data-sample="emoji" class="sample-btn px-2.5 py-1 rounded-lg bg-[#1b1e26] hover:bg-[#272b36] border border-[#2a2e39] text-[11px] text-slate-200">Emoji Mix</button>
        </div>
      </div>

      <div class="bg-[#14161c] border border-[#2a2e39] rounded-2xl p-4 flex flex-col gap-3">
        <h2 class="text-xs font-bold uppercase tracking-wider text-[#f5c542]">Layout Parameters</h2>
        <div class="space-y-1">
          <div class="flex justify-between text-xs">
            <label for="fontSizeSlider" class="text-slate-300">Base Font Size</label>
            <span id="fontSizeVal" class="font-mono text-[#fff3c4]">96</span>
          </div>
          <input id="fontSizeSlider" type="range" min="24" max="220" step="2" value="96" />
        </div>
        <div class="space-y-1">
          <div class="flex justify-between text-xs">
            <label for="trackingSlider" class="text-slate-300">Tracking</label>
            <span id="trackingVal" class="font-mono text-[#fff3c4]">0</span>
          </div>
          <input id="trackingSlider" type="range" min="-80" max="200" step="5" value="0" />
        </div>
        <div class="space-y-1">
          <div class="flex justify-between text-xs">
            <label for="desiredXSlider" class="text-slate-300">Desired X</label>
            <span id="desiredXVal" class="font-mono text-[#fff3c4]">0.50</span>
          </div>
          <input id="desiredXSlider" type="range" min="0.05" max="0.95" step="0.01" value="0.50" />
        </div>
        <div class="pt-2 border-t border-[#2a2e39] flex flex-wrap gap-3 text-xs">
          <label class="flex items-center gap-2 cursor-pointer">
            <input id="toggleSafeGuide" type="checkbox" checked class="accent-[#f5c542]" />
            <span class="text-slate-300">Safe Guide</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer">
            <input id="toggleWordBoxes" type="checkbox" class="accent-[#f5c542]" />
            <span class="text-slate-300">Word Boxes</span>
          </label>
        </div>
      </div>

      <div class="bg-[#14161c] border border-[#2a2e39] rounded-2xl p-4 flex flex-col gap-2">
        <div class="flex items-center justify-between">
          <h2 class="text-xs font-bold uppercase tracking-wider text-[#f5c542]">Live Normalized Positions</h2>
          <span id="anchorStat" class="text-[10px] font-mono text-sky-300">[0.50, 0.50, 0, 0]</span>
        </div>
        <div class="max-h-52 overflow-y-auto rounded-xl border border-[#2a2e39] bg-[#0c0d10]">
          <table class="w-full text-left text-[11px] font-mono">
            <thead class="sticky top-0 bg-[#1b1e26] text-slate-400">
              <tr>
                <th class="py-1.5 px-2">#</th>
                <th class="py-1.5 px-2">Word</th>
                <th class="py-1.5 px-2">x</th>
                <th class="py-1.5 px-2">y</th>
                <th class="py-1.5 px-2">size</th>
              </tr>
            </thead>
            <tbody id="inspectorTbody" class="divide-y divide-[#1b1e26] text-slate-200"></tbody>
          </table>
        </div>
      </div>
    </aside>
  </main>

  <script>
    (function () {
      const CANVASES = {
        vertical:   { width: 1080, height: 1920 },
        horizontal: { width: 1920, height: 1080 },
        square:     { width: 1080, height: 1080 }
      };
      const SAMPLES = {
        staircase: 'Yeh yah sirf ek test hai wah',
        english: 'Make your captions pop inside the safe area',
        urdu: 'یہ کیپشن سسٹم اردو کو دائیں سے بائیں رکھتا ہے',
        emoji: 'Ready to export 🚀🔥 CapCrush 2026 💯'
      };
      const state = {
        orient: 'vertical',
        layoutMode: 'default',
        text: SAMPLES.staircase,
        fontSize: 96,
        tracking: 0,
        desiredX: 0.50,
        SAFE: { left: 0.08, right: 0.92, top: 0.12, bottom: 0.84 },
        showSafeGuide: true,
        showWordBoxes: false,
        parentBoxActive: false,
        anchor: [0.5, 0.5, 0, 0], // [x, y, w, h] dynamically updated from words
        anchorOffset: { dx: 0, dy: 0 },
        wordEdits: {}, // relative { dx, dy } from anchor
        lastMeta: { isRTL: false, scale: 1, rows: 0 }
      };

      const probe = document.getElementById('wordMeasureProbe');
      const stageOuter = document.getElementById('stageOuter');
      const videoFrame = document.getElementById('videoFrame');
      const overlay = document.getElementById('captionOverlay');
      const safeGuide = document.getElementById('safeGuide');
      const safeGuideInner = document.getElementById('safeGuideInner');
      const desiredXLine = document.getElementById('desiredXLine');
      const parentBox = document.getElementById('parentBox');

      function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
      function getMogrtCanvas() { return CANVASES[state.orient] || CANVASES.vertical; }
      function ccIsRTLText(text) {
        return /[\u0591-\u07FF\u200F\u202B\u202E\uFB1D-\uFDFD\uFE70-\uFEFC]/.test(String(text || ''));
      }
      function trackingAdvance(tracking, size) { return (tracking * size) / 1000; }

      function measureRenderedText(text, style, size) {
        probe.style.fontFamily = ccIsRTLText(text) ? "'Noto Nastaliq Urdu', 'Inter', sans-serif" : "'Inter', system-ui, sans-serif";
        probe.style.fontSize = size + 'px';
        probe.style.letterSpacing = trackingAdvance(style.tracking, size) + 'px';
        probe.textContent = text || ' ';
        const rect = probe.getBoundingClientRect();
        return { width: Math.max(1, rect.width), height: Math.max(size, rect.height) };
      }

      function measureSpaceWidth(style, size) {
        probe.style.fontFamily = "'Inter', system-ui, sans-serif";
        probe.style.fontSize = size + 'px';
        probe.style.letterSpacing = trackingAdvance(style.tracking, size) + 'px';
        probe.textContent = '\u00A0';
        const w = probe.getBoundingClientRect().width;
        return Math.max(size * 0.24, isFinite(w) ? w : size * 0.25);
      }

      function groupDiagonalWords(words) {
        const groups = [];
        let i = 0;
        while (i < words.length) {
          const cur = String(words[i].text || '');
          const next = words[i + 1] ? String(words[i + 1].text || '') : '';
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

      function clampToSafe(x, y, hw, hh) {
        const S = state.SAFE;
        const minX = S.left + hw, maxX = S.right - hw;
        const minY = S.top + hh, maxY = S.bottom - hh;
        return {
          x: minX <= maxX ? clamp(x, minX, maxX) : (S.left + S.right) / 2,
          y: minY <= maxY ? clamp(y, minY, maxY) : (S.top + S.bottom) / 2
        };
      }

      function measureWordPositions(c, words, layoutMode) {
        const mode = layoutMode || 'default';
        if (!words || !words.length) {
          state.lastMeta = { isRTL: false, scale: 1, rows: 0 };
          return [];
        }

        const canvas = getMogrtCanvas();
        const W = canvas.width;
        const H = canvas.height;
        const SAFE = state.SAFE;

        const innerL = SAFE.left * W + W * 0.012;
        const innerR = SAFE.right * W - W * 0.012;
        const innerT = SAFE.top * H + H * 0.008;
        const innerB = SAFE.bottom * H - H * 0.008;
        const safeW = Math.max(1, innerR - innerL);
        const safeH = Math.max(1, innerB - innerT);

        const desiredX = clamp(Number(c.position && c.position.x !== undefined ? c.position.x : 0.5), SAFE.left, SAFE.right) * W;
        const isRTL = ccIsRTLText(words.map(w => w.text).join(' '));
        const style = { size: state.fontSize, tracking: state.tracking };

        function measureAll(scale) {
          const sizes = [], widths = [], heights = [], gaps = [];
          for (let i = 0; i < words.length; i++) {
            let size = Math.max(0.1, style.size * scale);
            let m = measureRenderedText(words[i].text, style, size);
            if (mode !== 'row' && m.width > safeW) {
              let lo = 0.1, hi = size;
              for (let n = 0; n < 16; n++) {
                const mid = (lo + hi) / 2;
                if (measureRenderedText(words[i].text, style, mid).width <= safeW) lo = mid;
                else hi = mid;
              }
              size = lo;
              m = measureRenderedText(words[i].text, style, size);
            }
            sizes.push(size);
            widths.push(m.width);
            heights.push(m.height);
            const g = measureSpaceWidth(style, size);
            gaps.push(isFinite(g) && g >= 0 ? g : size * 0.25);
          }
          return { sizes, widths, heights, gaps };
        }

        if (mode === 'row') {
          let scale = 1, m = measureAll(scale);
          let totalW = m.widths.reduce((a, b) => a + b, 0) + m.gaps.slice(0, -1).reduce((a, b) => a + b, 0);
          let iter = 0;
          while (totalW > safeW && iter < 16) {
            scale *= Math.max(0.05, (safeW / totalW) * 0.96);
            m = measureAll(scale);
            totalW = m.widths.reduce((a, b) => a + b, 0) + m.gaps.slice(0, -1).reduce((a, b) => a + b, 0);
            iter++;
          }
          const y = clamp((innerT + innerB) / 2, innerT, innerB) / H;
          const left = clamp(desiredX - totalW / 2, innerL, Math.max(innerL, innerR - totalW));
          let cursor = isRTL ? left + totalW : left;
          const results = new Array(words.length);
          for (let i = 0; i < words.length; i++) {
            if (isRTL) {
              if (i) cursor -= m.gaps[i - 1];
              results[i] = { x: (cursor - m.widths[i] / 2) / W, y, size: m.sizes[i], w: m.widths[i] / W, h: m.heights[i] / H };
              cursor -= m.widths[i];
            } else {
              if (i) cursor += m.gaps[i - 1];
              results[i] = { x: (cursor + m.widths[i] / 2) / W, y, size: m.sizes[i], w: m.widths[i] / W, h: m.heights[i] / H };
              cursor += m.widths[i];
            }
          }
          state.lastMeta = { isRTL, scale, rows: 1 };
          return results;
        }

        if (mode === 'column') {
          let scale = 1, m = measureAll(scale);
          let totalH = m.heights.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * 14;
          let iter = 0;
          while (totalH > safeH && iter < 16) {
            scale *= Math.max(0.05, (safeH / totalH) * 0.95);
            m = measureAll(scale);
            totalH = m.heights.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * 14;
            iter++;
          }
          let yCursor = Math.max(innerT, innerB - totalH);
          const results = words.map((_, i) => {
            const cy = yCursor + m.heights[i] / 2;
            yCursor += m.heights[i] + 14;
            return { x: desiredX / W, y: cy / H, size: m.sizes[i], w: m.widths[i] / W, h: m.heights[i] / H };
          });
          state.lastMeta = { isRTL, scale, rows: words.length };
          return results;
        }

        if (mode === 'square') {
          const cols = Math.max(1, Math.ceil(Math.sqrt(words.length)));
          const rowsCount = Math.max(1, Math.ceil(words.length / cols));
          let scale = 0.85, m = measureAll(scale);
          const cellW = safeW / cols;
          const cellH = safeH / rowsCount;
          const results = words.map((_, i) => {
            const r = Math.floor(i / cols);
            const col = i % cols;
            const cx = innerL + (col + 0.5) * cellW;
            const cy = innerT + (r + 0.5) * cellH;
            return { x: clamp(cx, innerL, innerR) / W, y: clamp(cy, innerT, innerB) / H, size: m.sizes[i], w: m.widths[i] / W, h: m.heights[i] / H };
          });
          state.lastMeta = { isRTL, scale, rows: rowsCount };
          return results;
        }

        if (mode === 'diagonal') {
          const groups = groupDiagonalWords(words);
          let scale = 0.92, m = measureAll(scale);
          const stepX = Math.min(safeW * 0.14, (safeW - 120) / Math.max(1, groups.length));
          const stepY = Math.min(safeH * 0.11, safeH / Math.max(1, groups.length));
          const startX = clamp(innerL + 80, innerL, innerR - 80);
          const startY = clamp(innerT + 60, innerT, innerB - groups.length * stepY);
          const results = new Array(words.length);

          groups.forEach((g, gi) => {
            const groupW = g.reduce((sum, idx, k) => sum + m.widths[idx] + (k ? m.gaps[idx - 1] : 0), 0);
            const gx = clamp(startX + gi * stepX + groupW / 2, innerL + groupW / 2, Math.max(innerL + groupW / 2, innerR - groupW / 2));
            const gy = clamp(startY + gi * stepY, innerT, innerB);
            let cursor = gx - groupW / 2;
            g.forEach((idx, k) => {
              if (k) cursor += m.gaps[idx - 1];
              results[idx] = { x: (cursor + m.widths[idx] / 2) / W, y: gy / H, size: m.sizes[idx], w: m.widths[idx] / W, h: m.heights[idx] / H };
              cursor += m.widths[idx];
            });
          });

          state.lastMeta = { isRTL, scale, rows: groups.length };
          return results;
        }

        // Default: bottom-up wrapping
        function makeLayout(scale) {
          const m = measureAll(scale);
          const rows = [];
          let row = null;
          for (let i = 0; i < words.length; i++) {
            if (!row) row = { indexes: [], width: 0, height: 0 };
            const leading = row.indexes.length ? m.gaps[i - 1] : 0;
            if (row.indexes.length && row.width + leading + m.widths[i] > safeW) {
              rows.push(row);
              row = { indexes: [], width: 0, height: 0 };
            }
            row.indexes.push(i);
            row.width += (row.indexes.length ? m.gaps[i - 1] : 0) + m.widths[i];
            row.height = Math.max(row.height, m.heights[i]);
          }
          if (row && row.indexes.length) rows.push(row);
          let blockH = 0;
          for (let i = 0; i < rows.length; i++) {
            blockH += rows[i].height + (i ? Math.min(rows[i - 1].height, rows[i].height) * 0.16 : 0);
          }
          return { rows, ...m, height: blockH };
        }

        let scale = 1, layout = makeLayout(scale), iter = 0;
        while (layout.height > safeH && iter < 16) {
          scale *= Math.max(0.05, (safeH / layout.height) * 0.98);
          layout = makeLayout(scale);
          iter++;
        }

        const top = Math.max(innerT, innerB - layout.height);
        const results = new Array(words.length);
        let yCursor = top;
        for (let r = 0; r < layout.rows.length; r++) {
          const row = layout.rows[r];
          const rowCenterY = yCursor + row.height / 2;
          const left = clamp(desiredX - row.width / 2, innerL, Math.max(innerL, innerR - row.width));
          let cursor = isRTL ? left + row.width : left;
          for (let j = 0; j < row.indexes.length; j++) {
            const wi = row.indexes[j];
            const width = layout.widths[wi];
            if (isRTL) {
              if (j) cursor -= layout.gaps[wi - 1];
              results[wi] = { x: (cursor - width / 2) / W, y: rowCenterY / H, size: layout.sizes[wi], w: width / W, h: layout.heights[wi] / H };
              cursor -= width;
            } else {
              if (j) cursor += layout.gaps[wi - 1];
              results[wi] = { x: (cursor + width / 2) / W, y: rowCenterY / H, size: layout.sizes[wi], w: width / W, h: layout.heights[wi] / H };
              cursor += width;
            }
          }
          yCursor += row.height + (r < layout.rows.length - 1 ? Math.min(row.height, layout.rows[r + 1].height) * 0.16 : 0);
        }
        state.lastMeta = { isRTL, scale, rows: layout.rows.length };
        return results;
      }

      function updateFrameSize() {
        const canvas = getMogrtCanvas();
        const maxW = Math.max(240, stageOuter.clientWidth - 40);
        const maxH = Math.max(260, stageOuter.clientHeight - 40);
        const ratio = canvas.width / canvas.height;
        let fw = maxW, fh = fw / ratio;
        if (fh > maxH) { fh = maxH; fw = fh * ratio; }
        videoFrame.style.width = Math.round(fw) + 'px';
        videoFrame.style.height = Math.round(fh) + 'px';
        return { fw, fh, scale: fw / canvas.width };
      }

      // Parent box drag (moves whole group inside SAFE bounds)
      parentBox.addEventListener('mousedown', (e) => {
        if (e.target.classList && e.target.classList.contains('cc-word')) return;
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX, startY = e.clientY;
        const startOff = { ...state.anchorOffset };
        let moved = false;

        function onMove(ev) {
          const rect = videoFrame.getBoundingClientRect();
          const dx = (ev.clientX - startX) / rect.width;
          const dy = (ev.clientY - startY) / rect.height;
          if (Math.abs(ev.clientX - startX) > 2 || Math.abs(ev.clientY - startY) > 2) moved = true;
          state.anchorOffset = { dx: startOff.dx + dx, dy: startOff.dy + dy };
          state.parentBoxActive = true;
          renderAll();
        }
        function onUp() {
          if (!moved) {
            state.parentBoxActive = !state.parentBoxActive;
            renderAll();
          }
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        }
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });

      function bindWordDrag(el, index, hw, hh) {
        let dragging = false;
        function onDown(e) {
          e.preventDefault();
          e.stopPropagation();
          dragging = true;
          el.classList.add('selected');
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        }
        function onMove(e) {
          if (!dragging) return;
          const rect = videoFrame.getBoundingClientRect();
          const cl = clampToSafe((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height, hw, hh);
          // Store word offset relative to current anchor center; renderAll() updates anchor [x,y,w,h]
          state.wordEdits[index] = {
            dx: cl.x - state.anchor[0],
            dy: cl.y - state.anchor[1]
          };
          renderAll();
        }
        function onUp() {
          dragging = false;
          el.classList.remove('selected');
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        }
        el.addEventListener('mousedown', onDown);
      }

      function renderAll() {
        const canvas = getMogrtCanvas();
        const { fw, fh, scale } = updateFrameSize();
        const rawWords = state.text.trim() ? state.text.trim().split(/\s+/).map(t => ({ text: t })) : [];
        const basePositions = measureWordPositions({ id: 'demo', position: { x: state.desiredX } }, rawWords, state.layoutMode);

        // 1. Base bounding box
        let minL = 1, maxR = 0, minT = 1, maxB = 0;
        basePositions.forEach(p => {
          const hw = (p.w || 0) / 2, hh = (p.h || 0) / 2;
          minL = Math.min(minL, p.x - hw); maxR = Math.max(maxR, p.x + hw);
          minT = Math.min(minT, p.y - hh); maxB = Math.max(maxB, p.y + hh);
        });
        if (!basePositions.length) { minL = 0.4; maxR = 0.6; minT = 0.45; maxB = 0.55; }
        const baseW = Math.max(0.04, maxR - minL);
        const baseH = Math.max(0.04, maxB - minT);
        const bcx = (minL + maxR) / 2;
        const bcy = (minT + maxB) / 2;

        // Seed anchor center before computing word overrides
        const seededAnchor = clampToSafe(bcx + state.anchorOffset.dx, bcy + state.anchorOffset.dy, baseW / 2, baseH / 2);
        state.anchorOffset.dx = seededAnchor.x - bcx;
        state.anchorOffset.dy = seededAnchor.y - bcy;

        const S = state.SAFE;
        safeGuide.style.display = state.showSafeGuide ? 'block' : 'none';
        safeGuide.style.left = (S.left * 100) + '%';
        safeGuide.style.top = (S.top * 100) + '%';
        safeGuide.style.width = ((S.right - S.left) * 100) + '%';
        safeGuide.style.height = ((S.bottom - S.top) * 100) + '%';
        safeGuideInner.style.inset = '1%';
        desiredXLine.style.left = (clamp(state.desiredX, S.left, S.right) * 100) + '%';

        // 2. Render words + compute clamped bounds
        overlay.innerHTML = '';
        let overrides = 0;
        const tbody = document.getElementById('inspectorTbody');
        tbody.innerHTML = '';

        let boxL = 1, boxR = 0, boxT = 1, boxB = 0;
        const rendered = [];

        rawWords.forEach((w, i) => {
          const base = basePositions[i] || { x: 0.5, y: 0.5, size: state.fontSize, w: 0.05, h: 0.04 };
          const edit = state.wordEdits[i];
          const isOverride = Boolean(edit && isFinite(edit.dx) && isFinite(edit.dy));
          if (isOverride) overrides++;

          const dx = isOverride ? edit.dx : (base.x - bcx);
          const dy = isOverride ? edit.dy : (base.y - bcy);

          const el = document.createElement('div');
          el.className = 'cc-word' + (ccIsRTLText(w.text) ? ' rtl-font' : '') + (state.showWordBoxes ? ' show-box' : '') + (isOverride ? ' is-override' : '');
          el.style.fontSize = (base.size * scale) + 'px';
          el.style.letterSpacing = (trackingAdvance(state.tracking, base.size) * scale) + 'px';
          el.textContent = w.text;
          overlay.appendChild(el);

          const hw = (el.offsetWidth / 2) / fw;
          const hh = (el.offsetHeight / 2) / fh;
          const pos = clampToSafe(seededAnchor.x + dx, seededAnchor.y + dy, hw, hh);
          el.style.left = (pos.x * fw) + 'px';
          el.style.top = (pos.y * fh) + 'px';

          boxL = Math.min(boxL, pos.x - hw);
          boxR = Math.max(boxR, pos.x + hw);
          boxT = Math.min(boxT, pos.y - hh);
          boxB = Math.max(boxB, pos.y + hh);

          const tip = document.createElement('span');
          tip.className = 'word-tooltip';
          tip.textContent = `#${i} (${pos.x.toFixed(3)}, ${pos.y.toFixed(3)})`;
          el.appendChild(tip);
          bindWordDrag(el, i, hw, hh);
          rendered.push({ i, text: w.text, pos, size: base.size, isOverride });
        });

        // 3. Recompute anchor [x, y, w, h] from updated word bounds
        if (rawWords.length) {
          const finalW = Math.max(0.04, boxR - boxL);
          const finalH = Math.max(0.04, boxB - boxT);
          const finalCx = (boxL + boxR) / 2;
          const finalCy = (boxT + boxB) / 2;
          state.anchor = [finalCx, finalCy, finalW, finalH];
        } else {
          state.anchor = [seededAnchor.x, seededAnchor.y, 0.04, 0.04];
        }

        rendered.forEach(r => {
          tbody.insertAdjacentHTML('beforeend', `
            <tr class="${r.isOverride ? 'bg-amber-500/10' : ''}">
              <td class="py-1 px-2 text-slate-500">${r.i}</td>
              <td class="py-1 px-2 text-white">${r.text}</td>
              <td class="py-1 px-2 text-sky-300">${r.pos.x.toFixed(3)}</td>
              <td class="py-1 px-2 text-emerald-300">${r.pos.y.toFixed(3)}</td>
              <td class="py-1 px-2 text-[#fff3c4]">${r.size.toFixed(1)}</td>
            </tr>
          `);
        });

        const [ax, ay, aw, ah] = state.anchor;
        parentBox.style.display = rawWords.length ? 'block' : 'none';
        parentBox.classList.toggle('active', state.parentBoxActive);
        parentBox.style.left = ((ax - aw / 2) * fw) + 'px';
        parentBox.style.top = ((ay - ah / 2) * fh) + 'px';
        parentBox.style.width = (aw * fw) + 'px';
        parentBox.style.height = (ah * fh) + 'px';

        document.getElementById('anchorStat').textContent = `[${state.anchor.map(v => v.toFixed(2)).join(', ')}]`;
        document.getElementById('statCanvas').textContent = `${canvas.width} × ${canvas.height}`;
        document.getElementById('statMode').textContent = state.layoutMode;
        document.getElementById('statDir').textContent = state.lastMeta.isRTL ? 'RTL' : 'LTR';
        document.getElementById('statScale').textContent = state.lastMeta.scale.toFixed(2) + '×';
        document.getElementById('statRows').textContent = state.lastMeta.rows;
        document.getElementById('statOverrides').textContent = overrides;
        document.getElementById('wordCountBadge').textContent = `${rawWords.length} words`;
      }

      document.querySelectorAll('.orient-btn').forEach(btn => btn.addEventListener('click', () => {
        state.orient = btn.dataset.orient;
        document.querySelectorAll('.orient-btn').forEach(b => {
          b.className = 'orient-btn px-3 py-1.5 rounded-lg text-xs font-semibold ' + (b.dataset.orient === state.orient ? 'bg-[#f5c542] text-[#0c0d10]' : 'text-slate-300 hover:bg-[#1b1e26]');
        });
        renderAll();
      }));

      document.querySelectorAll('.mode-btn').forEach(btn => btn.addEventListener('click', () => {
        state.layoutMode = btn.dataset.mode;
        state.wordEdits = {};
        state.anchorOffset = { dx: 0, dy: 0 };
        document.querySelectorAll('.mode-btn').forEach(b => {
          const spanExtra = b.dataset.mode === 'diagonal' ? ' col-span-2' : '';
          b.className = 'mode-btn px-2 py-1.5 rounded-lg text-xs font-semibold' + spanExtra + ' ' + (b.dataset.mode === state.layoutMode ? 'bg-[#f5c542] text-[#0c0d10]' : 'bg-[#1b1e26] text-slate-200 border border-[#2a2e39]');
        });
        renderAll();
      }));

      document.querySelectorAll('.sample-btn').forEach(btn => btn.addEventListener('click', () => {
        state.text = SAMPLES[btn.dataset.sample] || '';
        document.getElementById('wordsInput').value = state.text;
        state.wordEdits = {};
        state.anchorOffset = { dx: 0, dy: 0 };
        renderAll();
      }));

      document.getElementById('wordsInput').addEventListener('input', e => { state.text = e.target.value; state.wordEdits = {}; renderAll(); });
      document.getElementById('fontSizeSlider').addEventListener('input', e => { state.fontSize = Number(e.target.value); document.getElementById('fontSizeVal').textContent = state.fontSize; renderAll(); });
      document.getElementById('trackingSlider').addEventListener('input', e => { state.tracking = Number(e.target.value); document.getElementById('trackingVal').textContent = state.tracking; renderAll(); });
      document.getElementById('desiredXSlider').addEventListener('input', e => { state.desiredX = Number(e.target.value); document.getElementById('desiredXVal').textContent = state.desiredX.toFixed(2); renderAll(); });
      document.getElementById('toggleSafeGuide').addEventListener('change', e => { state.showSafeGuide = e.target.checked; renderAll(); });
      document.getElementById('toggleWordBoxes').addEventListener('change', e => { state.showWordBoxes = e.target.checked; renderAll(); });
      document.getElementById('btnResetAll').addEventListener('click', () => { state.wordEdits = {}; state.anchorOffset = { dx: 0, dy: 0 }; state.parentBoxActive = false; renderAll(); });
      window.addEventListener('resize', renderAll);
      window.addEventListener('load', () => { if (document.fonts && document.fonts.ready) document.fonts.ready.then(renderAll); renderAll(); });
    })();
  </script>
</body>
</html>