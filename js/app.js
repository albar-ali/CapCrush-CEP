(function(global){
    var pages = [null, "pageTemplates", "pageText", "pageEditor"];
    var labels = [null, "Templates", "Text", "Final Editor"];

    function go(n){
        // 1. Pages toggle
        for(var i = 1; i <= 3; i++){
            var p = document.getElementById(pages[i]);
            if(p) p.classList.toggle("active", i === n);
        }

        // 2. Safe check agar stepLabel HTML mein ho ya na ho
        var stepLabel = document.getElementById("stepLabel");
        if(stepLabel) stepLabel.textContent = labels[n];

        var appMain = document.querySelector(".app-main");
        if(appMain) appMain.scrollTop = 0;

        // 3. Stepper Indicators (D1, D2, D3) ko Step n ke mutabiq Active/Complete karna
        for(var s = 1; s <= 3; s++){
            var stepItem = document.getElementById("D" + s);
            if(stepItem){
                // Current step aur pichle completed steps active/highlight rahenge
                stepItem.classList.toggle("active", s <= n);
            }
        }

        // 4. Page callbacks
        if(n === 2 && global.Page2 && global.Page2.enter){
            global.Page2.enter();
        }
        if(n === 3 && global.Page3 && global.Page3.enter){
            global.Page3.enter();
        }
    }

    function init(){
        if(global.Page1 && global.Page1.init) Page1.init();
        if(global.Page2 && global.Page2.init) Page2.init();
        if(global.Page3 && global.Page3.init) Page3.init();
        go(1);
    }

    global.CapApp = { go: go, init: init };
    document.addEventListener("DOMContentLoaded", init);
})(window);