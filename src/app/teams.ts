// Teams hosted by this computer, created from the app: each is a hub process
// (one team, one port, its own folder) that the app starts again when it opens,
// so the host only ever launches the app.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { request as httpsRequest } from 'node:https';
import { older } from '../client/transport.ts';
import { VERSION } from '../shared/version.ts';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { dataDir, readJson, stateDir, writeJson } from '../client/local.ts';
import { HM_ENTRY } from '../client/builder.ts';
import { isWsl } from './pwa.ts';
import { L } from './lang.ts';

export interface HubRecord { team: string; port: number; dir: string; project: string }
export const FIRST_PORT = 7443, LAST_PORT = 7460;

const file = () => join(stateDir(), 'app', 'hubs.json');
export const listHubs = () => readJson<HubRecord[]>(file(), []);
const saveHubs = (h: HubRecord[]) => { mkdirSync(join(stateDir(), 'app'), { recursive: true }); writeJson(file(), h); };
const hubsRoot = () => join(dataDir(), 'hubs');

const listening = (port: number) => new Promise<boolean>((res) => {
  const s = createConnection({ port, host: '127.0.0.1' }, () => { s.destroy(); res(true); });
  s.on('error', () => res(false));
  s.setTimeout(800, () => { s.destroy(); res(false); });
});
const free = (port: number) => new Promise<boolean>((res) => {
  const s = createServer();
  s.once('error', () => res(false));
  s.listen(port, '0.0.0.0', () => s.close(() => res(true)));
});

function startHub(rec: HubRecord) {
  mkdirSync(rec.dir, { recursive: true });
  const log = openSync(join(rec.dir, 'hub.log'), 'a', 0o600);
  const launcher = process.env.HM_LAUNCHER;
  const [cmd, pre] = launcher && existsSync(launcher) ? [launcher, []] : [process.execPath, [...process.execArgv, HM_ENTRY]];
  const p = spawn(cmd, [...pre, 'hub', '--team', rec.team, '--port', String(rec.port), '--dir', rec.dir], { detached: true, stdio: ['ignore', log, log], env: process.env });
  p.unref();
  return p.pid;
}

// A new team for a repo: pick a free port, start its hub, read the host invitation it prints.
export async function createHub(team: string, project: string): Promise<{ rec: HubRecord; invite: string; natWarning: boolean; stop: () => void }> {
  let port = 0;
  for (let p = FIRST_PORT; p <= LAST_PORT && !port; p++) if (await free(p)) port = p;
  if (!port) throw Object.assign(new Error(L(`Aucun port libre entre ${FIRST_PORT} et ${LAST_PORT} pour le hub.`, `No free port between ${FIRST_PORT} and ${LAST_PORT} for the hub.`)), { code: 'HM_NO_PORT' });
  const slug = team.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'team';
  const rec: HubRecord = { team, port, dir: join(hubsRoot(), `${slug}-${port}`), project };
  const pid = startHub(rec);
  // Undo everything if what follows fails (the host could not join): no orphan hub.
  const stop = () => { try { if (pid) process.kill(pid); } catch { /* gone */ } saveHubs(listHubs().filter((h) => h.port !== port)); };
  const logFile = join(rec.dir, 'hub.log');
  for (let i = 0; i < 75; i++) {
    await new Promise((r) => setTimeout(r, 200));
    const text = existsSync(logFile) ? readFileSync(logFile, 'utf8') : '';
    const invite = text.match(/hm1\.[A-Za-z0-9_-]+/)?.[0];
    if (invite) {
      saveHubs([...listHubs().filter((h) => h.port !== port), rec]);
      return { rec, invite, natWarning: /HM_WSL_NAT/.test(text), stop };
    }
    if (/EADDRINUSE|Error:/.test(text)) break;
  }
  stop();
  throw Object.assign(new Error(L(`Le hub n’a pas démarré (journal : ${logFile}).`, `The hub did not start (log: ${logFile}).`)), { code: 'HM_HUB_START' });
}

