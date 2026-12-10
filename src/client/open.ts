// `rango open`: the app. A local server on 127.0.0.1 that serves the bundled UI,
// opens repos by link (cloning them for you), drives your own Claude Code and
// Codex in them, and relays team data from the hub over the pinned transport.
// Host/Origin are checked, a per-launch token is exchanged for an HttpOnly
// cookie, writes need a custom header, CSP is strict, and the UI renders all
// agent and teammate content as plain text.
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFile, spawn } from 'node:child_process';
import { call, target, HmError } from './transport.ts';
import type { Target } from './transport.ts';
import { findMembership, loadCache, saveCache } from './core.ts';
import { repoInfo, remoteUrl } from './git.ts';
import { HM_ENTRY } from './builder.ts';
import { decodeInvite } from '../shared/invite.ts';
import { VERSION } from '../shared/version.ts';
import type { Snapshot } from '../shared/types.ts';
import { listProjects, openProject, projectById, projectForRemote, folderChanges, gitView, gitAction, type GitActionName, discoverRepos, pickFolder, createLocalRepo, publishProject, workspaceLabel } from '../app/projects.ts';
import { createTerm, getTerm, listTerms, closeTerm, closeAllTerms } from '../app/terminal.ts';
import { WebSocketServer } from 'ws';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { release, type as osType } from 'node:os';
import { readJson, writeJson, stateDir, log } from './local.ts';
import { installedAppCached } from '../app/pwa.ts';
import { updateInfo, applyUpdate, restartServer } from '../app/update.ts';
import { findAgent, agentVersion } from '../app/agents.ts';
import { syncTeamSessions } from '../app/runner.ts';
import { createHub, ensureHubs, firewallBlocks, openFirewall } from '../app/teams.ts';
import { healClientLaunchers } from './clients.ts';
import { funnelAnswers, isFunnelUrl } from './funnel.ts';
import { addCollaborator, githubRepo, githubUserExists, isGithubLogin, peekRepo } from '../app/repo-access.ts';
import { agentsAvailable, createSession, getSession, listSessions, stopAll, continueInWorktree, renameSession, duplicateSession, deleteSession, removeProject, worktreeInfo, followBranch, checkImages, imagePath, validPermissionMode, DEFAULT_MODE, MAX_IMAGES, MAX_IMAGE_BYTES, markUiSeen, startRemoteLoop } from '../app/runner.ts';
import { remoteEnabled } from '../app/remote.ts';
import { listFolder } from '../app/files.ts';
import { modelsFor, modelLabel, validModel, validEffort, effortLabel } from '../app/models.ts';
import { setAppLang, L } from '../app/lang.ts';
import { commandsFor } from '../app/commands.ts';
import { askAside } from '../app/btw.ts';
import { planUsage } from '../app/usage.ts';

