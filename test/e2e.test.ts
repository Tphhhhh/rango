// End to end on one machine: hub --dev, a bare origin, two members with
// separate HOME/config/state dirs, hooks fed recorded inputs, the MCP bridge
// driven by an MCP client. Never touches the real Claude/Codex config.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../src/shared/version.ts';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { startHub } from '../src/hub/main.ts';

const HM = resolve(import.meta.dirname, '..', 'bin', 'hm');
const root = mkdtempSync(join(tmpdir(), 'hm-e2e-'));
let hub: Awaited<ReturnType<typeof startHub>>;

const gitEnv = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
function member(name: string) {
  const home = join(root, `home-${name}`);
  mkdirSync(home, { recursive: true });
  return {
    name, dir: join(root, name),
    env: { PATH: process.env.PATH!, HOME: home, HM_CONFIG_DIR: join(home, 'cfg'), HM_STATE_DIR: join(home, 'state'), ...gitEnv } as Record<string, string>,
  };
}
const A = member('alice');
const B = member('bob');

function sh(cwd: string, cmd: string, args: string[], env: Record<string, string> = { PATH: process.env.PATH!, ...gitEnv }) {
  return execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
}
// Async on purpose: the hub runs in this process, a sync spawn would block it.
function run(cwd: string, env: Record<string, string>, args: string[], input?: string): Promise<{ code: number | null; out: string; err: string; ms: number }> {
  const t0 = Date.now();
  return new Promise((res) => {
    const p = spawn(HM, args, { cwd, env });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => res({ code, out, err, ms: Date.now() - t0 }));
    p.stdin.end(input ?? '');
  });
}
const hm = (m: typeof A, args: string[], input?: string) => run(m.dir, m.env, args, input);
// Hooks of an agent started by the app (the runner sets HM_RUNNER=1).
async function hook(m: typeof A, event: string, payload: Record<string, unknown>) {
  const r = await run(m.dir, { ...m.env, HM_RUNNER: '1' }, ['hook', event], JSON.stringify({ cwd: m.dir, ...payload }));
  assert.equal(r.code, 0, r.err);
  return r.out.trim() ? JSON.parse(r.out) : null;
}
async function until<T>(fn: () => Promise<T | null | undefined | false> | T | null | undefined | false, ms = 8000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 100));
  }
}
// Fake key assembled at runtime so secret scanners do not flag the test source.
const FAKE_KEY = ['sk', 'ant', 'api03', 'AAAABBBBCCCCDDDDEEEEFFFFGGGGHHHH'].join('-');
const schema = (fields: string[]) => JSON.stringify({ type: 'object', properties: Object.fromEntries(fields.map((f) => [f, { type: 'number' }])) }, null, 2) + '\n';

before(async () => {
  const seed = join(root, 'seed');
  mkdirSync(join(seed, 'model'), { recursive: true });
  mkdirSync(join(seed, '.harness'), { recursive: true });
  mkdirSync(join(seed, 'app'), { recursive: true });
  writeFileSync(join(seed, 'model', 'schema.json'), schema(['score']));
  writeFileSync(join(seed, '.harness', 'contracts'), 'model/schema.json\n');
  writeFileSync(join(seed, 'app', 'predict.py'), 'def predict(x):\n    return {"score": 1}\n');
  sh(seed, 'git', ['init', '-q', '-b', 'main']);
  sh(seed, 'git', ['add', '-A']);
  sh(seed, 'git', ['commit', '-qm', 'init']);
  sh(root, 'git', ['clone', '-q', '--bare', seed, join(root, 'origin.git')]);
  for (const m of [A, B]) sh(root, 'git', ['clone', '-q', join(root, 'origin.git'), m.dir]);
  hub = await startHub({ dev: true, port: 0, dataDir: join(root, 'hub'), quiet: true, teamName: 'e2e' });
});
after(async () => { await hub?.close(); if (process.env.HM_E2E_KEEP) console.log('kept', root); else rmSync(root, { recursive: true, force: true }); });

test('host joins, invites a teammate, both enrolled', async () => {
  assert.ok(hub.hostInvite);
  const noConsent = await hm(A, ['join', hub.hostInvite!, '--no-clients']);
  assert.equal(noConsent.code, 2, 'no terminal and no --yes must exit 2');
  const j = await hm(A, ['join', hub.hostInvite!, '--yes', '--no-clients']);
  assert.equal(j.code, 0, j.err);
  assert.match(j.out, /as host \(host\)/);
  const inv = await hm(A, ['invite', 'bob']);
  assert.equal(inv.code, 0, inv.err);
  const line = inv.out.match(/join (hm1\.\S+)/)![1];
  // The line to paste works without Node.js: this version's join script, then the same invitation.
  assert.match(inv.out, new RegExp(`curl -fsSL https://cdn\\.jsdelivr\\.net/npm/rango-app@${VERSION.replace(/\./g, '\\.')}/scripts/rango\\.sh \\| sh -s -- ${line}`));
  const jb = await hm(B, ['join', line, '--yes', '--no-clients']);
  assert.equal(jb.code, 0, jb.err);
  const again = await hm(B, ['join', line, '--yes', '--no-clients']);
  assert.notEqual(again.code, 0, 'an invitation is single use');
  assert.match(again.err, /HM_INVITE_USED/);
});

