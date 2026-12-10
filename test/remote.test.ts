import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { request } from 'node:http';
import { Tail, readEntry, projectKey } from '../src/app/remote.ts';

const waitFor = (pred: () => boolean, what = '', ms = 8000) => new Promise<void>((res, rej) => {
  const t0 = Date.now();
  const i = setInterval(() => { if (pred()) { clearInterval(i); res(); } else if (Date.now() - t0 > ms) { clearInterval(i); rej(new Error(`timeout: ${what}`)); } }, 25);
});
const line = (o: unknown) => JSON.stringify(o) + '\n';
const userLine = (text: string, extra: Record<string, unknown> = {}) => line({ type: 'user', isSidechain: false, timestamp: new Date().toISOString(), message: { role: 'user', content: text }, ...extra });
const answerLine = (text: string, stop = 'end_turn') => line({ type: 'assistant', isSidechain: false, message: { id: `msg_${Math.random()}`, role: 'assistant', model: 'claude-x', stop_reason: stop, content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 5 } } });

test('remote: transcript lines are read whole, even cut in the middle of a character', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hm-tail-'));
  const f = join(dir, 't.jsonl');
  const whole = line({ n: 1, s: 'déjà vu' }) + line({ n: 2 });
  const bytes = Buffer.from(whole, 'utf8');
  const cut = bytes.indexOf(Buffer.from('é')) + 1; // inside the two bytes of "é"
  writeFileSync(f, bytes.subarray(0, cut));
  const seen: any[] = [];
  const t = new Tail(f, 0, (e) => seen.push(e));
  t.poll();
  assert.equal(seen.length, 0, 'nothing until the line ends');
  assert.equal(t.done, 0, 'the unfinished line is read again after a restart');
  appendFileSync(f, bytes.subarray(cut));
  t.poll();
  assert.deepEqual(seen, [{ n: 1, s: 'déjà vu' }, { n: 2 }]);
  assert.equal(t.done, bytes.length);
});

test('remote: what a transcript line means for the page', () => {
  assert.deepEqual(readEntry({ type: 'user', message: { role: 'user', content: 'salut' } }), { kind: 'user', text: 'salut', images: 0, at: undefined });
  assert.equal(readEntry({ type: 'user', isSidechain: true, message: { role: 'user', content: 'sub-agent' } }), null, 'sub-agents stay out');
  assert.equal(readEntry({ type: 'user', isMeta: true, message: { role: 'user', content: 'caveat' } }), null);
  assert.equal(readEntry({ type: 'user', message: { content: '<command-name>/model</command-name><command-args>sonnet</command-args>' } })?.kind, 'user');
  assert.equal((readEntry({ type: 'user', message: { content: '<command-name>/model</command-name><command-args>sonnet</command-args>' } }) as any).text, '/model sonnet');
  assert.equal(readEntry({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] } })?.kind, 'tool-results');
  assert.equal(readEntry({ type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } })?.kind, 'interrupted');
  assert.equal((readEntry({ type: 'assistant', message: { stop_reason: 'tool_use', content: [] } }) as any).turnEnd, false);
  assert.equal((readEntry({ type: 'assistant', message: { stop_reason: 'end_turn', content: [] } }) as any).turnEnd, true);
  assert.deepEqual(readEntry({ type: 'system', subtype: 'bridge_status', content: '/remote-control is active · … at https://claude.ai/code/session_01AB' }), { kind: 'bridge', url: 'https://claude.ai/code/session_01AB' });
  assert.deepEqual(readEntry({ type: 'custom-title', customTitle: 'Arena Feed ML' }), { kind: 'title', title: 'Arena Feed ML' });
  assert.equal(readEntry({ type: 'queue-operation' }), null);
});

