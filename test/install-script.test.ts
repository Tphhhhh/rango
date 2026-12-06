import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, chmodSync, symlinkSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { ghAsset } from '../src/client/github-login.ts';

const script = resolve(import.meta.dirname, '..', 'scripts', 'rango.sh');
const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
const os = process.platform === 'darwin' ? 'darwin' : 'linux';

// A PATH with only the tools the script uses: the test's own Node.js stays out of sight.
function toolsDir(root: string): string {
  const dir = join(root, 'tools'); mkdirSync(dir);
  for (const t of ['sh', 'uname', 'curl', 'grep', 'head', 'mktemp', 'rm', 'mkdir', 'tar', 'gzip', 'sha256sum', 'shasum', 'cut', 'tr', 'cat']) {
    const p = spawnSync('sh', ['-c', `command -v ${t}`], { encoding: 'utf8' }).stdout.trim();
    if (p) symlinkSync(p, join(dir, t));
  }
  return dir;
}
const exe = (path: string, body: string) => { writeFileSync(path, body); chmodSync(path, 0o755); };
// Records how npx was called, then stops.
const fakeNpx = (path: string, record: string) => exe(path, `#!/bin/sh\necho "$@" > '${record}'\n`);

// A nodejs.org stand-in served over file://: SHASUMS256.txt and one build for this computer.
function nodeDist(root: string, record: string, opts: { badSum?: boolean } = {}): string {
  const dist = join(root, 'dist'); const name = `node-v24.0.0-${os}-${arch}`;
  const build = join(root, 'build', name, 'bin'); mkdirSync(build, { recursive: true });
  exe(join(build, 'node'), '#!/bin/sh\ncase "$1" in -p) echo "[ 24, 0, 0 ]" ;; -v) echo v24.0.0 ;; esac\n');
  fakeNpx(join(build, 'npx'), record);
  mkdirSync(dist);
  const tgz = join(dist, `${name}.tar.gz`);
  execFileSync('tar', ['-czf', tgz, '-C', join(root, 'build'), name]);
  const sum = opts.badSum ? '0'.repeat(64) : createHash('sha256').update(readFileSync(tgz)).digest('hex');
  writeFileSync(join(dist, 'SHASUMS256.txt'), `${'1'.repeat(64)}  node-v24.0.0-win-x64.zip\n${sum}  ${name}.tar.gz\n`);
  return `file://${dist}`;
}

const run = (root: string, env: Record<string, string>, ...args: string[]) =>
  spawnSync(join(root, 'tools', 'sh'), [script, ...args], { encoding: 'utf8', env: { HOME: join(root, 'home'), ...env }, timeout: 60_000 });

test('join script: Node.js recent enough already there, straight to npx join', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-joinsh-'));
  try {
    const tools = toolsDir(root);
    const bin = join(root, 'bin'); mkdirSync(bin);
    symlinkSync(process.execPath, join(bin, 'node')); // the real one: 22.18 or later
    const record = join(root, 'npx-args'); fakeNpx(join(bin, 'npx'), record);
    const r = run(root, { PATH: `${bin}:${tools}`, HM_NODE_DIR: join(root, 'none') }, 'hm1.abc');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(record, 'utf8').trim(), '--yes rango-app@latest join hm1.abc');
    assert.doesNotMatch(r.stdout, /installe/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('install script: no argument opens the app, through the Node.js it installed', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-joinsh-'));
  try {
    const tools = toolsDir(root);
    const record = join(root, 'npx-args');
    const r = run(root, { PATH: tools, HM_NODE_DIST: nodeDist(root, record) });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.stdout, /✓ Node\.js v24\.0\.0 dans ~\/\.local\/share\/rango\/node/);
    assert.equal(readFileSync(record, 'utf8').trim(), '--yes rango-app@latest app');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('join script: no Node.js, the official build is checked and installed in the user folder, then npx join', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-joinsh-'));
  try {
    const tools = toolsDir(root);
    const record = join(root, 'npx-args');
    const dir = join(root, 'home', '.local', 'share', 'rango', 'node');
    const r = run(root, { PATH: tools, HM_NODE_DIST: nodeDist(root, record) }, 'hm1.abc');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.stdout, new RegExp(`Node.js n'est pas installé : je l'installe pour toi, rien que dans ton dossier \\(node-v24\\.0\\.0-${os}-${arch}\\.tar\\.gz\\)`));
    assert.match(r.stdout, /✓ Node\.js v24\.0\.0 dans ~\/\.local\/share\/rango\/node/);
    assert.ok(existsSync(join(dir, 'bin', 'node')), 'installed under ~/.local/share/rango/node');
    assert.equal(readFileSync(record, 'utf8').trim(), '--yes rango-app@latest join hm1.abc', 'the installed npx runs the join');
    // Next time: the installed copy is used, nothing downloaded.
    rmSync(record);
    const again = run(root, { PATH: tools, HM_NODE_DIST: 'file:///nowhere' }, 'hm1.def');
    assert.equal(again.status, 0, again.stderr);
    assert.equal(readFileSync(record, 'utf8').trim(), '--yes rango-app@latest join hm1.def');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('join script: a download that does not match its official SHA-256 is refused; no invitation, no run', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-joinsh-'));
  try {
    const tools = toolsDir(root);
    const record = join(root, 'npx-args');
    const r = run(root, { PATH: tools, HM_NODE_DIST: nodeDist(root, record, { badSum: true }) }, 'hm1.abc');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ne correspond pas à son empreinte officielle/);
    assert.ok(!existsSync(record), 'nothing ran');
    assert.ok(!existsSync(join(root, 'home', '.local', 'share', 'rango', 'node', 'bin', 'node')), 'nothing installed');
    const none = run(root, { PATH: tools }, 'not-an-invite');
    assert.equal(none.status, 2);
    assert.match(none.stderr, /il manque l'invitation/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('GitHub CLI release file for this computer', () => {
  assert.deepEqual(ghAsset('darwin', 'arm64', '2.89.0'), { name: 'gh_2.89.0_macOS_arm64.zip', zip: true });
  assert.deepEqual(ghAsset('linux', 'x64', '2.89.0'), { name: 'gh_2.89.0_linux_amd64.tar.gz', zip: false });
  assert.equal(ghAsset('win32', 'x64', '2.89.0'), null);
  assert.equal(ghAsset('linux', 'ia32', '2.89.0'), null);
});
