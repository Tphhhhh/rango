// "Update" in the app. From a git checkout: pull, rebuild, and restart the local
// server on the same port (the page reloads by itself). From npm: say which
// version is out; `npx rango-app@latest app` replaces the server.
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../shared/version.ts';
import { stateDir } from '../client/local.ts';
import { useSshAgent, sshRefused, sshHint } from './ssh-agent.ts';
import { L } from './lang.ts';

const BUNDLED = import.meta.url.endsWith('/dist/hm.js');
export const ROOT = fileURLToPath(new URL(BUNDLED ? '../' : '../../', import.meta.url));
const isGit = () => existsSync(join(ROOT, '.git'));

export interface UpdateInfo { kind: 'git' | 'npm'; available: boolean; behind?: number; local?: boolean; branch?: string; latest?: string }

function run(cmd: string, args: string[], timeout = 30_000, env?: NodeJS.ProcessEnv): Promise<string> {
  useSshAgent();
  return new Promise((resolve, reject) => execFile(cmd, args, {
    cwd: ROOT, timeout, maxBuffer: 8 << 20,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? 'ssh -o BatchMode=yes', ...env },
  }, (e, out, err) => {
    if (!e) return resolve(String(out));
    const all = String(err || out || e.message).trim();
    const msg = all.split('\n').filter(Boolean).slice(-3).join(' ');
    reject(new Error(sshRefused(all) ? `${msg} ${sshHint()}` : msg || e.message));
  }));
}

// The commit this server runs: recorded by the build, or HEAD when it started from the sources.
function builtCommit(): string | null {
  if (BUNDLED) { try { return JSON.parse(readFileSync(join(ROOT, 'dist', 'build.json'), 'utf8')).commit ?? null; } catch { return null; } }
  return null;
}
let running: string | null = builtCommit();
if (!BUNDLED && isGit()) run('git', ['rev-parse', 'HEAD']).then((h) => { running = h.trim(); }).catch(() => {});

const newer = (a: string, b: string) => {
  const pa = a.split(/[.-]/).map(Number), pb = b.split(/[.-]/).map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};

let info: UpdateInfo | null = null;
let busy = false, lastLocal = 0, lastRemote = 0;

async function check() {
  const now = Date.now();
  if (isGit()) {
    if (now - lastLocal < 15_000) return;
    lastLocal = now;
    // The network part (fetch) every 10 minutes; HEAD and the counts every 15 s.
    if (now - lastRemote > 10 * 60_000) { lastRemote = now; await run('git', ['fetch', '--quiet'], 20_000).catch(() => {}); }
    const head = (await run('git', ['rev-parse', 'HEAD'])).trim();
    const branch = (await run('git', ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
    const behind = Number((await run('git', ['rev-list', '--count', 'HEAD..@{u}']).catch(() => '0')).trim()) || 0;
    const local = !!running && head !== running;
    info = { kind: 'git', branch, behind, local, available: behind > 0 || local };
  } else {
    if (now - lastRemote < 6 * 3600_000) return;
    lastRemote = now;
    const r = await fetch('https://registry.npmjs.org/rango-app/latest', { signal: AbortSignal.timeout(5000) });
    const latest = r.ok ? String((await r.json()).version) : VERSION;
    info = { kind: 'npm', latest, available: newer(latest, VERSION) };
  }
}

export function updateInfo(): UpdateInfo | null {
  if (!busy && process.env.HM_NO_UPDATE_CHECK !== '1') { busy = true; check().catch(() => {}).finally(() => { busy = false; }); }
  return info;
}

// Pull and rebuild while this server keeps running; the caller then restarts it.
export async function applyUpdate(): Promise<{ pulled: number }> {
  if (!isGit()) throw Object.assign(new Error(L('Installé depuis npm : lance npx rango-app@latest app pour mettre à jour.', 'Installed from npm: run npx rango-app@latest app to update.')), { code: 'HM_UPDATE_NPM' });
  const before = (await run('git', ['rev-parse', 'HEAD'])).trim();
  const behind = Number((await run('git', ['rev-list', '--count', 'HEAD..@{u}']).catch(() => '0')).trim()) || 0;
  if (behind > 0) await run('git', ['pull', '--ff-only', '--quiet'], 120_000);
  const after = (await run('git', ['rev-parse', 'HEAD'])).trim();
  const changed = before !== after ? await run('git', ['diff', '--name-only', before, after]) : '';
  const npm = join(dirname(process.execPath), 'npm');
  const path = `${dirname(process.execPath)}:${process.env.PATH ?? ''}`;
  if (/^package(-lock)?\.json$/m.test(changed) || !existsSync(join(ROOT, 'node_modules'))) {
    // --no-save: npm must not rewrite package-lock.json (it reorders keys), or the checkout
    // is left modified and the next pull that touches the file is refused.
    await run(existsSync(npm) ? npm : 'npm', ['install', '--no-audit', '--no-fund', '--no-save'], 600_000, { PATH: path });
  }
  await run(process.execPath, [join(ROOT, 'scripts', 'build.mjs')], 180_000, { PATH: path });
  lastLocal = 0;
  return { pulled: behind };
}

// A new server on the same port, started once this one has exited.
export function restartServer(port: number, close: () => Promise<void>) {
  // Run as a service (systemd, see the README): the supervisor starts the new version.
  if (process.env.HM_SUPERVISED === '1') { setTimeout(() => { void close().finally(() => process.exit(0)); }, 150); return; }
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  const entry = existsSync(join(ROOT, 'dist', 'hm.js')) ? join(ROOT, 'dist', 'hm.js') : join(ROOT, 'src', 'hm.ts');
  const node = [process.execPath, ...process.execArgv].map(q).join(' ');
  const script = `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.2; done; exec ${node} ${q(entry)} open --serve --port ${port}`;
  mkdirSync(join(stateDir(), 'app'), { recursive: true });
  const log = openSync(join(stateDir(), 'app', 'server.log'), 'a', 0o600);
  spawn('sh', ['-c', script], { detached: true, stdio: ['ignore', log, log], env: process.env }).unref();
  setTimeout(() => { void close().finally(() => process.exit(0)); }, 150);
}
