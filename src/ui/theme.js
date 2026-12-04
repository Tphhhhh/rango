// Before the first paint: the theme this viewer picked with the sun/moon button
// (app.js keeps it up to date). Without a choice, the page follows the system.
try { const t = localStorage.getItem('hm.theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch { /* storage blocked */ }
