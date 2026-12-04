// Tailscale Funnel: a teammate far away reaches the hub with nothing to install.
// Raw TCP forwarding (tailscale funnel --tcp): Funnel routes each connection by
// its SNI name without decrypting it, so the hub still presents its own
// certificate and the fingerprint pinned in the invitation still guards the join.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Resolver } from 'node:dns/promises';
import { connect as tlsConnect } from 'node:tls';
import { fetchPinnedCert, HmError } from './transport.ts';

export const FUNNEL_PORTS = [443, 8443, 10000]; // the only ports Funnel accepts

export class FunnelError extends Error {
  code: string; url?: string; next?: string;
  constructor(code: string, message: string, opts: { url?: string; next?: string } = {}) {
    super(message); this.code = code; this.url = opts.url; this.next = opts.next;
  }
}

const isWsl = () => { try { return readFileSync('/proc/sys/kernel/osrelease', 'utf8').toLowerCase().includes('microsoft'); } catch { return false; } };

// The tailscale CLI: on PATH, the Windows one from WSL, or the one inside the macOS app.
export function findTailscale(): string | null {
  const candidates = process.env.HM_TAILSCALE ? [process.env.HM_TAILSCALE] : [
    'tailscale',
    ...(isWsl() ? ['tailscale.exe', '/mnt/c/Program Files/Tailscale/tailscale.exe'] : []),
    ...(process.platform === 'darwin' ? ['/Applications/Tailscale.app/Contents/MacOS/Tailscale'] : []),
  ];
  for (const bin of candidates) {
    const r = spawnSync(bin, ['version'], { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (!r.error && r.status === 0) return bin;
  }
  return null;
}

export interface TailscaleStatus { running: boolean; state: string; dnsName: string | null }

export function parseStatus(text: string): TailscaleStatus {
  let j: any = null;
  try { j = JSON.parse(text); } catch { /* not JSON: daemon not reachable */ }
  const state = String(j?.BackendState ?? 'unknown');
  const dns = String(j?.Self?.DNSName ?? '').replace(/\.$/, '').toLowerCase();
  return { running: state === 'Running', state, dnsName: dns || null };
}

// The Funnel port for this hub: the one already forwarding to it, else the first free one.
export function pickFunnelPort(serveStatus: string, hubPort: number): number | null {
  let cfg: any = null;
  try { cfg = JSON.parse(serveStatus); } catch { /* "No serve config" */ }
  const tcp: Record<string, any> = cfg?.TCP ?? {};
  const ours = (h: any) => typeof h?.TCPForward === 'string' && /^(?:127\.0\.0\.1|localhost):(\d+)$/.exec(h.TCPForward)?.[1] === String(hubPort);
  return FUNNEL_PORTS.find((p) => ours(tcp[String(p)])) ?? FUNNEL_PORTS.find((p) => !tcp[String(p)]) ?? null;
}

export const funnelUrl = (dnsName: string, port: number) => `https://${dnsName}${port === 443 ? '' : `:${port}`}`;

// The first time, Tailscale prints a link to turn Funnel on for the tailnet and
// waits until it is done: report the link as soon as it shows.
function runTailscale(bin: string, args: string[], timeoutMs: number, onUrl?: (url: string) => void) {
  return new Promise<{ code: number | null; out: string; timedOut: boolean; url?: string }>((resolve) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; let url: string | undefined; let timedOut = false;
    const onData = (d: Buffer) => {
      out += d;
      const m = !url && out.match(/https:\/\/login\.tailscale\.com\/\S+/);
      if (m) { url = m[0]; onUrl?.(url); }
    };
    p.stdout.on('data', onData); p.stderr.on('data', onData);
    const timer = setTimeout(() => { timedOut = true; p.kill(); }, timeoutMs);
    p.on('error', (e) => { clearTimeout(timer); resolve({ code: null, out: out + e.message, timedOut, url }); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, out, timedOut, url }); });
  });
}

const lastLines = (s: string) => s.trim().split(/\r?\n/).slice(-2).join(' ').trim();

// The Funnel relays as a teammate elsewhere reaches them: public DNS, not MagicDNS.
// From the host itself MagicDNS gives its tailnet address, which WSL cannot reach.
async function publicAddresses(name: string): Promise<string[]> {
  if (!name.endsWith('.ts.net')) return [];
  const r = new Resolver({ timeout: 2500, tries: 1 });
  r.setServers(['1.1.1.1', '8.8.8.8']);
  try { return (await r.resolve4(name)).slice(0, 2); } catch { return []; }
}

// Fingerprint of the certificate served at host:port for that SNI name (nothing sent).
function certAt(host: string, servername: string, port: number, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    const s = tlsConnect({ host, port, servername, rejectUnauthorized: false, timeout: timeoutMs }, () => { const fp = s.getPeerCertificate()?.fingerprint256; s.end(); resolve(fp ?? null); });
    s.on('timeout', () => { s.destroy(); resolve(null); });
    s.on('error', () => resolve(null));
  });
}

