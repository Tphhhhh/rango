import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHub } from '../src/hub/main.ts';
import { decodeInvite } from '../src/shared/invite.ts';
import { exposeHub, funnelAnswers, funnelUrl, isFunnelUrl, parseStatus, pickFunnelPort, FunnelError } from '../src/client/funnel.ts';

test('Funnel check: the hub certificate, another one, or nothing yet', async () => {
  assert.ok(isFunnelUrl('https://desktop-ab12.tail5678.ts.net'));
  assert.ok(isFunnelUrl('https://desktop-ab12.tail5678.ts.net:8443'));
  for (const bad of ['http://x.tail1.ts.net', 'https://evil.example', 'https://x.ts.net.evil.example', 'https://127.0.0.1', 'https://x.tail1.ts.net/path']) assert.ok(!isFunnelUrl(bad), bad);
  const dir = mkdtempSync(join(tmpdir(), 'hm-funnel-check-'));
  const h = await startHub({ port: 0, bind: '127.0.0.1', advertise: '127.0.0.1', dataDir: join(dir, 'hub'), quiet: true });
  let open = true;
  try {
    assert.equal(await funnelAnswers(h.url, h.fingerprint), true);
    assert.equal(await funnelAnswers(h.url, 'AA:BB'), 'wrong');
    await h.close(); open = false;
    assert.equal(await funnelAnswers(h.url, h.fingerprint, 1000), false, 'nothing answers yet');
  } finally {
    if (open) await h.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('tailscale status: running state and MagicDNS name', () => {
  assert.deepEqual(parseStatus(JSON.stringify({ BackendState: 'Running', Self: { DNSName: 'Laptop.tail1234.ts.net.' } })),
    { running: true, state: 'Running', dnsName: 'laptop.tail1234.ts.net' });
  assert.equal(parseStatus(JSON.stringify({ BackendState: 'NeedsLogin', Self: {} })).running, false);
  assert.deepEqual(parseStatus('failed to connect to local tailscaled'), { running: false, state: 'unknown', dnsName: null });
});

test('Funnel port: the one already forwarding to the hub, else the first free one', () => {
  assert.equal(pickFunnelPort('No serve config', 7443), 443);
  assert.equal(pickFunnelPort('{}', 7443), 443);
  assert.equal(pickFunnelPort(JSON.stringify({ TCP: { 443: { HTTPS: true } } }), 7443), 8443);
  assert.equal(pickFunnelPort(JSON.stringify({ TCP: { 10000: { TCPForward: 'localhost:7443' } } }), 7443), 10000);
  assert.equal(pickFunnelPort(JSON.stringify({ TCP: { 443: { TCPForward: '127.0.0.1:7444' } } }), 7443), 8443);
  assert.equal(pickFunnelPort(JSON.stringify({ TCP: { 443: { HTTPS: true }, 8443: { HTTPS: true }, 10000: { TCPForward: '127.0.0.1:22' } } }), 7443), null);
  assert.equal(funnelUrl('laptop.tail1234.ts.net', 443), 'https://laptop.tail1234.ts.net');
  assert.equal(funnelUrl('laptop.tail1234.ts.net', 8443), 'https://laptop.tail1234.ts.net:8443');
});

function fakeTailscale(dir: string) {
  const wrapper = join(dir, 'tailscale');
  writeFileSync(wrapper, `#!/bin/sh\nexec "${process.execPath}" "${fileURLToPath(new URL('./fixtures/fake-tailscale.mjs', import.meta.url))}" "$@"\n`);
  chmodSync(wrapper, 0o755);
  return wrapper;
}

test('exposeHub: from a missing Tailscale to a Funnel address for the hub', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hm-funnel-'));
  const h = await startHub({ port: 0, bind: '127.0.0.1', advertise: '127.0.0.1', dataDir: join(dir, 'hub'), quiet: true });
  const hubPort = new URL(h.url).port;
  const wrapper = fakeTailscale(dir);
  const log = join(dir, 'calls.log');
  const saved = { bin: process.env.HM_TAILSCALE, ts: process.env.FAKE_TS, log: process.env.FAKE_TS_LOG };
  process.env.FAKE_TS_LOG = log;
  const run = (fake: object, extra: object = {}) => { process.env.FAKE_TS = JSON.stringify(fake); return exposeHub({ hubUrl: h.url, fingerprint: h.fingerprint, verify: false, ...extra }); };
  const fails = (code: string) => (e: unknown) => e instanceof FunnelError && e.code === code;
  try {
    process.env.HM_TAILSCALE = join(dir, 'nothing-here');
    await assert.rejects(run({}), fails('HM_TAILSCALE_MISSING'));
    process.env.HM_TAILSCALE = wrapper;

    await assert.rejects(exposeHub({ hubUrl: 'http://127.0.0.1:7480', fingerprint: '' }), fails('HM_FUNNEL_DEV_HUB'));
    await assert.rejects(exposeHub({ hubUrl: h.url, fingerprint: 'AA:BB', verify: false }), fails('HM_HUB_NOT_LOCAL'));
    await assert.rejects(run({ status: { BackendState: 'NeedsLogin' } }), fails('HM_TAILSCALE_DOWN'));
    await assert.rejects(run({ funnel: 'denied' }), fails('HM_TAILSCALE_OPERATOR'));
    await assert.rejects(run({ serve: { TCP: { 443: { HTTPS: true }, 8443: { HTTPS: true }, 10000: { HTTPS: true } } } }), fails('HM_FUNNEL_PORTS_BUSY'));

    // First time: Tailscale prints an approval link and waits; the link is reported at once.
    const links: string[] = [];
    await assert.rejects(run({ funnel: 'enable' }, { waitMs: 1500, onEnableUrl: (u: string) => links.push(u) }),
      (e: any) => fails('HM_FUNNEL_DISABLED')(e) && e.url === 'https://login.tailscale.com/f/funnel?node=nTEST');
    assert.deepEqual(links, ['https://login.tailscale.com/f/funnel?node=nTEST']);

    writeFileSync(log, '');
    const ok = await run({});
    assert.deepEqual(ok, { url: 'https://laptop.tail1234.ts.net', port: 443, verified: false, offCommand: 'tailscale funnel --tcp=443 off' });
    const calls = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(calls.at(-1), ['funnel', '--bg', '--tcp', '443', `tcp://127.0.0.1:${hubPort}`]);

    // 443 already serves a website: the hub takes the next Funnel port.
    assert.equal((await run({ serve: { TCP: { 443: { HTTPS: true } } } })).url, 'https://laptop.tail1234.ts.net:8443');
  } finally {
    for (const [k, v] of [['HM_TAILSCALE', saved.bin], ['FAKE_TS', saved.ts], ['FAKE_TS_LOG', saved.log]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    await h.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('rango invite --via funnel: the line carries the Funnel address and the same pinned certificate', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hm-funnel-cli-'));
  const h = await startHub({ port: 0, bind: '127.0.0.1', advertise: '127.0.0.1', dataDir: join(dir, 'hub'), quiet: true });
  const git = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
  const home = join(dir, 'home'); mkdirSync(home);
  // Tailscale names this computer "localhost": the address check stays on this machine (nothing on 443).
  const env = { PATH: process.env.PATH!, HOME: home, HM_CONFIG_DIR: join(home, 'cfg'), HM_STATE_DIR: join(home, 'state'), HM_TAILSCALE: fakeTailscale(dir),
    FAKE_TS: JSON.stringify({ status: { BackendState: 'Running', Self: { DNSName: 'localhost.' } } }), ...git };
  const repo = join(dir, 'repo');
  const sh = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, env: { PATH: process.env.PATH!, ...git }, stdio: 'pipe' });
  sh(dir, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  sh(dir, 'clone', '-q', join(dir, 'origin.git'), repo);
  writeFileSync(join(repo, 'README.md'), 'x\n'); sh(repo, 'add', '.'); sh(repo, 'commit', '-qm', 'init'); sh(repo, 'push', '-q', 'origin', 'HEAD:main');
  // Async on purpose: the hub runs in this process.
  const hm = (args: string[]) => new Promise<{ code: number | null; out: string }>((res) => {
    const p = spawn(resolve(import.meta.dirname, '..', 'bin', 'hm'), args, { cwd: repo, env });
    let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => res({ code, out })); p.stdin.end();
  });
  try {
    const j = await hm(['join', h.hostInvite!, '--yes', '--no-clients']);
    assert.equal(j.code, 0, j.out);
    const r = await hm(['invite', 'pote', '--via', 'funnel']);
    assert.equal(r.code, 0, r.out);
    const inv = decodeInvite(r.out.match(/hm1\.[\w-]+/)![0]);
    assert.equal(inv.u, 'https://localhost');
    assert.equal(inv.f, h.fingerprint);
    assert.equal(inv.n, 'pote');
    assert.match(r.out, /HM_FUNNEL_UNVERIFIED/);
    assert.match(r.out, /tailscale funnel --tcp=443 off/);
    // Without --via, the Wi-Fi address as before.
    assert.equal(decodeInvite((await hm(['invite', 'voisin'])).out.match(/hm1\.[\w-]+/)![0]).u, h.url);
  } finally {
    await h.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
