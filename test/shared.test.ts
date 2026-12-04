import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redact } from '../src/shared/redact.ts';
import { sanitize, codePoints } from '../src/shared/sanitize.ts';
import { contractMatcher } from '../src/shared/contracts.ts';
import { pack, emptyEmitted } from '../src/shared/packer.ts';
import type { ContractLine, SessionInfo, Snapshot } from '../src/shared/types.ts';
import { normaliseRemote } from '../src/client/git.ts';
import { decodeInvite, encodeInvite } from '../src/shared/invite.ts';
import { bestLanAddress } from '../src/shared/net.ts';
import { hubUrlFor } from '../src/client/transport.ts';

// Fake keys assembled at runtime so secret scanners do not flag the test source.
const FAKE = {
  anthropic: ['sk', 'ant', 'api03', 'AAAABBBBCCCCDDDDEEEEFFFFGGGGHHHH'].join('-'),
  github: 'gh' + 'p_' + '0123456789abcdefghijABCDEFGHIJ012345',
  aws: 'AK' + 'IA' + 'IOSFODNN7EXAMPLE',
};

test('redaction masks known keys and high-entropy assignments, spares hashes and schema ids', () => {
  const r = redact([
    `ANTHROPIC_API_KEY=${FAKE.anthropic}`,
    `token: ${FAKE.github}`,
    `aws = ${FAKE.aws}`,
    'commit = 3f786850e387550fdab836ed7e6dc881de23001b',
    '"$id": "https://example.com/schemas/prediction.json"',
  ].join('\n'));
  for (const k of Object.values(FAKE)) assert.ok(!r.text.includes(k), k);
  assert.match(r.text, /3f786850e387550fdab836ed7e6dc881de23001b/);
  assert.match(r.text, /schemas\/prediction\.json/);
  assert.ok(r.hits.length >= 3);
});

test('sanitize strips controls, bidi and tag characters, flattens newlines, applies NFC', () => {
  assert.equal(sanitize('a\u001b[31mb\u202Ec\u200Bd\nE\u0301\u{E0041}'), 'a[31mbcd É');
});

test('contracts: union of the two lists, a negation in one cannot cancel the other', () => {
  const m = contractMatcher('model/*.json\n!model/private.json', 'model/private.json');
  assert.ok(m.matches('model/schema.json'));
  assert.ok(m.matches('model/private.json'));
  assert.ok(!m.matches('app/predict.py'));
  assert.equal(contractMatcher(null, '# nothing\n').declared, false);
});

test('remote normalisation ignores scheme, user, .git and host case', () => {
  assert.equal(normaliseRemote('git@GitHub.com:ines/hack.git'), 'github.com/ines/hack');
  assert.equal(normaliseRemote('https://user@github.com/ines/hack'), 'github.com/ines/hack');
  assert.equal(normaliseRemote('ssh://git@github.com/ines/hack.git/'), 'github.com/ines/hack');
});

test('invitation round trip and corrupted input', () => {
  const s = encodeInvite({ u: 'https://10.0.0.2:7443', f: 'AB:CD', t: 'tok', n: 'ines' });
  assert.equal(decodeInvite(s).n, 'ines');
  assert.throws(() => decodeInvite(s.slice(0, 12)), /HM_INVITE_INVALID/);
});

const line = (i: number, extra: Partial<ContractLine> = {}): ContractLine => ({
  ref: `c${String(i).padStart(5, '0')}`, member: 'ines', memberId: 'm1', worktreeId: 'w-ines', branch: 'predict', path: `model/schema${i}.json`,
  status: 'modified', plus: 2, minus: 1, firstSeen: new Date(Date.now() - 12 * 60_000).toISOString(), state: 'current', rev: i, ...extra,
});
const sess = (i: number): SessionInfo => ({ id: `s${i}`, ref: `m${i}/claude#1`, member: `m${i}`, memberId: `mm${i}`, agent: 'claude', branch: 'b', worktreeId: `w${i}`, name: 'claude · b', title: 'working on things', state: 'working', lastSeen: new Date().toISOString() });
const snap = (contracts: ContractLine[], sessions: SessionInfo[] = [], rev = 10): Snapshot => ({
  rev, epoch: 'e1', hubTime: new Date().toISOString(), team: { id: 't', name: 't', lang: 'en' }, me: { memberId: 'me', name: 'me' },
  contracts, sessions, brief: { version: 1, text: 'Goal: ship the demo. '.repeat(40), author: 'ines', at: new Date().toISOString() }, commits: [],
});
const base = { myWorktreeId: 'w-me', mySessionId: 'me', lang: 'en' as const, typedOnly: false, defaultBranch: 'main', hubOffsetMs: 0 };