const UI_DIR = fileURLToPath(new URL(import.meta.url.endsWith('/dist/hm.js') ? './ui/' : '../ui/', import.meta.url));
const ASSETS: Record<string, [string, string]> = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.css': ['app.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/theme.js': ['theme.js', 'text/javascript; charset=utf-8'],
  '/vendor/xterm.js': ['vendor/xterm.js', 'text/javascript; charset=utf-8'],
  '/vendor/xterm.css': ['vendor/xterm.css', 'text/css; charset=utf-8'],
  '/vendor/addon-fit.js': ['vendor/addon-fit.js', 'text/javascript; charset=utf-8'],
};
// Static, non-sensitive files the browser fetches without cookies (install as an app).
const PUBLIC: Record<string, [string, string]> = {
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
};
// From a source checkout, vendor files come straight from node_modules.
const VENDOR_SRC: Record<string, string> = { 'vendor/xterm.js': '@xterm/xterm/lib/xterm.js', 'vendor/xterm.css': '@xterm/xterm/css/xterm.css', 'vendor/addon-fit.js': '@xterm/addon-fit/lib/addon-fit.js' };
function assetPath(rel: string) {
  const p = join(UI_DIR, rel);
  if (existsSync(p) || !VENDOR_SRC[rel]) return p;
  return createRequire(import.meta.url).resolve(VENDOR_SRC[rel]);
}
// Other names the page answers to (HM_UI_HOSTS, comma-separated): a rango on a server,
// reached through a private HTTPS proxy on the same machine such as `tailscale serve`.
// The server still listens on 127.0.0.1 only, and the sign-in link is still needed.
export const extraHosts = () => (process.env.HM_UI_HOSTS ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
// Scripts stay strict; inline styles are allowed because the terminal renderer (xterm.js) needs them.
const cspFor = (port: number) => `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ws://127.0.0.1:${port} ws://localhost:${port}${extraHosts().map((x) => ` wss://${x}`).join('')}; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

const BOOT = randomBytes(6).toString('hex');
const busyCount = () => listSessions().filter((x) => x.status === 'running' || x.status === 'permission').length;

export interface OpenSource { demo?: { target: Target }; persistent?: boolean }

class ApiError extends Error { status: number; code: string; constructor(status: number, code: string, msg: string) { super(msg); this.status = status; this.code = code; } }

// Team of a project: the membership enrolled for that clone (or the demo team).
function teamTarget(src: OpenSource, projectId?: string | null): { t: Target; m?: ReturnType<typeof findMembership> } | null {
  if (src.demo) return { t: src.demo.target };
  const p = projectId ? projectById(projectId) : listProjects().find((x) => { const i = repoInfo(x.path); return i && findMembership(i); });
  if (!p) return null;
  const info = repoInfo(p.path);
  const m = info ? findMembership(info) : undefined;
  return m ? { t: target(m), m } : null;
}

function runHm(args: string[], cwd: string, input?: string): Promise<{ code: number; out: string }> {
  return new Promise((res) => {
    const p = spawn(process.execPath, [...process.execArgv, HM_ENTRY, ...args], { cwd, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => res({ code: code ?? 1, out }));
    p.stdin.end(input ?? '');
  });
}

// The page is read once when the server starts: an older server never serves
// files that a newer install (npx updates in place) wrote to the same folder.
function loadAssets() {
  const files = new Map<string, Buffer>();
  for (const [route, [rel]] of Object.entries(ASSETS)) { try { files.set(route, readFileSync(assetPath(rel))); } catch { /* optional vendor file */ } }
  for (const [route, [rel]] of Object.entries(PUBLIC)) { try { files.set(route, readFileSync(join(UI_DIR, rel))); } catch { /* optional */ } }
  return files;
}

export async function startUi(src: OpenSource, port = 7490) {
  const files = loadAssets();
  // Persistent mode (rango app): the same secrets across restarts, so the installed app window stays signed in.
  const secretFile = join(stateDir(), 'app', 'secret.json');
  const saved = src.persistent ? readJson<{ launchToken: string; cookieSecret: string } | null>(secretFile, null) : null;
  const launchToken = saved?.launchToken ?? randomBytes(18).toString('base64url');
  const cookieSecret = saved?.cookieSecret ?? randomBytes(24).toString('base64url');
  if (src.persistent && !saved) writeJson(secretFile, { launchToken, cookieSecret });
  // Cookies ignore the port: every server on 127.0.0.1 shares one cookie jar. A
  // name of its own per secret keeps another hm server (`rango open`, a preview, a
  // test) from overwriting this one's cookie and signing the app window out.
  const cookieName = `hm_ui_${createHash('sha256').update(cookieSecret).digest('hex').slice(0, 12)}`;
  let actualPort = port;

  const send = (res: ServerResponse, status: number, body: string | Buffer, type: string, extra: Record<string, string> = {}) => {
    res.writeHead(status, {
      'content-type': type, 'content-security-policy': cspFor(actualPort), 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin', 'x-frame-options': 'DENY', ...extra,
    });
    res.end(body);
  };
  const json = (res: ServerResponse, status: number, data: unknown) => send(res, status, JSON.stringify(data), 'application/json; charset=utf-8');
  const authed = (req: IncomingMessage) => (req.headers.cookie ?? '').split(/;\s*/).includes(`${cookieName}=${cookieSecret}`);
  const proxied = (host: string) => extraHosts().includes(host.toLowerCase());
  const hostOk = (host: string) => host === `127.0.0.1:${actualPort}` || host === `localhost:${actualPort}` || proxied(host);
  // Behind the proxy the browser's origin is https://<name>, whether the proxy passes the
  // Host header on (tailscale serve does) or replaces it with 127.0.0.1:<port>.
  const originOk = (origin: string, host: string) => origin === `http://${host}` || extraHosts().some((x) => origin === `https://${x}`);
  // Messages can carry images (base64): they get a larger limit than other calls.
  const body = (req: IncomingMessage, limit = 256 * 1024) => new Promise<any>((resolve, reject) => {
    const chunks: Buffer[] = []; let size = 0;
    req.on('data', (c: Buffer) => { size += c.length; if (size > limit) { reject(new ApiError(413, 'HM_BODY_TOO_LARGE', L('message trop long', 'message too long'))); req.destroy(); return; } chunks.push(c); });
    req.on('end', () => { const b = Buffer.concat(chunks).toString('utf8'); try { resolve(b ? JSON.parse(b) : {}); } catch { reject(new ApiError(400, 'HM_BAD_REQUEST', L('JSON invalide', 'invalid JSON'))); } });
  });
  const MESSAGE_LIMIT = Math.ceil((MAX_IMAGES * MAX_IMAGE_BYTES * 4) / 3) + 1024 * 1024;
  const fail = (res: ServerResponse, e: unknown) => {
    if (e instanceof ApiError) return json(res, e.status, { code: e.code, message: e.message });
    if (e instanceof HmError) return json(res, e.transport ? 503 : e.status || 502, { code: e.code, message: e.message, transport: e.transport });
    const code = (e as any)?.code;
    if (typeof code === 'string' && code.startsWith('HM_')) return json(res, 400, { code, message: (e as any).message });
    return json(res, 500, { code: 'HM_INTERNAL', message: String((e as any)?.message ?? e) });
  };

  const server = createServer(async (req, res) => {
    const host = req.headers.host ?? '';
    if (!hostOk(host)) return send(res, 421, 'wrong host', 'text/plain');
    const origin = req.headers.origin;
    if (origin && !originOk(origin, host)) return send(res, 403, 'cross-origin request refused', 'text/plain');
    const secure = proxied(host) ? '; Secure' : '';
    const url = new URL(req.url ?? '/', `http://${host}`);

    if (req.method === 'GET' && url.pathname === '/' && url.searchParams.get('t')) {
      if (url.searchParams.get('t') !== launchToken) return send(res, 401, 'invalid link: run rango open again', 'text/plain');
      return send(res, 303, '', 'text/plain', { location: '/', 'set-cookie': `${cookieName}=${cookieSecret}; HttpOnly; SameSite=Strict; Path=/${src.persistent ? '; Max-Age=2592000' : ''}${secure}` });
    }
    const pub = req.method === 'GET' ? PUBLIC[url.pathname] : undefined;
    // `busy`: sessions mid-turn, so a newer `rango app` does not cut them off when it replaces this server.
    // `boot` changes on every start: the page reloads when it sees a new one after an update.
    if (req.method === 'GET' && url.pathname === '/version.json') return send(res, 200, JSON.stringify({ version: VERSION, boot: BOOT, busy: busyCount() }), 'application/json; charset=utf-8');
    if (pub && files.has(url.pathname)) {
      let file = files.get(url.pathname)!;
      // Installed from a server (HM_UI_HOSTS): its own name next to the laptop's rango ("rango · myserver").
      const label = extraHosts()[0]?.split(/[.:]/)[0];
      if (url.pathname === '/manifest.webmanifest' && label) {
        try { const mf = JSON.parse(file.toString('utf8')); mf.name = `${mf.name} · ${label}`; mf.short_name = `${mf.short_name} ${label}`; file = Buffer.from(JSON.stringify(mf)); } catch { /* served as it is */ }
      }
      return send(res, 200, file, pub[1], url.pathname === '/sw.js' ? { 'service-worker-allowed': '/' } : {});
    }
    if (!authed(req)) return send(res, 401, 'Open this page with the link printed by rango open.', 'text/plain; charset=utf-8');

    const asset = req.method === 'GET' ? ASSETS[url.pathname] : undefined;
    // Installed app: keep it signed in while it is used (the cookie lasts 30 days from the last visit).
    const slide: Record<string, string> = src.persistent && url.pathname === '/' ? { 'set-cookie': `${cookieName}=${cookieSecret}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure}` } : {};
    if (asset && files.has(url.pathname)) return send(res, 200, files.get(url.pathname)!, asset[1], slide);
    if (!url.pathname.startsWith('/api/')) return send(res, 404, 'not found', 'text/plain');
    setAppLang(req.headers['x-hm-lang']);
    if (req.headers['x-hm-visible'] !== '0') markUiSeen(); // someone is looking at the page
    if (req.method !== 'GET' && req.headers['x-hm-ui'] !== '1') return json(res, 403, { code: 'HM_FORBIDDEN', message: 'missing UI header' });

    try {
      const path = url.pathname;
      const m = (re: RegExp) => path.match(re);
      // ---- app
      if (req.method === 'GET' && path === '/api/app') {
        // `server`: a rango on a server (HM_UI_HOSTS) shows its Files tab where a laptop's shows Team.
        return json(res, 200, { projects: listProjects(), sessions: listSessions(), agents: agentsAvailable(), demo: !!src.demo, installed: !!installedAppCached(actualPort), update: src.demo ? null : updateInfo(), remote: remoteEnabled(), server: extraHosts().length > 0, workspace: workspaceLabel() });
      }
      // ---- files: on a server only, its folders one at a time, from the home folder down.
      if (req.method === 'GET' && path === '/api/files') {
        if (!extraHosts().length) throw new ApiError(404, 'HM_NOT_FOUND', L('Les fichiers ne s’affichent que sur un rango serveur.', 'Files only show on a server rango.'));
        try { return json(res, 200, listFolder(url.searchParams.get('path') ?? '', { hidden: url.searchParams.get('hidden') === '1' })); }
        catch (e: any) { throw new ApiError(e?.status ?? 400, e?.code ?? 'HM_BAD_REQUEST', e?.message ?? String(e)); }
      }
      if (req.method === 'POST' && path === '/api/app/update') {
        if (src.demo) return json(res, 400, { code: 'HM_DEMO', message: 'demo mode' });
        if (busyCount()) return json(res, 409, { code: 'HM_BUSY', message: 'an agent is still working' });
        const r = await applyUpdate();
        json(res, 200, { ok: true, ...r, restarting: true });
        restartServer(actualPort, close);
        return;
      }
      if (req.method === 'GET' && path === '/api/repos') return json(res, 200, { repos: discoverRepos(url.searchParams.get('refresh') === '1') });
      if (req.method === 'POST' && path === '/api/repos/pick') {
        const picked = await pickFolder();
        return json(res, 200, picked ? { path: picked } : { cancelled: true });
      }
      if (req.method === 'POST' && path === '/api/projects') {
        const b = await body(req);
        return json(res, 200, { project: await openProject(String(b.source ?? '')) });
      }
      // A new repo on this computer, then (now or later) on GitHub.
      if (req.method === 'POST' && path === '/api/projects/new') {
        if (src.demo) throw new ApiError(400, 'HM_DEMO', L('mode démo', 'demo mode'));
        const b = await body(req);
        const made = await createLocalRepo(String(b.name ?? ''));
        if (!b.publish || made.note) return json(res, 200, made);
        try { const pub = await publishProject(made.project.id, { visibility: b.visibility === 'public' ? 'public' : 'private' }); return json(res, 200, { project: pub.project, url: pub.url }); }
        catch (e: any) { return json(res, 200, { project: made.project, publishError: { code: e?.code, message: e?.message } }); } // the repo exists either way
      }
      // Out of the sidebar only: the folder and its sessions stay, and come back when it is opened again.
      let pm = m(/^\/api\/projects\/([\w-]+)$/);
      if (req.method === 'DELETE' && pm) return json(res, 200, { removed: removeProject(pm[1]).id });
      pm = m(/^\/api\/projects\/([\w-]+)\/publish$/);
      if (req.method === 'POST' && pm) {
        if (src.demo) throw new ApiError(400, 'HM_DEMO', L('mode démo', 'demo mode'));
        const b = await body(req);
        return json(res, 200, await publishProject(pm[1], { name: b.name ? String(b.name) : undefined, visibility: b.visibility === 'public' ? 'public' : 'private' }));
      }
      if (req.method === 'GET' && path === '/api/models') {
        const agent = url.searchParams.get('agent') === 'codex' ? 'codex' : 'claude';
        return json(res, 200, agentsAvailable()[agent] ? await modelsFor(agent) : { default: {}, models: [] });
      }
      // The plan's limits (5 hours, weekly), shown next to the send button like Claude Desktop.
      if (req.method === 'GET' && path === '/api/usage') {
        return json(res, 200, { usage: !src.demo && agentsAvailable().claude ? await planUsage(url.searchParams.get('fresh') === '1') : null });
      }
      // The composer's "/" menu: the user's skills and Claude Code's commands for that folder.
      if (req.method === 'GET' && path === '/api/commands') {
        const sid = url.searchParams.get('session'), pid = url.searchParams.get('project');
        const s = sid ? getSession(sid) : null;
        const agent = s ? s.meta.agent : url.searchParams.get('agent') === 'codex' ? 'codex' : 'claude';
        const cwd = s ? s.meta.cwd : pid ? projectById(pid)?.path : undefined;
        if (!cwd) throw new ApiError(404, 'HM_PROJECT_UNKNOWN', L('projet inconnu', 'unknown project'));
        return json(res, 200, { commands: agent === 'claude' && !src.demo && agentsAvailable().claude ? await commandsFor(cwd) : [] });
      }
      // ---- sessions
      if (req.method === 'POST' && path === '/api/sessions') {
        const b = await body(req, MESSAGE_LIMIT);
        const images = checkImages(b.images);
        if (b.model != null && b.model !== 'default' && !validModel(b.model)) throw new ApiError(400, 'HM_MODEL_INVALID', L('modèle invalide', 'invalid model'));
        if (b.effort != null && b.effort !== 'default' && !validEffort(b.effort)) throw new ApiError(400, 'HM_EFFORT_INVALID', L('effort invalide', 'invalid effort'));
        if (b.permissionMode != null && !validPermissionMode(b.permissionMode)) throw new ApiError(400, 'HM_MODE_INVALID', L('mode invalide', 'invalid mode'));
        const s = createSession(String(b.projectId), b.agent === 'codex' ? 'codex' : 'claude', !!b.isolated, b.model ?? null, b.effort ?? null, b.permissionMode ?? null);
        const text = typeof b.text === 'string' ? b.text : '';
        if (text.trim() || images.length) s.send(text, images);
        return json(res, 200, { session: s.meta });
      }
      let mm = m(/^\/api\/sessions\/([\w-]+)(\/\w+)?$/);
      if (mm) {
        const s = getSession(mm[1]);
        if (!s) throw new ApiError(404, 'HM_SESSION_UNKNOWN', L('session inconnue', 'unknown session'));
        const action = mm[2] ?? '';
        if (req.method === 'GET' && action === '') return json(res, 200, { meta: s.meta, items: s.items });
        if (req.method === 'PATCH' && action === '') { const b = await body(req); return json(res, 200, { meta: renameSession(s.meta.id, String(b.title ?? '')).meta }); }
        if (req.method === 'DELETE' && action === '') {
          const r = await deleteSession(s.meta.id, { worktree: url.searchParams.get('worktree') === '1' });
          return json(res, 200, { deleted: !!r, worktree: r?.worktree ?? null });
        }
        if (req.method === 'GET' && action === '/worktree') return json(res, 200, { worktree: worktreeInfo(s.meta.id) });
        if (req.method === 'POST' && action === '/duplicate') return json(res, 200, { session: duplicateSession(s.meta.id).meta });
        if (req.method === 'GET' && action === '/events') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-content-type-options': 'nosniff' });
          const from = Number(url.searchParams.get('from') ?? s.items.length);
          for (let i = from; i < s.items.length; i++) res.write(`event: item\ndata: ${JSON.stringify({ index: i, item: s.items[i] })}\n\n`);
          res.write(`event: meta\ndata: ${JSON.stringify(s.meta)}\n\n`);
          const l = (ev: any) => res.write(ev.meta ? `event: meta\ndata: ${JSON.stringify(ev.meta)}\n\n` : `event: item\ndata: ${JSON.stringify(ev)}\n\n`);
          s.listeners.add(l);
          const ka = setInterval(() => res.write(': keep-alive\n\n'), 15000);
          req.on('close', () => { clearInterval(ka); s.listeners.delete(l); });
          return;
        }
        if (req.method === 'POST' && action === '/message') {
          const b = await body(req, MESSAGE_LIMIT);
          const images = checkImages(b.images);
          // Writing here takes it back from the Claude app (quietly when rango sent it there itself).
          if (s.meta.remote) await s.fromRemote(!!s.meta.remote.auto);
          s.send(String(b.text ?? ''), images);
          return json(res, 200, { ok: true });
        }
        // The Claude app (Remote Control): hand the conversation over, or take it back.
        if (req.method === 'POST' && action === '/remote') { await s.toRemote(); return json(res, 200, { meta: s.meta }); }
        if (req.method === 'POST' && action === '/local') { await s.fromRemote(); return json(res, 200, { meta: s.meta }); }
        if (req.method === 'POST' && action === '/permission') { const b = await body(req); return json(res, 200, { ok: s.answerPermission(String(b.requestId), !!b.allow) }); }
        if (req.method === 'POST' && action === '/interrupt') { s.interrupt(); return json(res, 200, { ok: true }); }
        if (req.method === 'POST' && action === '/mode') { const b = await body(req); s.setPermissionMode(b.mode); return json(res, 200, { meta: s.meta }); }
        if (req.method === 'POST' && action === '/btw') {
          // A side question: one JSON line per piece of the answer, then done (or error).
          if (s.meta.agent !== 'claude') throw new ApiError(400, 'HM_BTW_CLAUDE', L('/btw marche avec les sessions Claude.', '/btw works with Claude sessions.'));
          const b = await body(req, MESSAGE_LIMIT);
          const text = String(b.text ?? '').trim();
          if (!text) throw new ApiError(400, 'HM_EMPTY', L('Question vide.', 'Empty question.'));
          const history = Array.isArray(b.history) ? b.history.slice(-6).map((t: any) => ({ q: String(t?.q ?? ''), a: String(t?.a ?? '') })) : [];
          res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
          const line = (o: unknown) => { if (!res.writableEnded) res.write(JSON.stringify(o) + '\n'); };
          const aside = askAside(s.meta, text, history, (t) => line({ t: 'text', text: t }));
          res.on('close', () => aside.cancel()); // the page closed the aside
          try { await aside.done; line({ t: 'done' }); } catch (e: any) { line({ t: 'error', message: e?.message ?? String(e) }); }
          res.end();
          return;
        }
        if (req.method === 'POST' && action === '/model') {
          // { model?, effort? }: a key left out stays; null or "default" = the CLI's default.
          const b = await body(req);
          const change: { model?: string | null; effort?: string | null } = {};
          const val = (v: unknown) => (v == null || v === 'default' ? null : v);
          if ('model' in b) { const v = val(b.model); if (v !== null && !validModel(v)) throw new ApiError(400, 'HM_MODEL_INVALID', L('modèle invalide', 'invalid model')); change.model = v; }
          if ('effort' in b) { const v = val(b.effort); if (v !== null && !validEffort(v)) throw new ApiError(400, 'HM_EFFORT_INVALID', L('effort invalide', 'invalid effort')); change.effort = v; }
          const model = 'model' in change ? change.model : s.meta.model ?? null;
          const effort = 'effort' in change ? change.effort : s.meta.effort ?? null;
          const label = await modelLabel(s.meta.agent, model ?? undefined);
          const what = model ? label : L(`par défaut${label ? ` (${label})` : ''}`, `default${label ? ` (${label})` : ''}`);
          s.configure(change, `${L(`Modèle : ${what}`, `Model: ${what}`)}${effort ? ` · effort ${effortLabel(effort)}` : ''}`);
          return json(res, 200, { meta: s.meta });
        }
      }
      mm = m(/^\/api\/sessions\/([\w-]+)\/images\/([\w-]+\.(png|jpg|gif|webp))$/);
      if (req.method === 'GET' && mm) {
        const file = imagePath(mm[1], mm[2]);
        if (!file) throw new ApiError(404, 'HM_IMAGE_UNKNOWN', L('image inconnue', 'unknown image'));
        const type = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }[mm[3]]!;
        return send(res, 200, readFileSync(file), type, { 'cache-control': 'private, max-age=31536000, immutable' });
      }
      // ---- session details (environment, context like Claude Code Desktop)
      mm = m(/^\/api\/sessions\/([\w-]+)\/worktree$/);
      if (req.method === 'POST' && mm) return json(res, 200, { session: continueInWorktree(mm[1]).meta });
      mm = m(/^\/api\/sessions\/([\w-]+)\/(context|info|compact)$/);
      if (mm) {
        const s = getSession(mm[1]);
        if (!s) throw new ApiError(404, 'HM_SESSION_UNKNOWN', L('session inconnue', 'unknown session'));
        if (req.method === 'GET' && mm[2] === 'context') return json(res, 200, await s.contextInfo());
        if (req.method === 'POST' && mm[2] === 'compact') { if (s.meta.remote) await s.fromRemote(!!s.meta.remote.auto); s.send('/compact'); return json(res, 200, { ok: true }); }
        if (req.method === 'GET' && mm[2] === 'info') {
          const p = projectById(s.meta.projectId);
          let osName = `${osType()} ${release()}`;
          try { osName = readFileSync('/etc/os-release', 'utf8').match(/^PRETTY_NAME="?([^"\n]+)/m)?.[1] ?? osName; } catch { /* not linux */ }
          const agentPath = findAgent(s.meta.agent);
          const agentVer = agentPath ? await agentVersion(agentPath) : null;
          return json(res, 200, { os: osName, project: p?.name, projectPath: p?.path, cwd: s.meta.cwd, branch: s.meta.branch, agent: s.meta.agent, agentPath, agentVersion: agentVer, isolated: s.meta.isolated, permissionMode: s.meta.agent === 'claude' ? s.meta.permissionMode ?? DEFAULT_MODE : 'workspace-write', model: s.meta.context?.model ?? null, effort: s.meta.effort ?? null });
        }
      }
      // ---- git (project folder, or the session's folder)
      const gitCwd = () => {
        const sid = url.searchParams.get('session'); const pid = url.searchParams.get('project');
        const cwd = sid ? getSession(sid)?.meta.cwd : pid ? projectById(pid)?.path : undefined;
        if (!cwd) throw new ApiError(404, 'HM_PROJECT_UNKNOWN', L('projet inconnu', 'unknown project'));
        return cwd;
      };
      if (req.method === 'GET' && path === '/api/git') return json(res, 200, await gitView(gitCwd(), { fetch: url.searchParams.get('fetch') === '1' }));
      if (req.method === 'GET' && path === '/api/diff') return json(res, 200, folderChanges(gitCwd()));
      mm = m(/^\/api\/git\/(pull|push|merge|restart)$/);
      if (req.method === 'POST' && mm) {
        const cwd = gitCwd();
        const r = await gitAction(cwd, mm[1] as GitActionName);
        if (r.branch) followBranch(cwd, r.branch);
        return json(res, 200, r);
      }
      // ---- terminals
      if (req.method === 'GET' && path === '/api/terms') return json(res, 200, { terms: listTerms() });
      if (req.method === 'POST' && path === '/api/terms') {
        const b = await body(req);
        const cwd = b.sessionId ? getSession(String(b.sessionId))?.meta.cwd : b.projectId ? projectById(String(b.projectId))?.path : undefined;
        if (!cwd) throw new ApiError(400, 'HM_PROJECT_UNKNOWN', L('choisis un projet', 'choose a project'));
        const kind = b.kind === 'claude' || b.kind === 'codex' ? b.kind : 'shell';
        return json(res, 200, { term: createTerm(kind, cwd, Number(b.cols) || 100, Number(b.rows) || 30) });
      }
      mm = m(/^\/api\/terms\/([\w-]+)$/);
      if (req.method === 'DELETE' && mm) { closeTerm(mm[1]); return json(res, 200, { ok: true }); }
      // ---- team (per project)
      if (req.method === 'GET' && path === '/api/team') {
        const tt = teamTarget(src, url.searchParams.get('project'));
        if (!tt) return json(res, 200, { team: null });
        try {
          // The host also gets the roster: who joined, who is still invited, to revoke from the panel.
          const [snapshot, roster] = await Promise.all([
            call<Snapshot>(tt.t, 'GET', '/v1/snapshot', undefined, 3000),
            src.demo || tt.m?.isHost ? call<{ members: unknown[]; pendingInvites: unknown[] }>(tt.t, 'GET', '/v1/members', undefined, 3000).catch(() => undefined) : undefined,
          ]);
          if (tt.m) saveCache(tt.m, snapshot);
          // Private GitHub repo: the Invite button can add the teammate's account to it.
          const full = githubRepo(projectById(String(url.searchParams.get('project')))?.remote);
          const repo = src.demo ? { private: true, admin: true } : full && roster ? peekRepo(full) : null;
          return json(res, 200, { team: { connected: true, snapshot, roster, repo, at: Date.now(), hubUrl: tt.t.hubUrl } });
        } catch (e) {
          const c = tt.m && e instanceof HmError && e.transport ? loadCache(tt.m) : null;
          return json(res, 200, { team: c ? { connected: false, snapshot: c.snapshot, at: c.at, hubUrl: tt.t.hubUrl } : { connected: false, snapshot: null, error: (e as any)?.code } });
        }
      }
      mm = m(/^\/api\/team\/(session|contract)\/(.+)$/);
      if (req.method === 'GET' && mm) {
        const tt = teamTarget(src, url.searchParams.get('project'));
        if (!tt) throw new ApiError(404, 'HM_NO_TEAM', L('ce projet n’est relié à aucune équipe', 'this project is not linked to a team'));
        const ref = encodeURIComponent(decodeURIComponent(mm[2]));
        return json(res, 200, await call(tt.t, 'GET', mm[1] === 'session' ? `/v1/sessions/${ref}/card` : `/v1/contracts/${ref}`, undefined, 3000));
      }
      if (req.method === 'PUT' && path === '/api/team/brief') {
        const b = await body(req);
        const tt = teamTarget(src, b.projectId);
        if (!tt) throw new ApiError(404, 'HM_NO_TEAM', L('ce projet n’est relié à aucune équipe', 'this project is not linked to a team'));
        if (!b.force) {
          const cur = await call<{ brief: Snapshot['brief'] }>(tt.t, 'GET', '/v1/brief', undefined, 3000);
          if ((cur.brief?.version ?? 0) !== (b.baseVersion ?? 0)) return json(res, 409, { code: 'HM_BRIEF_CONFLICT', current: cur.brief });
        }
        return json(res, 200, await call(tt.t, 'PUT', '/v1/brief', { text: String(b.text ?? '') }, 3000));
      }
      if (req.method === 'POST' && path === '/api/team/join') {
        const b = await body(req);
        let inv;
        try { inv = decodeInvite(String(b.invite ?? '')); } catch { throw new ApiError(400, 'HM_INVITE_INVALID', L('Invitation illisible : copie la ligne entière.', 'Unreadable invitation: copy the whole line.')); }
        const p = inv.r ? await projectForRemote(inv.r) : b.projectId ? projectById(String(b.projectId)) : null;
        if (!p) throw new ApiError(400, 'HM_PROJECT_NEEDED', L('Cette invitation ne nomme pas de repo : ouvre d’abord le repo, puis colle l’invitation dedans.', 'This invitation names no repo: open the repo first, then paste the invitation in it.'));
        const r = await runHm(['join', '--invite-stdin', '--yes'], p.path, String(b.invite));
        if (r.code !== 0) throw new ApiError(400, (r.out.match(/HM_[A-Z_]+/) ?? ['HM_JOIN_FAILED'])[0], r.out.replace(/hm1\.[\w-]+/g, 'hm1.…').trim().split('\n').slice(-3).join(' '));
        return json(res, 200, { project: p, output: r.out.replace(/hm1\.[\w-]+/g, 'hm1.…') });
      }
      // Create a team for a repo: this computer hosts it (a hub the app keeps running), you join as host.
      if (req.method === 'POST' && path === '/api/team/create') {
        if (src.demo) throw new ApiError(400, 'HM_DEMO', L('mode démo', 'demo mode'));
        const b = await body(req);
        const p = projectById(String(b.projectId));
        if (!p) throw new ApiError(404, 'HM_PROJECT_UNKNOWN', L('projet inconnu', 'unknown project'));
        const info = repoInfo(p.path);
        if (info && findMembership(info)) throw new ApiError(409, 'HM_ALREADY_TEAM', L('Ce repo est déjà relié à une équipe.', 'This repo is already linked to a team.'));
        const name = String(b.name ?? '').trim() || p.name;
        if (!/^[\p{L}\p{N} ._-]{1,40}$/u.test(name)) throw new ApiError(400, 'HM_BAD_NAME', L('nom d’équipe invalide', 'invalid team name'));
        // Teammates get the code from GitHub: the repo needs its remote before a team makes sense.
        if (!info || !remoteUrl(info.toplevel, 'origin')) throw new ApiError(400, 'HM_NO_ORIGIN', L('Ce repo n’est pas encore sur GitHub : crée-le sur GitHub, pousse-le (git push -u origin main), invite tes coéquipiers dessus, puis crée l’équipe.', 'This repo is not on GitHub yet: create it on GitHub, push it (git push -u origin main), invite your teammates to it, then create the team.'));
        const hub = await createHub(name, p.path);
        const r = await runHm(['join', '--invite-stdin', '--yes', '--no-app'], p.path, hub.invite);
        if (r.code !== 0) hub.stop();
        if (r.code !== 0) throw new ApiError(400, (r.out.match(/HM_[A-Z_]+/) ?? ['HM_JOIN_FAILED'])[0], r.out.replace(/hm1\.[\w-]+/g, 'hm1.…').trim().split('\n').slice(-3).join(' '));
        return json(res, 200, { port: hub.rec.port, firewall: firewallBlocks(hub.rec.port), natWarning: hub.natWarning });
      }
      if (req.method === 'POST' && path === '/api/team/firewall') return json(res, 200, { ok: openFirewall() });
      if (req.method === 'POST' && path === '/api/team/invite') {
        const b = await body(req);
        const p = projectById(String(b.projectId));
        if (!p) throw new ApiError(404, 'HM_PROJECT_UNKNOWN', L('projet inconnu', 'unknown project'));
        const name = String(b.name ?? '').trim();
        if (!/^[\p{L}\p{N} ._-]{1,40}$/u.test(name)) throw new ApiError(400, 'HM_BAD_NAME', L('prénom invalide', 'invalid name'));
        // remote: the line works from anywhere, through Tailscale Funnel on this computer.
        // Private repo: their GitHub account is added at the same time (the name is their GitHub username).
        const full = b.addToRepo ? githubRepo(p.remote) : null;
        // The private repo needs their real GitHub account: check it before making a line nobody can use.
        if (full && !src.demo) {
          if (!isGithubLogin(name)) throw new ApiError(400, 'HM_NOT_GITHUB_LOGIN', L(`« ${name} » n’est pas un pseudo GitHub (lettres, chiffres et tirets, sans espace) : c’est son compte GitHub qui reçoit l’accès au repo privé.`, `“${name}” is not a GitHub username (letters, digits and dashes, no spaces): their GitHub account is what gets access to the private repo.`));
          if (await githubUserExists(name) === false) throw new ApiError(400, 'HM_GITHUB_UNKNOWN', L(`Aucun compte GitHub « ${name} » : vérifie son pseudo (https://github.com/${name}).`, `No GitHub account “${name}”: check their username (https://github.com/${name}).`));
        }
        const [r, repo] = await Promise.all([
          // The demo shows the panel with a line that joins nothing.
          src.demo ? { code: 0, out: `npx rango-app@latest join hm1.demo${Buffer.from(name).toString('base64url')}` } : runHm(['invite', name, ...(b.remote ? ['--via', 'funnel'] : [])], p.path),
          !full ? null : !isGithubLogin(name) ? 'failed' as const : src.demo ? 'invited' as const : addCollaborator(full, name),
        ]);
        // The line that also installs Node.js if needed; the npx one for teammates who have it.
        const npxLine = r.out.match(/npx rango-app(?:@latest)? join hm1\.[\w-]+/)?.[0];
        const line = r.out.match(/curl -fsSL \S+\/scripts\/rango\.sh \| sh -s -- hm1\.[\w-]+/)?.[0] ?? npxLine;
        if (r.code !== 0 || !line) throw new ApiError(400, (r.out.match(/HM_[A-Z_]+/) ?? ['HM_INVITE_FAILED'])[0], r.out.trim().split('\n').slice(-2).join(' '));
        const unverified = r.out.match(/HM_FUNNEL_UNVERIFIED (https:\/\/\S+)/);
        return json(res, 200, { line, npxLine: npxLine !== line ? npxLine : undefined, remote: !!b.remote, unverified: !!unverified, funnelUrl: unverified?.[1], repo, repoUrl: full ? `https://github.com/${full}/settings/access` : null });
      }
      // The page checks again until the Funnel address answers (the first time it takes a few minutes).
      if (req.method === 'POST' && path === '/api/team/funnel-check') {
        const b = await body(req);
        const tt = teamTarget(src, b.projectId);
        if (!tt) throw new ApiError(404, 'HM_NO_TEAM', L('ce projet n’est relié à aucune équipe', 'this project is not linked to a team'));
        const u = String(b.url ?? '');
        if (!isFunnelUrl(u)) throw new ApiError(400, 'HM_BAD_URL', L('adresse Funnel invalide', 'invalid Funnel address'));
        const r = await funnelAnswers(u, tt.t.fingerprint);
        return json(res, 200, { ok: r === true, wrong: r === 'wrong' });
      }
      if (req.method === 'POST' && path === '/api/team/invite/cancel') {
        const b = await body(req);
        const tt = teamTarget(src, b.projectId);
        if (!tt) throw new ApiError(404, 'HM_NO_TEAM', L('ce projet n’est relié à aucune équipe', 'this project is not linked to a team'));
        const name = String(b.name ?? '').trim();
        if (!name || name.length > 40) throw new ApiError(400, 'HM_BAD_NAME', L('prénom invalide', 'invalid name'));
        try { return json(res, 200, await call<{ cancelled: boolean }>(tt.t, 'POST', `/v1/invites/${encodeURIComponent(name)}/cancel`, {}, 3000)); }
        catch (e) { if (e instanceof HmError && e.status === 404) throw new ApiError(409, 'HM_HUB_OUTDATED', L('Ton hub d’équipe date d’avant ce bouton : relance l’appli, il se met à jour au démarrage.', 'Your team hub predates this button: restart the app, it updates itself on startup.')); throw e; }
      }
      if (req.method === 'POST' && path === '/api/team/revoke') {
        const b = await body(req);
        const tt = teamTarget(src, b.projectId);
        if (!tt) throw new ApiError(404, 'HM_NO_TEAM', L('ce projet n’est relié à aucune équipe', 'this project is not linked to a team'));
        const name = String(b.name ?? '').trim();
        if (!name || name.length > 40) throw new ApiError(400, 'HM_BAD_NAME', L('prénom invalide', 'invalid name'));
        return json(res, 200, await call<{ revoked: boolean }>(tt.t, 'POST', `/v1/members/${encodeURIComponent(name)}/revoke`, {}, 3000));
      }
      return json(res, 404, { code: 'HM_NOT_FOUND', message: `unknown API route: ${req.method} ${path} (rango ${VERSION}; restart with rango app)` });
    } catch (e) { return fail(res, e); }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    const host = req.headers.host ?? '';
    const ok = hostOk(host) && !!req.headers.origin && originOk(req.headers.origin, host) && authed(req);
    const mm = (req.url ?? '').match(/^\/api\/terms\/([\w-]+)\/ws$/);
    const t = mm ? getTerm(mm[1]) : undefined;
    if (!ok || !t) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.send(t.backlog());
      const l = (d: Buffer | null) => { if (d) ws.send(d); else ws.close(); };
      t.listeners.add(l);
      ws.on('message', (raw) => {
        try {
          const m = JSON.parse(String(raw));
          if (m.t === 'i' && typeof m.d === 'string') t.write(m.d);
          else if (m.t === 'r') t.resize(Number(m.c), Number(m.r));
        } catch { /* ignore malformed */ }
      });
      ws.on('close', () => t.listeners.delete(l));
    });
  });

  // A rango on a server: conversations go to the Claude app when nobody looks at the page.
  if (!src.demo) startRemoteLoop();
  // The team sees this app's sessions while it runs (not only while an agent works).
  let sync: NodeJS.Timeout | null = null;
  if (!src.demo && process.env.HM_NO_TEAM_SYNC !== '1') {
    setTimeout(() => {
      // An app updated in place may run newer code than the hooks Claude was given at join: point them here.
      if (src.persistent) { try { const r = healClientLaunchers(); if (r) log(`hooks now run ${r}`); } catch (e) { log(`hooks not updated: ${e}`); } }
      // The teams this computer hosts come back with the app.
      if (src.persistent) void ensureHubs().then((n) => { if (n) log(`started ${n} hub(s)`); }).catch((e) => log(`hubs: ${e}`));
      void syncTeamSessions();
    }, 1500).unref();
    sync = setInterval(() => { void syncTeamSessions(); }, 120_000); sync.unref();
  }
  const close = () => new Promise<void>((r) => { if (sync) clearInterval(sync); stopAll(); closeAllTerms(); wss.close(); server.closeAllConnections?.(); server.close(() => r()); });
  await new Promise<void>((resolve, reject) => {
    server.once('error', (e: any) => {
      if (e?.code === 'EADDRINUSE' && port !== 0) { server.listen(0, '127.0.0.1'); server.once('listening', () => resolve()); }
      else reject(e);
    });
    server.listen(port, '127.0.0.1', () => resolve());
  });
  actualPort = (server.address() as any).port;
  return { url: `http://127.0.0.1:${actualPort}/?t=${launchToken}`, urls: extraHosts().map((x) => `https://${x}/?t=${launchToken}`), port: actualPort, close };
}

