// Installed app: when the local server is not running, say how to start it and
// reload by itself as soon as it answers.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const OFFLINE = `<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>rango</title>
<style>
:root { --bg: #f3f3f1; --card: #fbfbfa; --text: #1d1d1b; --muted: #6b6a65; --line: rgba(29,29,27,.1); }
@media (prefers-color-scheme: dark) { :root { --bg: #151514; --card: #1b1b1a; --text: #ebeae6; --muted: #9d9b95; --line: rgba(255,255,255,.08); } }
html, body { height: 100%; margin: 0; }
body { background: var(--bg); color: var(--text); font: 14px/1.6 -apple-system, "Segoe UI", sans-serif; display: grid; place-items: center; }
.c { max-width: 400px; margin: 16px; padding: 28px 28px 24px; text-align: center; background: var(--card); border: 1px solid var(--line); border-radius: 18px; }
b { display: block; font-size: 15px; font-weight: 600; margin-bottom: 6px; }
p { margin: 0; color: var(--muted); }
code { font: 12.5px ui-monospace, Consolas, monospace; padding: 2px 6px; border-radius: 6px; background: var(--line); color: var(--text); }
.w { margin-top: 18px; display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--muted); }
.s { width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid var(--line); border-top-color: var(--muted); animation: r 0.9s linear infinite; }
@keyframes r { to { transform: rotate(360deg); } }
</style></head><body><div class="c">
<b>rango n’est pas lancé</b>
<p>Ouvre-le avec le raccourci rango, ou tape <code>rango app</code> dans un terminal.</p>
<div class="w"><span class="s"></span>Cette fenêtre se recharge toute seule.</div>
</div><script>setInterval(() => fetch('/version.json', { cache: 'no-store' }).then((r) => { if (r.ok) location.reload(); }).catch(() => {}), 2000);</script></body></html>`;
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { 'content-type': 'text/html; charset=utf-8' } })));
});