// The version a running hub answers (/v1/health: nothing is sent but the request).
function hubVersion(port: number): Promise<string | null> {
  return new Promise((res) => {
    const req = httpsRequest({ host: '127.0.0.1', port, path: '/v1/health', rejectUnauthorized: false, timeout: 2000 }, (r) => {
      let s = ''; r.on('data', (d) => (s += d)); r.on('end', () => { try { res(String(JSON.parse(s).version ?? '') || null); } catch { res(null); } });
    });
    req.on('error', () => res(null)); req.on('timeout', () => { req.destroy(); res(null); });
    req.end();
  });
}
// The process listening on a port: ss on Linux, lsof elsewhere (macOS).
export function listenerPid(port: number): number | null {
  const tries: [string, string[], RegExp][] = [['ss', ['-Hltnp', `sport = :${port}`], /pid=(\d+)/], ['lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], /^(\d+)/m]];
  for (const [cmd, args, re] of tries) {
    try { const m = execFileSync(cmd, args, { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).match(re); if (m) return Number(m[1]); } catch { /* not there */ }
  }
  return null;
}
// Only a rango hub started for that port is ever stopped.
export function isHubProcess(pid: number, port: number): boolean {
  let args = '';
  try { args = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').join(' '); }
  catch { try { args = execFileSync('ps', ['-o', 'args=', '-p', String(pid)], { encoding: 'utf8', timeout: 5000 }); } catch { return false; } }
  return /(^|\s)hub(\s|$)/.test(args) && args.includes(`--port ${port}`);
}

// When the app opens: every team this computer hosts is up again, on this version.
// A hub still running an older rango (it outlives app updates) is restarted:
// its data stays in its folder, teammates reconnect by themselves.
export async function ensureHubs(): Promise<number> {
  let started = 0;
  for (const rec of listHubs()) {
    if (!existsSync(rec.dir)) continue;
    if (await listening(rec.port)) {
      const v = await hubVersion(rec.port);
      if (!v || !older(v, VERSION)) continue;
      const pid = listenerPid(rec.port);
      if (!pid || !isHubProcess(pid, rec.port)) continue;
      try { process.kill(pid); } catch { continue; }
      for (let i = 0; i < 50 && await listening(rec.port); i++) await new Promise((r) => setTimeout(r, 100));
      if (await listening(rec.port)) continue;
    }
    startHub(rec); started++;
  }
  return started;
}

// Windows (WSL): teammates reach the hub only if the Hyper-V firewall lets the port in.
function hyperVPorts(): string[] {
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-NetFirewallHyperVRule -ErrorAction SilentlyContinue | Where-Object { ($_.Name -like 'rango*' -or $_.Name -like 'harness-multi*') -and $_.Enabled -eq 'True' } | ForEach-Object { $_.LocalPorts }"], { encoding: 'utf8', timeout: 15_000, cwd: '/mnt/c' });
    return out.split(/\s+/).filter(Boolean);
  } catch { return []; }
}
export function firewallBlocks(port: number): boolean {
  if (!isWsl()) return false;
  return !hyperVPorts().some((p) => { const [a, b] = p.split('-').map(Number); return b ? port >= a && port <= b : port === a; });
}
// One rule for every port a hub may use; Windows asks the user for approval (UAC).
export function openFirewall(): boolean {
  const cmd = `New-NetFirewallHyperVRule -Name 'rango-hubs' -DisplayName 'rango hubs (TCP ${FIRST_PORT}-${LAST_PORT})' -Direction Inbound -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -Protocol TCP -LocalPorts ${FIRST_PORT}-${LAST_PORT} -Action Allow`;
  const b64 = Buffer.from(cmd, 'utf16le').toString('base64');
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-EncodedCommand','${b64}'`], { timeout: 180_000, cwd: '/mnt/c' });
  } catch { return false; }
  return !firewallBlocks(FIRST_PORT) && !firewallBlocks(LAST_PORT);
}