export function openBrowser(url: string) {
  let wsl = false;
  try { wsl = readFileSync('/proc/sys/kernel/osrelease', 'utf8').toLowerCase().includes('microsoft'); } catch { /* not linux */ }
  const [cmd, args, cwd] = process.platform === 'darwin' ? ['open', [url], undefined]
    : wsl ? ['cmd.exe', ['/c', 'start', '""', url], '/mnt/c']
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url], undefined]
    : ['xdg-open', [url], undefined];
  execFile(cmd as string, args as string[], { cwd: cwd as string | undefined }, () => { /* the URL is printed anyway */ });
}

// --demo: an in-memory team with three people, so the team panel has something to show.
export async function startDemoHub() {
  const { startHub } = await import('../hub/main.ts');
  const h = await startHub({ dev: true, port: 0, dataDir: mkdtempSync(join(tmpdir(), 'hm-demo-')), quiet: true, teamName: 'demo' });
  const db = h.db;
  const team = db.team()!;
  const join_ = (name: string, host = false) => {
    const r = db.redeem(db.createInvite(team.id, name, host, 3600, null), randomBytes(12).toString('hex'));
    return { token: r.token, m: db.memberByToken(r.token)! };
  };
  const me = join_('host', true);
  const ines = join_('ines');
  const malik = join_('malik');
  const nowIso = new Date().toISOString();
  db.registerSession(ines.m, { sessionId: 'demo-ines-1', agent: 'claude', worktreeId: 'w-ines', branch: 'ines/predict' });
  db.registerSession(malik.m, { sessionId: 'demo-malik-1', agent: 'codex', worktreeId: 'w-malik', branch: 'malik/api' });
  const diff = ['diff --git a/model/artifacts/severity_model.json b/model/artifacts/severity_model.json', '--- a/model/artifacts/severity_model.json', '+++ b/model/artifacts/severity_model.json', '@@ -1,6 +1,7 @@', ' {', '   "features": [', '     "wrist_mvmnt_x_median",', '-    "aperiodicity_trimmed",', '+    "aperiodicity_denoised",', '+    "tap_confidence",', '     "wrist_mvmnt_y_max",'].join('\n') + '\n';
  db.ingestCard(ines.m, {
    sessionId: 'demo-ines-1', worktreeId: 'w-ines', obs: 1, branch: 'ines/predict', head: 'a1b2c3d4e5', snapshotAt: nowIso, complete: true,
    task: 'Ajoute la confiance du tap au modèle de sévérité', github: 'ines-b',
    title: 'contrat modifié : model/artifacts/severity_model.json', filesChanged: ['model/artifacts/severity_model.json', 'model/score.py'], filesMore: 0,
    commits: [{ sha: 'a1b2c3d4e5f6', subject: 'Ajoute tap_confidence au modèle' }], rewritten: false, contractListHash: 'demo',
    contracts: [{ path: 'model/artifacts/severity_model.json', status: 'modified', plus: 2, minus: 1, diffHash: 'demo-h1', diff, truncated: false, uncommitted: true }],
  });
  const apiDiff = ['diff --git a/app/server.py b/app/server.py', '--- a/app/server.py', '+++ b/app/server.py', '@@ -109,7 +109,8 @@', ' @app.post("/api/score")', ' def score(payload: Taps):', '-    return {"severity": s, "zone": z}', '+    return {"severity": s, "zone": z,', '+            "confidence": c}'].join('\n') + '\n';
  db.ingestCard(malik.m, {
    sessionId: 'demo-malik-1', worktreeId: 'w-malik', obs: 1, branch: 'malik/api', head: 'f6e5d4c3b2', snapshotAt: nowIso, complete: true,
    task: 'Renvoie la confiance dans /api/score', github: 'malik-d',
    title: 'contrat modifié : app/server.py', filesChanged: ['app/server.py', 'tests/test_pipeline.py'], filesMore: 0,
    commits: [{ sha: 'f6e5d4c3b2a1', subject: 'Renvoie la confiance dans /api/score' }], rewritten: false, contractListHash: 'demo',
    contracts: [{ path: 'app/server.py', status: 'modified', plus: 2, minus: 1, diffHash: 'demo-h2', diff: apiDiff, truncated: false, uncommitted: false, commit: 'f6e5d4c3b2a1' }],
  });
  // A second session for Inès, in a worktree: the sidebar groups both under her.
  db.registerSession(ines.m, { sessionId: 'demo-ines-2', agent: 'claude', worktreeId: 'w-ines-2', branch: 'hm/claude-4f2a9c' });
  db.ingestCard(ines.m, {
    sessionId: 'demo-ines-2', worktreeId: 'w-ines-2', obs: 1, branch: 'hm/claude-4f2a9c', head: 'c3d4e5f6a7', snapshotAt: nowIso, complete: true,
    task: 'Nettoie les features inutilisées', github: 'ines-b', title: 'aucun changement', filesChanged: [], filesMore: 0, commits: [], rewritten: false, contractListHash: 'demo', contracts: [],
  });
  db.setState(ines.m, 'demo-ines-2', 'waiting', 1);
  // Malik also works in a worktree that exists only on his laptop (not pushed).
  db.registerSession(malik.m, { sessionId: 'demo-malik-2', agent: 'claude', worktreeId: 'w-malik-2', branch: 'hm/claude-9e1d07' });
  db.ingestCard(malik.m, {
    sessionId: 'demo-malik-2', worktreeId: 'w-malik-2', obs: 1, branch: 'hm/claude-9e1d07', head: 'e1d07aa', snapshotAt: nowIso, complete: true,
    task: 'Cache les réponses de /api/score', github: 'malik-d', title: '2 fichiers modifiés', filesChanged: ['app/cache.py', 'app/server.py'], filesMore: 0, commits: [], rewritten: false, contractListHash: 'demo', contracts: [],
  });
  db.setState(malik.m, 'demo-malik-2', 'working', 1);
  db.setState(ines.m, 'demo-ines-1', 'working', 1);
  db.setState(malik.m, 'demo-malik-1', 'waiting', 1);
  db.setBrief(me.m, "Objectif : démo jouable à 21 h.\nInès : modèle (model/). Malik : API (app/server.py). Moi : front (web/).\nNe pas renommer les champs de /api/score sans prévenir.");
  return { hub: h, target: { hubUrl: h.url, fingerprint: '', token: me.token } as Target };
}