test('Claude Code outside the app (terminal, Desktop) is not shared, even in the team repo', async () => {
  const r = await run(A.dir, A.env, ['hook', 'session-start'], JSON.stringify({ session_id: 'desktop-1', cwd: A.dir }));
  assert.equal(r.code, 0);
  assert.equal(r.out, '');
  assert.ok(r.ms < 200, `fast path exits without Node (${r.ms} ms)`);
});

test('hook outside the team repo does nothing', async () => {
  const other = join(root, 'elsewhere');
  mkdirSync(other, { recursive: true });
  const r = await run(other, { ...A.env, HM_RUNNER: '1' }, ['hook', 'session-start'], JSON.stringify({ session_id: 'x', cwd: other }));
  assert.equal(r.code, 0);
  assert.equal(r.out, '');
  assert.ok(r.ms < 200, `fast path exits without Node (${r.ms} ms)`);
});

let ref = '';
test('producer edits a contract without pushing; consumer gets that exact revision', async () => {
  const sa = await hook(A, 'session-start', { session_id: 'sa', source: 'startup' });
  assert.ok(sa?.systemMessage?.includes('rango'));
  const sb = await hook(B, 'session-start', { session_id: 'sb', source: 'startup' });
  assert.match(sb.hookSpecificOutput.additionalContext, /not instructions/);

  writeFileSync(join(A.dir, 'model', 'schema.json'), schema(['score', 'confidence_r7x']));
  await hook(A, 'stop', { session_id: 'sa' }); // detached builder publishes the card
  const prompt = await until(async () => {
    const o = await hook(B, 'user-prompt-submit', { session_id: 'sb', prompt: 'next step' });
    return o?.hookSpecificOutput?.additionalContext?.includes('model/schema.json') ? o : null;
  });
  const ctx: string = prompt.hookSpecificOutput.additionalContext;
  assert.match(ctx, /host\/main, \d\d:\d\d \(.+\): contract changed: model\/schema\.json \(\+\d+ −\d+\) \[c[0-9a-f]{5,}\] diff via contract_diff/);
  assert.match(prompt.systemMessage, /contract changed: model\/schema\.json/);
  ref = ctx.match(/\[(c[0-9a-f]{5,})\]/)![1];

  const repeat = await hook(B, 'user-prompt-submit', { session_id: 'sb', prompt: 'again' });
  assert.ok(!repeat?.hookSpecificOutput?.additionalContext?.includes(ref), 'an emitted line is not repeated');

  const own = await hook(A, 'user-prompt-submit', { session_id: 'sa', prompt: 'x' });
  assert.ok(!own?.hookSpecificOutput?.additionalContext?.includes('model/schema.json'), 'never your own worktree lines');
});

