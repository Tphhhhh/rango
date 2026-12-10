import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { startDemoHub, startUi } from '../src/client/open.ts';

test('rango open: gates (host, token, origin, header), projects by path, team relay, brief conflicts', async () => {
  const state = mkdtempSync(join(tmpdir(), 'hm-open-'));
  const prev = { s: process.env.HM_STATE_DIR, c: process.env.HM_CONFIG_DIR, w: process.env.HM_WORKSPACE };
  process.env.HM_STATE_DIR = join(state, 'state'); process.env.HM_CONFIG_DIR = join(state, 'cfg'); process.env.HM_WORKSPACE = join(state, 'ws');
  const repo = join(state, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  const demo = await startDemoHub();
  const ui = await startUi({ demo: { target: demo.target } }, 0);
  const base = `http://127.0.0.1:${ui.port}`;
  try {
    assert.equal((await fetch(`${base}/api/app`)).status, 401, 'no cookie');
    assert.equal((await fetch(`${base}/?t=wrong`, { redirect: 'manual' })).status, 401, 'bad token');
    const ex = await fetch(ui.url, { redirect: 'manual' });
    assert.equal(ex.status, 303);
    assert.equal(ex.headers.get('location'), '/', 'token removed from the URL');
    const cookie = ex.headers.get('set-cookie')!.split(';')[0];
    assert.match(ex.headers.get('set-cookie')!, /HttpOnly; SameSite=Strict/);
    // Cookies ignore the port: a second hm server on 127.0.0.1 gets a cookie of
    // its own name, so signing in there does not sign this window out.
    const other = await startUi({}, 0);
    try {
      const otherCookie = (await fetch(other.url, { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0];
      assert.notEqual(otherCookie.split('=')[0], cookie.split('=')[0], 'one cookie name per server');
      const jar = `${cookie}; ${otherCookie}`;
      assert.equal((await fetch(`${base}/api/app`, { headers: { cookie: jar } })).status, 200, 'still signed in with both cookies in the jar');
      assert.equal((await fetch(`${base}/api/app`, { headers: { cookie: otherCookie } })).status, 401, "the other server's cookie does not open this one");
    } finally { await other.close(); }
    const page = await fetch(`${base}/`, { headers: { cookie } });
    assert.match(page.headers.get('content-security-policy')!, /default-src 'none'; script-src 'self'/);
    const get = (p: string) => fetch(`${base}${p}`, { headers: { cookie } }).then((r) => r.json());
    const send = (method: string, p: string, body: unknown, extra: Record<string, string> = {}) => fetch(`${base}${p}`, { method, headers: { cookie, 'x-hm-ui': '1', 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });

    assert.equal((await fetch(`${base}/api/app`, { headers: { cookie, origin: 'http://evil.example' } })).status, 403, 'foreign origin');
    assert.equal((await fetch(`${base}/api/projects`, { method: 'POST', headers: { cookie }, body: '{}' })).status, 403, 'writes need the UI header');

    const opened = await (await send('POST', '/api/projects', { source: repo })).json();
    assert.equal(opened.project.path, repo);
    const app = await get('/api/app');
    assert.ok(app.projects.some((p: any) => p.path === repo));
    assert.equal((await send('POST', '/api/projects', { source: 'not a repo or link' })).status, 400);
    // Removed from the list (the folder stays), then opened again: back, same id.
    const pid = opened.project.id;
    assert.equal((await fetch(`${base}/api/projects/${pid}`, { method: 'DELETE', headers: { cookie } })).status, 403, 'needs the UI header');
    assert.equal((await (await send('DELETE', `/api/projects/${pid}`, undefined)).json()).removed, pid);
    assert.ok(!(await get('/api/app')).projects.some((p: any) => p.id === pid), 'out of the list');
    assert.equal((await send('DELETE', `/api/projects/${pid}`, undefined)).status, 400, 'unknown once removed');
    assert.equal((await (await send('POST', '/api/projects', { source: repo })).json()).project.id, pid);
    assert.ok((await get('/api/app')).projects.some((p: any) => p.id === pid), 'back in the list');

    const team = (await get('/api/team')).team;
    assert.equal(team.connected, true);
    assert.equal(team.snapshot.contracts.filter((c: any) => c.state === 'current').length, 2);
    const ref = team.snapshot.contracts[0].ref;
    const d = await get(`/api/team/contract/${ref}`);
    assert.equal(d.ref, ref);
    const v = team.snapshot.brief.version;
    assert.equal((await send('PUT', '/api/team/brief', { text: 'stale', baseVersion: v - 1 })).status, 409, 'a newer version blocks the save');
    assert.equal((await (await send('PUT', '/api/team/brief', { text: 'new brief', baseVersion: v })).json()).version, v + 1);

    // Members: the host gets the roster, revokes from the panel, and the revoked one leaves the list.
    const names = (t: any) => t.roster.members.filter((x: any) => !x.revoked).map((x: any) => x.name).sort();
    assert.deepEqual(names(team), ['host', 'ines', 'malik']);
    assert.ok(team.roster.members.find((x: any) => x.name === 'host').is_host);
    assert.equal((await (await send('POST', '/api/team/revoke', { name: 'malik' })).json()).revoked, true);
    const after = (await get('/api/team')).team;
    assert.deepEqual(names(after), ['host', 'ines']);
    assert.ok(!after.snapshot.members.some((x: any) => x.name === 'malik'), 'gone from the snapshot too');
    assert.equal((await (await send('POST', '/api/team/revoke', { name: 'host' })).json()).revoked, false, 'the host cannot be revoked');
    // The Funnel check only probes Tailscale names.
    assert.equal((await send('POST', '/api/team/funnel-check', { url: 'https://evil.example' })).status, 400);
    assert.equal((await send('POST', '/api/team/funnel-check', { url: 'https://127.0.0.1:22' })).status, 400);
  } finally {
    await ui.close(); await demo.hub.close();
    for (const [k, val] of [['HM_STATE_DIR', prev.s], ['HM_CONFIG_DIR', prev.c], ['HM_WORKSPACE', prev.w]] as const) { if (val === undefined) delete process.env[k]; else process.env[k] = val; }
    rmSync(state, { recursive: true, force: true });
  }
});

test('opening a repo: link formats are recognised', async () => {
  const { parseSource } = await import('../src/app/projects.ts');
  assert.deepEqual(parseSource('https://github.com/ines/hack'), { kind: 'remote', url: 'https://github.com/ines/hack.git', name: 'hack', gh: 'ines/hack' });
  assert.equal((parseSource('git@github.com:ines/hack.git') as any).gh, 'ines/hack');
  assert.equal((parseSource('ines/hack') as any).gh, 'ines/hack');
  assert.equal((parseSource('https://github.com/ines/hack/tree/main/src') as any).gh, 'ines/hack');
  assert.equal(parseSource('hello world'), null);
});

test('creating a team needs the repo on GitHub first, and starts nothing otherwise', async () => {
  const { mkdtempSync, rmSync, existsSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { execFileSync } = await import('node:child_process');
  const root = mkdtempSync(join(tmpdir(), 'hm-create-'));
  const prev = { s: process.env.HM_STATE_DIR, sync: process.env.HM_NO_TEAM_SYNC };
  process.env.HM_STATE_DIR = join(root, 'state'); process.env.HM_NO_TEAM_SYNC = '1';
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  const { openProject } = await import('../src/app/projects.ts');
  const { startUi } = await import('../src/client/open.ts');
  const p = await openProject(repo);
  const ui = await startUi({}, 0);
  try {
    const cookie = (await fetch(ui.url, { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0];
    const r = await fetch(`http://127.0.0.1:${ui.port}/api/team/create`, { method: 'POST', headers: { cookie, 'x-hm-ui': '1', 'content-type': 'application/json' }, body: JSON.stringify({ projectId: p.id, name: 'Test' }) });
    const j = await r.json();
    assert.equal(r.status, 400);
    assert.equal(j.code, 'HM_NO_ORIGIN');
    assert.match(j.message, /GitHub/);
    assert.ok(!existsSync(join(root, 'state', 'app', 'hubs.json')), 'no hub started');
  } finally {
    await ui.close();
    if (prev.s === undefined) delete process.env.HM_STATE_DIR; else process.env.HM_STATE_DIR = prev.s;
    if (prev.sync === undefined) delete process.env.HM_NO_TEAM_SYNC; else process.env.HM_NO_TEAM_SYNC = prev.sync;
    rmSync(root, { recursive: true, force: true });
  }
});

test('messages follow the page’s language (x-hm-lang): English when it says en, French again when it says fr', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-lang-'));
  const prev = { s: process.env.HM_STATE_DIR, sync: process.env.HM_NO_TEAM_SYNC, path: process.env.PATH };
  process.env.HM_STATE_DIR = join(root, 'state'); process.env.HM_NO_TEAM_SYNC = '1';
  process.env.PATH = join(root, 'bin'); // an empty PATH: nothing here can reach a real gh, git or claude
  const { setAppLang } = await import('../src/app/lang.ts');
  const ui = await startUi({}, 0);
  try {
    const cookie = (await fetch(ui.url, { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0];
    const api = async (lang: string, method = 'GET', p = '/api/sessions/nope', body?: unknown) => {
      const r = await fetch(`http://127.0.0.1:${ui.port}${p}`, { method, headers: { cookie, 'x-hm-ui': '1', 'x-hm-lang': lang, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, ...(await r.json()) };
    };
    const en = await api('en');
    assert.equal(en.status, 404);
    assert.equal(en.code, 'HM_SESSION_UNKNOWN', 'codes stay as they are');
    assert.equal(en.message, 'unknown session');
    // A runner message on the way: the images are checked before any session starts.
    const img = await api('en', 'POST', '/api/sessions', { projectId: 'none', images: 'not a list' });
    assert.equal(img.code, 'HM_BAD_IMAGE');
    assert.equal(img.message, 'Invalid images.');
    assert.equal((await api('fr')).message, 'session inconnue', 'back to French when the page says so');
  } finally {
    setAppLang('fr');
    await ui.close();
    process.env.PATH = prev.path;
    if (prev.s === undefined) delete process.env.HM_STATE_DIR; else process.env.HM_STATE_DIR = prev.s;
    if (prev.sync === undefined) delete process.env.HM_NO_TEAM_SYNC; else process.env.HM_NO_TEAM_SYNC = prev.sync;
    rmSync(root, { recursive: true, force: true });
  }
});
