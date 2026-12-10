import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { projectKey } from '../src/app/remote.ts';

const waitFor = (pred: () => boolean, what = '', ms = 8000) => new Promise<void>((res, rej) => {
  const t0 = Date.now();
  const i = setInterval(() => { if (pred()) { clearInterval(i); res(); } else if (Date.now() - t0 > ms) { clearInterval(i); rej(new Error(`timeout: ${what}`)); } }, 25);
});
const line = (o: unknown) => JSON.stringify(o) + '\n';

test('remote: on a server, a conversation answered in rango goes back to the Claude app, the oldest makes room', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-park-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prev = { ...process.env };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.HM_STATE_DIR = join(root, 'state');
  process.env.CLAUDE_CONFIG_DIR = join(root, 'claude');
  process.env.HM_REMOTE_CONTROL = '1';
  process.env.HM_REMOTE_AFTER_SEC = '0';
  process.env.HM_REMOTE_MAX = '1';
  process.env.HM_TMUX = resolve(import.meta.dirname, 'fixtures', 'fake-tmux.mjs');
  process.env.FAKE_TMUX_STATE = join(root, 'tmux.json');
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  const panes = () => { try { return Object.keys(JSON.parse(readFileSync(process.env.FAKE_TMUX_STATE!, 'utf8')).sessions); } catch { return []; } };
  const turns = (s: any) => s.items.filter((x: any) => x.kind === 'turn').length;
  const notes = (s: any) => s.items.filter((x: any) => x.kind === 'note').length;
  // One message and its answer; the fake claude asks to run a command first.
  const turn = async (s: any, text: string) => {
    const before = turns(s);
    s.send(text);
    await waitFor(() => s.meta.status === 'permission', 'permission');
    s.answerPermission((s.items.filter((x: any) => x.kind === 'permission').at(-1) as any).id, true);
    await waitFor(() => turns(s) > before, 'answered');
  };
  const { openProject } = await import('../src/app/projects.ts');
  const { createSession, stopAll } = await import('../src/app/runner.ts');
  try {
    const p = await openProject(repo);
    const transcript = join(process.env.CLAUDE_CONFIG_DIR!, 'projects', projectKey(repo), 'fake-session-1.jsonl');
    mkdirSync(join(transcript, '..'), { recursive: true });
    writeFileSync(transcript, line({ type: 'user', message: { role: 'user', content: 'premier' } }));

    // Answered here: in the app right after, and the thread says nothing about it.
    const a = createSession(p.id, 'claude', false);
    await turn(a, 'premier');
    await waitFor(() => a.meta.remote?.state === 'idle', 'in the app after the answer');
    assert.equal(a.meta.remote?.auto, true);
    assert.equal(a.proc, null, 'one Claude per conversation');
    assert.equal(notes(a), 0);
    // Its context, while the app's Claude runs it: what is known, no second Claude here.
    assert.equal((await a.contextInfo()).estimate, true);
    assert.equal(a.proc, null);

    // Written to in rango: taken back quietly for the turn, then in the app again.
    await a.fromRemote(true);
    await turn(a, 'deuxième');
    await waitFor(() => a.meta.remote?.state === 'idle', 'in the app again');
    assert.equal(notes(a), 0);

    // Another one answered, with room for one in the app: the first one makes room.
    const b = createSession(p.id, 'claude', false);
    await turn(b, 'autre');
    await waitFor(() => b.meta.remote?.state === 'idle', 'the second one in the app');
    assert.equal(a.meta.remote, undefined, 'the first one made room');
    assert.deepEqual(panes(), [b.meta.remote!.tmux]);
    assert.equal(notes(a), 0);

    // A reply in rango before the delay ends: it stays here, with the same Claude.
    process.env.HM_REMOTE_AFTER_SEC = '30';
    await b.fromRemote(true);
    await turn(b, 'vite');
    assert.ok(b.parkTimer, 'going back in 30 seconds');
    const proc = b.proc;
    b.send('mode?');
    assert.equal(b.parkTimer, null, 'not while a message runs');
    assert.equal(b.proc, proc);
    await waitFor(() => b.meta.status === 'idle' && !!b.parkTimer, 'answered, going back again');
    assert.equal(b.meta.remote, undefined);

    // Sent with the Phone button, it keeps its place: the next one answered stays here.
    process.env.HM_REMOTE_AFTER_SEC = '0';
    await b.toRemote();
    assert.equal(b.parkTimer, null);
    await waitFor(() => b.meta.remote?.state === 'idle', 'sent with the button');
    assert.equal((b.meta.remote as { auto?: true } | undefined)?.auto, undefined); // (the cast undoes TypeScript's narrowing from above)
    assert.equal(notes(b), 1, 'the button says where it went');
    await turn(a, 'troisième');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(a.meta.remote, undefined, 'no room: it stays in rango');
    assert.ok(b.meta.remote, 'the one sent with the button is still in the app');

    // A rango without Remote Control (a laptop): nothing goes anywhere.
    delete process.env.HM_REMOTE_CONTROL;
    process.env.HM_REMOTE_AFTER_SEC = '0';
    const c = createSession(p.id, 'claude', false);
    await turn(c, 'en local');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(c.meta.remote, undefined);
    assert.equal(c.parkTimer, null);
  } finally {
    stopAll();
    for (const k of Object.keys(process.env)) if (!(k in prev)) delete process.env[k];
    Object.assign(process.env, prev);
  }
});
