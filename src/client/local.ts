// Local state: one module owns every file under the config and state dirs.
// Files are JSON, written to a temp file then renamed; shared files go through
// a single exclusive-create lock (a lock whose process is dead is taken over).
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync, appendFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { dirname, join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { redact } from '../shared/redact.ts';

// rango was called harness-multi. The first time, each of its folders takes the new
// name and the old one becomes a link to it: hubs, hooks and servers still running
// with the old path keep working, nothing has to be rewritten.
const renamed = new Set<string>();
export function ourDir(base: string): string {
  const dir = join(base, 'rango');
  if (!renamed.has(base)) {
    renamed.add(base);
    const old = join(base, 'harness-multi');
    try {
      if (!existsSync(dir) && lstatSync(old).isDirectory()) { renameSync(old, dir); symlinkSync('rango', old); }
    } catch { /* nothing to move, or another process just did */ }
  }
  return dir;
}
export const configDir = () => process.env.HM_CONFIG_DIR ?? ourDir(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'));
export const stateDir = () => process.env.HM_STATE_DIR ?? ourDir(process.env.XDG_STATE_HOME ?? join(homedir(), '.local', 'state'));
// Hubs, the installed app, the helpers it downloads (gh, Node.js for scripts/rango.sh).
export const dataDir = () => ourDir(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'));

// Ports of the hubs this computer runs (teams created from the app, see app/teams.ts).
export const localHubPorts = (): number[] => readJson<{ port: number }[]>(join(stateDir(), 'app', 'hubs.json'), []).map((h) => h?.port).filter(Number.isInteger);

export interface Membership {
  id: string; // local id: hub url + member id
  hubUrl: string;
  fingerprint: string; // empty for dev (http://127.0.0.1)
  certPem?: string;
  teamId: string;
  teamName: string;
  lang: 'en' | 'fr';
  memberId: string;
  name: string;
  token: string;
  isHost: boolean;
  remote: string; // normalised owner/repo form
  roots: string[]; // enrolled clone paths
  defaultBranch: string;
  generation: number;
  activated: boolean;
  acceptedPolicyHash?: string;
}

interface Credentials { version: 1; memberships: Membership[] }

export function readJson<T>(file: string, fallback: T): T {
  try { return JSON.parse(readFileSync(file, 'utf8')) as T; } catch { return fallback; }
}

export function writeJson(file: string, data: unknown, mode = 0o600) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode });
  renameSync(tmp, file);
}

function pidAlive(pid: number) {
  try { process.kill(pid, 0); return true; } catch (e: any) { return e?.code === 'EPERM'; }
}

export function withLock<T>(name: string, fn: () => T, waitMs = 1500): T {
  const lock = join(stateDir(), 'locks', `${name}.lock`);
  mkdirSync(dirname(lock), { recursive: true });
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      mkdirSync(lock);
      writeFileSync(join(lock, 'pid'), String(process.pid));
      break;
    } catch (e: any) {
      if (e?.code !== 'EEXIST') throw e;
      let stale = false;
      try {
        const pid = Number(readFileSync(join(lock, 'pid'), 'utf8'));
        stale = !pid || !pidAlive(pid) || Date.now() - statSync(lock).mtimeMs > 30_000;
      } catch { stale = Date.now() - safeMtime(lock) > 2000; }
      if (stale) { rmSync(lock, { recursive: true, force: true }); continue; }
      if (Date.now() > deadline) throw new Error(`HM_LOCK_BUSY: ${name}`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try { return fn(); } finally { rmSync(lock, { recursive: true, force: true }); }
}

export function tryLock(name: string): (() => void) | null {
  const lock = join(stateDir(), 'locks', `${name}.lock`);
  mkdirSync(dirname(lock), { recursive: true });
  try {
    mkdirSync(lock);
  } catch {
    try {
      const pid = Number(readFileSync(join(lock, 'pid'), 'utf8'));
      if (pid && pidAlive(pid)) return null;
    } catch { if (Date.now() - safeMtime(lock) < 2000) return null; }
    rmSync(lock, { recursive: true, force: true });
    try { mkdirSync(lock); } catch { return null; }
  }
  writeFileSync(join(lock, 'pid'), String(process.pid));
  return () => rmSync(lock, { recursive: true, force: true });
}

function safeMtime(p: string) { try { return statSync(p).mtimeMs; } catch { return 0; } }

// --- credentials
const credFile = () => join(configDir(), 'credentials.json');
export function loadCredentials(): Credentials {
  const c = readJson<Credentials>(credFile(), { version: 1, memberships: [] });
  if (!Array.isArray(c.memberships)) c.memberships = [];
  return c;
}
export function saveCredentials(c: Credentials) {
  writeJson(credFile(), c);
  chmodSync(credFile(), 0o600);
  writeRoots(c);
}
export function upsertMembership(m: Membership) {
  withLock('credentials', () => {
    const c = loadCredentials();
    const i = c.memberships.findIndex((x) => x.id === m.id);
    if (i >= 0) c.memberships[i] = m; else c.memberships.push(m);
    saveCredentials(c);
  });
}
export function removeMembership(id: string) {
  withLock('credentials', () => {
    const c = loadCredentials();
    c.memberships = c.memberships.filter((x) => x.id !== id);
    saveCredentials(c);
  });
}
function writeRoots(c: Credentials) {
  const roots = [...new Set(c.memberships.filter((m) => m.activated).flatMap((m) => m.roots))];
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(join(stateDir(), 'roots'), roots.join('\n') + (roots.length ? '\n' : ''));
}

export function membershipForRoot(root: string): Membership | undefined {
  return loadCredentials().memberships.find((m) => m.roots.includes(root));
}

// --- machine and worktree identity
export function machineId(): string {
  const f = join(stateDir(), 'machine-id');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  const id = createHash('sha256').update(hostname() + randomBytes(16).toString('hex')).digest('hex').slice(0, 16);
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(f, id);
  return id;
}
export const worktreeId = (toplevel: string) => 'w' + createHash('sha256').update(machineId() + '\0' + toplevel).digest('hex').slice(0, 11);

// --- per-session / per-worktree / per-membership files
export const sessionFile = (id: string) => join(stateDir(), 'sessions', `${id.replace(/[^\w.-]/g, '_')}.json`);
export const worktreeFile = (id: string) => join(stateDir(), 'worktrees', `${id}.json`);
export const cacheFile = (m: Membership) => join(stateDir(), 'cache', `${m.id.replace(/[^\w.-]/g, '_')}-g${m.generation}.json`);
export const breakerFile = (m: Membership) => join(stateDir(), 'breaker', `${m.id.replace(/[^\w.-]/g, '_')}.json`);
export const pausedFile = (m: Membership) => join(stateDir(), 'paused', `${m.id.replace(/[^\w.-]/g, '_')}`);

export function log(msg: string) {
  try {
    mkdirSync(stateDir(), { recursive: true });
    const f = join(stateDir(), 'hooks.log');
    appendFileSync(f, `${new Date().toISOString()} ${redact(msg).text}\n`, { mode: 0o600 });
  } catch { /* logging never breaks a hook */ }
}