test('start injection: contracts first, at most 5, budget respected, room kept for sessions', () => {
  const sessions = Array.from({ length: 6 }, (_, i) => sess(i));
  const o = pack({ ...base, snapshot: snap(Array.from({ length: 8 }, (_, i) => line(i + 1)), sessions), emitted: emptyEmitted(), mode: 'start', budget: 1200 });
  assert.ok(codePoints(o.text) <= 1200, `${codePoints(o.text)}`);
  const ls = o.text.split('\n');
  assert.match(ls[0], /not instructions/);
  assert.match(ls[1], /schema8\.json/, 'most recent first');
  assert.equal(ls.filter((l) => l.startsWith('- ines/')).length, 5);
  assert.match(o.text, /\+3 more contracts, see team_changes/);
  assert.match(o.text, /m0\/claude#1/);
  assert.match(o.text, /\d\d:\d\d \(12 min ago\)/);
});

test('prompt injection: only what is new; a cut line is emitted later; own worktree never', () => {
  let em = emptyEmitted();
  const o1 = pack({ ...base, snapshot: snap([line(1), line(2, { worktreeId: 'w-me' })]), emitted: em, mode: 'prompt', budget: 600 });
  assert.match(o1.text, /schema1\.json/);
  assert.doesNotMatch(o1.text, /schema2\.json/);
  em = o1.emitted;
  const o2 = pack({ ...base, snapshot: snap([line(1)], [], 11), emitted: em, mode: 'prompt', budget: 600 });
  assert.equal(o2.text, '');
  const o3 = pack({ ...base, snapshot: snap([line(1, { state: 'withdrawn' })], [], 12), emitted: o2.emitted, mode: 'prompt', budget: 600 });
  assert.match(o3.text, /withdrawn: \[c00001\]/);
});

test('user-scope Claude hooks: added once, existing hooks kept, removable', async () => {
  const { mkdtempSync, writeFileSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { installClaudeHooksUser, removeClaudeHooksUser } = await import('../src/client/clients.ts');
  const dir = mkdtempSync(join(tmpdir(), 'hm-claude-'));
  const prev = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = dir;
  try {
    const mine = { type: 'command', command: 'say hello' };
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ model: 'x', hooks: { Stop: [{ hooks: [mine] }] } }));
    assert.equal(installClaudeHooksUser('/opt/hm/bin/hm').ok, true);
    assert.equal(installClaudeHooksUser('/opt/hm/bin/hm').ok, true);
    const s = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
    assert.equal(s.model, 'x');
    const stop = s.hooks.Stop.flatMap((g: any) => g.hooks.map((h: any) => h.command));
    assert.deepEqual(stop, ['say hello', '/opt/hm/bin/hm hook stop'], 'installed once, user hook kept');
    removeClaudeHooksUser();
    const after = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
    assert.deepEqual(after.hooks, { Stop: [{ hooks: [mine] }] });
    writeFileSync(join(dir, 'settings.json'), '{ broken');
    assert.match(installClaudeHooksUser('/opt/hm/bin/hm').detail, /HM_CLIENT_CONFIG_INVALID/);
    assert.equal(readFileSync(join(dir, 'settings.json'), 'utf8'), '{ broken', 'nothing written on invalid JSON');
  } finally {
    if (prev === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('session title from the first message: first line, secrets masked, 80 characters, no slash commands', async () => {
  const { taskFrom } = await import('../src/client/github.ts');
  assert.equal(taskFrom('\n  Ajoute la pagination   à /patients\nensuite le reste'), 'Ajoute la pagination à /patients');
  assert.equal(taskFrom('/compact'), null);
  assert.equal(taskFrom(42), null);
  assert.ok(!taskFrom('Utilise la clé sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA pour tester')!.includes('sk-ant-api03-AAAA'));
  assert.equal(taskFrom('x'.repeat(200))!.length, 80);
});

test('hooks installed by an older copy are pointed at the launcher the app runs now', async () => {
  const { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'hm-heal-'));
  const prev = { c: process.env.CLAUDE_CONFIG_DIR, l: process.env.HM_LAUNCHER, cfg: process.env.HM_CONFIG_DIR, path: process.env.PATH };
  try {
    process.env.CLAUDE_CONFIG_DIR = join(dir, 'claude'); process.env.HM_CONFIG_DIR = join(dir, 'cfg');
    process.env.PATH = '/nonexistent'; // no claude/codex CLI: only the hooks file is rewritten
    const oldL = join(dir, 'old', 'bin', 'hm'), newL = join(dir, 'clone', 'bin', 'hm');
    for (const l of [oldL, newL]) { mkdirSync(join(l, '..'), { recursive: true }); writeFileSync(l, '#!/bin/sh\n', { mode: 0o755 }); }
    mkdirSync(process.env.HM_CONFIG_DIR, { recursive: true });
    writeFileSync(join(process.env.HM_CONFIG_DIR, 'credentials.json'), JSON.stringify({ memberships: [{ id: 'x', roots: [] }] }));
    const { installClaudeHooksUser, claudeHookLauncher, healClientLaunchers } = await import('../src/client/clients.ts');
    installClaudeHooksUser(oldL);
    assert.equal(claudeHookLauncher(), oldL);
    process.env.HM_LAUNCHER = newL;
    assert.equal(healClientLaunchers(), newL);
    assert.equal(claudeHookLauncher(), newL);
    assert.ok(!readFileSync(join(dir, 'claude', 'settings.json'), 'utf8').includes(oldL), 'the old launcher is gone');
    assert.equal(healClientLaunchers(), null, 'already pointing here: nothing to do');
  } finally {
    for (const [k, v] of [['CLAUDE_CONFIG_DIR', prev.c], ['HM_LAUNCHER', prev.l], ['HM_CONFIG_DIR', prev.cfg], ['PATH', prev.path]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('LAN address for the hub and invitations: the real local network, not Tailscale nor a /32 tunnel', () => {
  // A laptop on a school Wi-Fi with Tailscale and a VPN (WSL mirrored): Node lists Tailscale first.
  assert.equal(bestLanAddress([
    { iface: 'eth1', address: '100.101.102.103', prefix: 32 },
    { iface: 'eth0', address: '10.20.30.40', prefix: 19 },
    { iface: 'eth5', address: '10.0.7.11', prefix: 32 },
  ]), '10.20.30.40');
  assert.equal(bestLanAddress([{ iface: 'wlan0', address: '192.168.1.152', prefix: 24 }]), '192.168.1.152');
  assert.equal(bestLanAddress([{ iface: 'en0', address: '169.254.3.4', prefix: 16 }, { iface: 'ts', address: '100.64.1.2', prefix: 32 }]), undefined, 'nothing a teammate could reach');
  assert.equal(bestLanAddress([{ iface: 'a', address: '203.0.113.9', prefix: 24 }, { iface: 'b', address: '172.20.0.5', prefix: 32 }]), '172.20.0.5', 'a private address before a public one');
  assert.equal(bestLanAddress([]), undefined);
});

test('the host reaches the hub it runs here at 127.0.0.1, whatever its Wi-Fi address was', () => {
  const ports = () => [7443, 7445];
  assert.equal(hubUrlFor({ hubUrl: 'https://192.168.1.152:7445', isHost: true }, ports), 'https://127.0.0.1:7445');
  assert.equal(hubUrlFor({ hubUrl: 'https://192.168.1.152:7450', isHost: true }, ports), 'https://192.168.1.152:7450', 'a hub this computer does not run: as is');
  assert.equal(hubUrlFor({ hubUrl: 'https://192.168.1.152:7445', isHost: false }, ports), 'https://192.168.1.152:7445', 'a teammate: the address of the invitation');
  assert.equal(hubUrlFor({ hubUrl: 'http://127.0.0.1:7480', isHost: true }, ports), 'http://127.0.0.1:7480', 'dev hub untouched');
  assert.equal(hubUrlFor({ hubUrl: 'https://host.tail1234.ts.net:8443', isHost: false }, ports), 'https://host.tail1234.ts.net:8443');
});