test('remote: a conversation goes to the Claude app, the phone talks, rango takes it back; app conversations show up', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-rc-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prev = { ...process.env };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.HM_STATE_DIR = join(root, 'state');
  process.env.CLAUDE_CONFIG_DIR = join(root, 'claude');
  process.env.HM_REMOTE_CONTROL = '1';
  process.env.HM_REMOTE_AFTER_SEC = '-1'; // the Phone button and the away timer only (after each answer: remote-park.test.ts)
  process.env.HM_TMUX = resolve(import.meta.dirname, 'fixtures', 'fake-tmux.mjs');
  process.env.FAKE_TMUX_STATE = join(root, 'tmux.json');
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  const tmux = () => JSON.parse(readFileSync(process.env.FAKE_TMUX_STATE!, 'utf8'));
  try {
    const { openProject } = await import('../src/app/projects.ts');
    const { createSession, scanAppSessions, getSession, autoPark, markUiSeen } = await import('../src/app/runner.ts');
    const p = await openProject(repo);
    const s = createSession(p.id, 'claude', false);
    await assert.rejects(s.toRemote(), /Écris d’abord|Write a message first/, 'nothing to hand over yet');
    s.send('nettoie le build');
    await waitFor(() => s.meta.status === 'permission', 'permission');
    s.answerPermission((s.items.find((x: any) => x.kind === 'permission') as any).id, true);
    await waitFor(() => s.meta.status === 'idle', 'first turn');
    assert.equal(s.meta.agentSessionId, 'fake-session-1');

    // To the Claude app: the headless claude stops, an interactive one runs in tmux.
    const transcript = join(process.env.CLAUDE_CONFIG_DIR!, 'projects', projectKey(repo), 'fake-session-1.jsonl');
    mkdirSync(join(transcript, '..'), { recursive: true });
    writeFileSync(transcript, userLine('nettoie le build') + answerLine('Fait.'));
    await s.toRemote();
    assert.equal(s.proc, null, 'one process per conversation');
    const pane = Object.values(tmux().sessions)[0] as any;
    assert.match(pane.command, /--resume' 'fake-session-1' '--remote-control' 'nettoie le build'/);
    assert.equal(pane.cwd, repo);
    await waitFor(() => s.meta.remote?.state === 'idle', 'Remote Control on');
    assert.ok(s.items.some((x: any) => x.kind === 'note' && x.icon === 'remote'), 'the thread says where it went');
    const before = s.items.length;

    // The phone writes: rango shows the turn live, from the transcript.
    appendFileSync(transcript, userLine('depuis le téléphone'));
    await waitFor(() => s.meta.status === 'running' && s.meta.remote?.state === 'busy', 'busy in the app');
    assert.throws(() => s.send('pas maintenant'), /dans l’app Claude|in the Claude app/);
    await assert.rejects(s.fromRemote(), /attends la fin|wait for the answer/, 'not taken back in the middle of a turn');
    // Each block of a message has its own line, all with the message's stop_reason: one turn.
    const id = 'msg_phone';
    appendFileSync(transcript, line({ type: 'assistant', message: { id, role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }] } })
      + line({ type: 'assistant', message: { id, role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Réponse depuis l’app' }] } }));
    await waitFor(() => s.meta.status === 'idle', 'turn over');
    assert.ok(s.meta.doneAt, 'unread until opened');
    const added = s.items.slice(before).map((x: any) => `${x.kind}:${x.text ?? ''}`);
    assert.deepEqual(added, ['user:depuis le téléphone', 'assistant:Réponse depuis l’app', 'turn:']);

    // Back in rango: the terminal closes, the next message runs here again.
    await s.fromRemote();
    assert.equal(s.meta.remote, undefined);
    assert.deepEqual(tmux().sessions, {}, 'terminal closed');
    s.send('et maintenant ?');
    await waitFor(() => s.meta.status === 'permission', 'the fake claude asks again on its first message');
    s.answerPermission((s.items.filter((x: any) => x.kind === 'permission').at(-1) as any).id, true);
    await waitFor(() => s.items.filter((x: any) => x.kind === 'turn').length >= 3, 'a turn here again');

    // Nobody on the page for a while: recent conversations go to the app by themselves.
    await waitFor(() => s.meta.status === 'idle', 'idle again');
    markUiSeen();
    assert.deepEqual(await autoPark(Date.now() + 60_000), [], 'someone looked a minute ago');
    assert.deepEqual(await autoPark(Date.now() + 10 * 60_000), [s.meta.id]);
    await waitFor(() => s.meta.remote?.state === 'idle', 'parked');
    await s.fromRemote();

    // A conversation started from the Claude app in this folder: it shows up, live.
    const appFile = join(process.env.CLAUDE_CONFIG_DIR!, 'projects', projectKey(repo), 'app-conv-1.jsonl');
    writeFileSync(appFile, line({ type: 'custom-title', customTitle: 'Lancée du téléphone' }) + userLine('bonjour', { cwd: repo }) + answerLine('Salut !'));
    const metas = scanAppSessions();
    const m = metas.find((x) => x.origin?.file === appFile);
    assert.ok(m, 'imported');
    assert.equal(m!.title, 'Lancée du téléphone');
    assert.equal(m!.doneAt, undefined, 'not unread: it did not run here');
    const a = getSession(m!.id)!;
    assert.deepEqual(a.items.map((x: any) => x.kind), ['user', 'assistant', 'turn']);
    assert.equal(scanAppSessions().filter((x) => x.origin?.file === appFile).length, 1, 'imported once');
    appendFileSync(appFile, userLine('encore') + answerLine('Voilà.'));
    await waitFor(() => a.items.filter((x: any) => x.kind === 'turn').length === 2, 'live from the app');
    // Looking at its context starts no Claude here: the app's runs it.
    const ctx = await a.contextInfo();
    assert.equal(ctx.estimate, true);
    assert.equal(a.proc, null, 'no second Claude on the app conversation');
    // Writing here: it goes on in rango, as a copy of the app's conversation, even if a
    // Claude was already resumed on it without the copy flag (what an older rango did).
    a.ensureClaude();
    const early = a.proc;
    await new Promise((r) => setTimeout(r, 200)); // it is up, on the app's conversation
    assert.equal(a.meta.agentSessionId, 'app-conv-1');
    a.send('je continue ici');
    assert.equal(a.meta.origin?.adopted, true);
    assert.notEqual(a.proc, early, 'the Claude resumed as is goes');
    await waitFor(() => a.meta.agentSessionId === 'fork-of-app-conv-1', 'forked from the app conversation');
    assert.equal(a.meta.forkPending, undefined);
    assert.equal(a.items.filter((x: any) => x.kind === 'note' && x.icon === 'remote').length, 1, 'said once that it goes on in a copy');
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in prev)) delete process.env[k];
    Object.assign(process.env, prev);
  }
});

