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
  