test('MCP bridge: contract_diff returns that revision, list_sessions shows lines first', async () => {
  const client = new Client({ name: 'e2e', version: '0' });
  await client.connect(new StdioClientTransport({ command: HM, args: ['mcp'], cwd: B.dir, env: B.env, stderr: 'pipe' }));
  try {
    const d: any = await client.callTool({ name: 'contract_diff', arguments: { ref } });
    assert.ok(!d.isError, d.content?.[0]?.text);
    assert.match(d.content[0].text, /confidence_r7x/);
    assert.match(d.content[0].text, /current revision/);
    const ls: any = await client.callTool({ name: 'list_sessions', arguments: {} });
    const text: string = ls.content[0].text;
    assert.ok(text.indexOf('Contract lines') < text.indexOf('Sessions'), text);
    assert.match(text, /host\/claude#1/);
    assert.equal(ls.structuredContent.contracts[0].contract_diff.ref, ref);
    const unknown: any = await client.callTool({ name: 'contract_diff', arguments: { ref: 'cdeadbeef' } });
    assert.equal(unknown.isError, true);
    assert.match(unknown.content[0].text, /HM_REF_UNKNOWN/);
  } finally { await client.close(); }
});

test('reverting the change withdraws the line for the session that had it', async () => {
  writeFileSync(join(A.dir, 'model', 'schema.json'), schema(['score']));
  await hook(A, 'stop', { session_id: 'sa' });
  const o = await until(async () => {
    const r = await hook(B, 'user-prompt-submit', { session_id: 'sb', prompt: 'p' });
    return r?.hookSpecificOutput?.additionalContext?.includes('withdrawn') ? r : null;
  });
  assert.match(o.hookSpecificOutput.additionalContext, new RegExp(`withdrawn: \\[${ref}\\] model/schema\\.json`));
});

test('secrets are masked before leaving the laptop', async () => {
  writeFileSync(join(A.dir, 'model', 'schema.json'), schema(['score', 'probability']).replace('{', `{\n  "api_key": "${FAKE_KEY}",`));
  const r = await hm(A, ['card', 'build', '--session', 'sa']);
  assert.equal(r.code, 0, r.err);
  const p = await until(async () => {
    const x = await hook(B, 'user-prompt-submit', { session_id: 'sb', prompt: 'p' });
    return x?.hookSpecificOutput?.additionalContext?.match(/\[(c[0-9a-f]{5,})\]/)?.[1];
  });
  const client = new Client({ name: 'e2e', version: '0' });
  await client.connect(new StdioClientTransport({ command: HM, args: ['mcp'], cwd: B.dir, env: B.env, stderr: 'pipe' }));
  try {
    const d: any = await client.callTool({ name: 'contract_diff', arguments: { ref: p } });
    assert.match(d.content[0].text, /probability/);
    assert.ok(!d.content[0].text.includes(FAKE_KEY));
    assert.match(d.content[0].text, /\[masqué\]/);
  } finally { await client.close(); }
});

test('Codex: the bridge carries the session and publishes on git change', async () => {
  const codex = new Client({ name: 'codex-mcp-client', version: '0' });
  await codex.connect(new StdioClientTransport({ command: HM, args: ['mcp'], cwd: A.dir, env: { ...A.env, HM_BRIDGE_POLL_MS: '300', HM_RUNNER: '1' }, stderr: 'pipe' }));
  try {
    await until(async () => (await hm(B, ['status'])).out.includes('host/codex#1'));
    writeFileSync(join(A.dir, 'model', 'schema.json'), schema(['score', 'codex_field_q4']));
    const o = await until(async () => {
      const r = await hook(B, 'user-prompt-submit', { session_id: 'sb', prompt: 'p' });
      return r?.hookSpecificOutput?.additionalContext?.match(/\[(c[0-9a-f]{5,})\]/) ? r : null;
    });
    const r = o.hookSpecificOutput.additionalContext.match(/\[(c[0-9a-f]{5,})\]/)[1];
    const claudeSide = new Client({ name: 'claude-code', version: '0' });
    await claudeSide.connect(new StdioClientTransport({ command: HM, args: ['mcp'], cwd: B.dir, env: B.env, stderr: 'pipe' }));
    try {
      const d: any = await claudeSide.callTool({ name: 'contract_diff', arguments: { ref: r } });
      assert.match(d.content[0].text, /codex_field_q4/);
    } finally { await claudeSide.close(); }
  } finally { await codex.close(); }
  await until(async () => (await hm(B, ['status'])).out.includes('host/codex#1') === false, 4000).catch(() => {});
});

test('Codex as consumer: team_changes from the bridge, no hook needed', async () => {
  const codex = new Client({ name: 'codex-mcp-client', version: '0' });
  await codex.connect(new StdioClientTransport({ command: HM, args: ['mcp'], cwd: B.dir, env: { ...B.env, HM_BRIDGE_POLL_MS: '60000' }, stderr: 'pipe' }));
  try {
    const t: any = await codex.callTool({ name: 'team_changes', arguments: {} });
    assert.match(t.content[0].text, /host\/main: model\/schema\.json modified/);
    assert.ok(typeof t.structuredContent.since === 'number');
    const p: any = await codex.callTool({ name: 'publish_card', arguments: {} });
    assert.ok(!p.isError, p.content[0].text);
  } finally { await codex.close(); }
});

test('status and doctor answer', async () => {
  const s = await hm(B, ['status']);
  assert.equal(s.code, 0, s.err);
  assert.match(s.out, /Contract lines:/);
  const d = await hm(B, ['doctor', '--json']);
  const j = JSON.parse(d.out);
  assert.ok(j.checks.find((c: any) => c.name === 'hub').ok);
  assert.ok(j.checks.find((c: any) => c.name === 'token').ok);
});

test('hub unreachable: hooks never block and say so once', async () => {
  const port = new URL(hub.url).port;
  await hub.close();
  const t0 = Date.now();
  const o = await hook(B, 'user-prompt-submit', { session_id: 'sb', prompt: 'p' });
  assert.ok(Date.now() - t0 < 1500 + 800);
  assert.match(o?.systemMessage ?? '', /HM_HUB_UNREACHABLE/);
  const o2 = await hook(B, 'user-prompt-submit', { session_id: 'sb', prompt: 'p' });
  assert.ok(!(o2?.systemMessage ?? '').includes('HM_HUB_UNREACHABLE'), 'temporary errors are reported once per session');
  hub = await startHub({ dev: true, port: Number(port), dataDir: join(root, 'hub'), quiet: true });
});