// Does the Funnel address answer with the hub certificate? Through the public relays
// first (the teammate's path), then the name as this computer resolves it.
// 'wrong': it answers, but with another certificate than the hub's.
export async function funnelAnswers(url: string, fingerprint: string, timeoutMs = 3000): Promise<boolean | 'wrong'> {
  const u = new URL(url);
  const port = Number(u.port || 443);
  for (const ip of await publicAddresses(u.hostname)) {
    const fp = await certAt(ip, u.hostname, port, timeoutMs);
    if (fp) return fp === fingerprint ? true : 'wrong';
  }
  try { await fetchPinnedCert(url, fingerprint, timeoutMs); return true; }
  catch (e) { return e instanceof HmError && e.code === 'HM_CERT_CHANGED' ? 'wrong' : false; }
}

// Only Tailscale names: the app checks no other address on the page's behalf.
export const isFunnelUrl = (url: string) => /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net(?::\d{1,5})?$/.test(url);

export interface ExposeOptions {
  hubUrl: string;                       // the host's own address of the hub (its port is the one forwarded)
  fingerprint: string;                  // the hub certificate members pin
  waitMs?: number;                      // time left to turn Funnel on in the browser
  onEnableUrl?: (url: string) => void;
  verify?: boolean;                     // check the public address answers with the hub certificate
}
export interface Exposed { url: string; port: number; verified: boolean; offCommand: string }

export async function exposeHub(o: ExposeOptions): Promise<Exposed> {
  const hub = new URL(o.hubUrl);
  if (hub.protocol !== 'https:' || !o.fingerprint) throw new FunnelError('HM_FUNNEL_DEV_HUB', 'a dev hub (plain HTTP) cannot be reached from outside', { next: 'start the hub without --dev' });
  const hubPort = Number(hub.port || 443);
  // Funnel forwards to this computer: the hub must run here, with the certificate members pin.
  try { await fetchPinnedCert(`https://127.0.0.1:${hubPort}`, o.fingerprint, 2000); }
  catch { throw new FunnelError('HM_HUB_NOT_LOCAL', `the team hub does not answer on this computer (port ${hubPort})`, { next: 'run this on the computer that hosts the hub, while the hub runs' }); }

  const bin = findTailscale();
  if (!bin) throw new FunnelError('HM_TAILSCALE_MISSING', 'Tailscale is not installed on this computer', { url: 'https://tailscale.com/download', next: `install Tailscale${isWsl() ? ' on Windows' : ''} (https://tailscale.com/download) and sign in, then rerun` });
  const s = parseStatus(spawnSync(bin, ['status', '--json'], { encoding: 'utf8', timeout: 10_000 }).stdout ?? '');
  if (!s.running) throw new FunnelError('HM_TAILSCALE_DOWN', `Tailscale is not connected (${s.state})`, { next: 'open Tailscale and sign in (tailscale up), then rerun' });
  if (!s.dnsName) throw new FunnelError('HM_TAILSCALE_DOWN', 'this computer has no Tailscale name (MagicDNS is off)', { url: 'https://login.tailscale.com/admin/dns', next: 'turn MagicDNS on (https://login.tailscale.com/admin/dns), then rerun' });

  const port = pickFunnelPort(spawnSync(bin, ['serve', 'status', '--json'], { encoding: 'utf8', timeout: 10_000 }).stdout ?? '', hubPort);
  if (port === null) throw new FunnelError('HM_FUNNEL_PORTS_BUSY', `Funnel ports ${FUNNEL_PORTS.join(', ')} already serve something else on this computer`, { next: 'tailscale serve status, free one of them, then rerun' });
  const r = await runTailscale(bin, ['funnel', '--bg', '--tcp', String(port), `tcp://127.0.0.1:${hubPort}`], o.waitMs ?? 20_000, o.onEnableUrl);
  if (r.code !== 0) {
    if (r.url) throw new FunnelError('HM_FUNNEL_DISABLED', 'Funnel is not turned on for this tailnet yet', { url: r.url, next: `open ${r.url}, turn it on (once), then rerun` });
    if (/access denied|permission denied/i.test(r.out)) throw new FunnelError('HM_TAILSCALE_OPERATOR', 'Tailscale does not let this user change what it serves', { next: 'sudo tailscale set --operator=$USER, then rerun' });
    throw new FunnelError('HM_FUNNEL_FAILED', `tailscale funnel ${r.timedOut ? 'did not finish' : 'failed'}: ${lastLines(r.out) || `exit ${r.code}`}`, { next: 'tailscale funnel status' });
  }

  const url = funnelUrl(s.dnsName, port);
  const wrong = () => new FunnelError('HM_FUNNEL_WRONG_TARGET', `${url} answers with another certificate than the hub's`, { next: 'tailscale serve status' });
  let verified = false;
  for (let i = 0; o.verify !== false && i < 3 && !verified; i++) {
    const r = await funnelAnswers(url, o.fingerprint);
    if (r === 'wrong') throw wrong();
    verified = r;
    if (!verified && i < 2) await new Promise((res) => setTimeout(res, 1500));
  }
  return { url, port, verified, offCommand: `tailscale funnel --tcp=${port} off` };
}