test('rango open: answers to the private name given in HM_UI_HOSTS, and only to it', async () => {
  const state = mkdtempSync(join(tmpdir(), 'hm-hosts-'));
  const prev = { ...process.env };
  process.env.HM_STATE_DIR = join(state, 'state');
  process.env.HM_UI_HOSTS = 'myserver.example.ts.net';
  process.env.HM_NO_TEAM_SYNC = '1';
  const { startUi } = await import('../src/client/open.ts');
  const ui = await startUi({}, 0);
  const get = (path: string, headers: Record<string, string>) => new Promise<{ status: number; headers: any }>((res, rej) => {
    const r = request({ host: '127.0.0.1', port: ui.port, path, headers }, (x) => { x.resume(); res({ status: x.statusCode!, headers: x.headers }); });
    r.on('error', rej); r.end();
  });
  try {
    assert.deepEqual(ui.urls, [ui.url.replace(`http://127.0.0.1:${ui.port}`, 'https://myserver.example.ts.net')]);
    const token = new URL(ui.url).searchParams.get('t')!;
    const signIn = await get(`/?t=${token}`, { host: 'myserver.example.ts.net' });
    assert.equal(signIn.status, 303, 'the private name is accepted');
    assert.match(String(signIn.headers['set-cookie']), /; Secure/, 'its cookie only goes over HTTPS');
    const cookie = String(signIn.headers['set-cookie']).split(';')[0];
    assert.equal((await get('/api/app', { host: 'evil.example', cookie })).status, 421, 'any other name is refused');
    assert.equal((await get('/api/app', { host: 'myserver.example.ts.net', cookie, origin: 'https://myserver.example.ts.net' })).status, 200);
    assert.equal((await get('/api/app', { host: 'myserver.example.ts.net', cookie, origin: 'https://evil.example' })).status, 403);
    assert.equal((await get('/api/app', { host: `127.0.0.1:${ui.port}`, cookie, origin: 'https://myserver.example.ts.net' })).status, 200, 'a proxy that rewrites Host works too');
    const mf = await new Promise<string>((res, rej) => { const r = request({ host: '127.0.0.1', port: ui.port, path: '/manifest.webmanifest', headers: { host: 'myserver.example.ts.net' } }, (x) => { let b = ''; x.on('data', (d) => (b += d)); x.on('end', () => res(b)); }); r.on('error', rej); r.end(); });
    assert.equal(JSON.parse(mf).name, 'rango · myserver', 'installed under its own name');
    const page = await get('/', { host: 'myserver.example.ts.net', cookie });
    assert.match(String(page.headers['content-security-policy']), /wss:\/\/myserver\.example\.ts\.net/);
  } finally {
    await ui.close();
    for (const k of Object.keys(process.env)) if (!(k in prev)) delete process.env[k];
    Object.assign(process.env, prev);
  }
});
