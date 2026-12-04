import { request as httpRequest } from 'node:http';
import { request as httpsRequest, Agent as HttpsAgent } from 'node:https';
import { connect as tlsConnect } from 'node:tls';
import { isIP } from 'node:net';
import type { PeerCertificate } from 'node:tls';
import type { Membership } from './local.ts';
import { VERSION } from '../shared/version.ts';
import { breakerFile, readJson, writeJson, log, localHubPorts } from './local.ts';

export class HmError extends Error {
  code: string; status: number; requestId?: string; transport: boolean;
  constructor(code: string, message: string, opts: { status?: number; requestId?: string; transport?: boolean } = {}) {
    super(message); this.code = code; this.status = opts.status ?? 0; this.requestId = opts.requestId; this.transport = !!opts.transport;
  }
}

export interface Target { hubUrl: string; fingerprint: string; certPem?: string; token?: string }

// Fetches the hub certificate WITHOUT sending anything, and checks its
// fingerprint against the invitation before any credential leaves the laptop.
// The host name goes in SNI: Tailscale Funnel routes the connection by it.
export function fetchPinnedCert(hubUrl: string, expectedFingerprint: string, timeoutMs = 3000): Promise<string> {
  const u = new URL(hubUrl);
  return new Promise((resolve, reject) => {
    const sock = tlsConnect({ host: u.hostname, port: Number(u.port || 443), rejectUnauthorized: false, servername: isIP(u.hostname) ? undefined : u.hostname, timeout: timeoutMs }, () => {
      const cert = sock.getPeerCertificate(true) as PeerCertificate;
      sock.end();
      if (!cert?.raw) return reject(new HmError('HM_TLS', 'no certificate presented by the hub', { transport: true }));
      if (cert.fingerprint256 !== expectedFingerprint) {
        return reject(new HmError('HM_CERT_CHANGED', `hub certificate changed (expected ${expectedFingerprint.slice(0, 11)}…, got ${cert.fingerprint256.slice(0, 11)}…)`));
      }
      const b64 = cert.raw.toString('base64').match(/.{1,64}/g)!.join('\n');
      resolve(`-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`);
    });
    sock.on('timeout', () => { sock.destroy(); reject(new HmError('HM_HUB_UNREACHABLE', `timeout reaching ${u.host}`, { transport: true })); });
    sock.on('error', (e: any) => reject(new HmError('HM_HUB_UNREACHABLE', `${e.code ?? 'error'} reaching ${u.host}`, { transport: true })));
  });
}

// One agent per pinned fingerprint: a kept-alive socket is only ever reused for
// the pin it was verified against (checkServerIdentity runs once per socket), and
// no TLS session resumption, so every new socket gets a full certificate check.
const agents = new Map<string, HttpsAgent>();
function agentFor(fingerprint: string) {
  let a = agents.get(fingerprint);
  if (!a) { a = new HttpsAgent({ keepAlive: true, maxCachedSessions: 0 }); agents.set(fingerprint, a); }
  return a;
}

export function call<T = any>(t: Target, method: string, path: string, body?: unknown, timeoutMs = 1500): Promise<T> {
  const u = new URL(path, t.hubUrl);
  const isHttps = u.protocol === 'https:';
  const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
  const headers: Record<string, string> = { accept: 'application/json' };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = String(payload.length); }
  headers['x-hm-version'] = VERSION;
  if (t.token) headers.authorization = `Bearer ${t.token}`;
  return new Promise((resolve, reject) => {
    const opts: any = { method, hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers, timeout: timeoutMs };
    if (isHttps) {
      if (!t.certPem) return reject(new HmError('HM_TLS', 'no pinned certificate for this hub; run rango join --rejoin'));
      opts.ca = [t.certPem];
      opts.agent = agentFor(t.fingerprint);
      opts.checkServerIdentity = (_host: string, cert: PeerCertificate) =>
        cert.fingerprint256 === t.fingerprint ? undefined : new HmError('HM_CERT_CHANGED', 'hub certificate changed');
    } else if (!['127.0.0.1', 'localhost', '::1'].includes(u.hostname)) {
      return reject(new HmError('HM_PLAINTEXT_REFUSED', 'plain HTTP is only allowed to 127.0.0.1 (dev mode)'));
    }
    const req = (isHttps ? httpsRequest : httpRequest)(opts, (res) => {
      const min = String(res.headers['x-hm-min-client'] ?? '');
      if (min && older(VERSION, min)) { res.destroy(); return reject(new HmError('HM_CLIENT_TOO_OLD', `this hub needs rango ${min} or later (you have ${VERSION})`)); }
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let data: any = null;
        try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
        if ((res.statusCode ?? 500) >= 400) {
          return reject(new HmError(data?.code ?? 'HM_HUB_ERROR', data?.detail ?? `hub answered ${res.statusCode}`, { status: res.statusCode, requestId: data?.request_id }));
        }
        if (data === null) return reject(new HmError('HM_HUB_ERROR', 'hub answered a non-JSON body'));
        resolve(data as T);
      });
    });
    req.on('timeout', () => req.destroy(new HmError('HM_HUB_TIMEOUT', `no answer from hub within ${timeoutMs} ms`, { transport: true })));
    req.on('error', (e: any) => reject(e instanceof HmError ? e : new HmError(e?.code === 'ERR_TLS_CERT_ALTNAME_INVALID' || /certificate/i.test(e?.message ?? '') ? 'HM_CERT_CHANGED' : 'HM_HUB_UNREACHABLE', `${e?.code ?? e?.message ?? 'network error'} reaching ${u.host}`, { transport: !/certificate/i.test(e?.message ?? '') })));
    if (payload) req.write(payload);
    req.end();
  });
}

// The host reaches the hub it runs on this computer at 127.0.0.1: the address in its
// membership is its Wi-Fi address of the day the team was made, gone once it changes
// network (HM_HUB_TIMEOUT, a stale team panel). The certificate pin is the same.
export function hubUrlFor(m: Pick<Membership, 'hubUrl' | 'isHost'>, localPorts: () => number[] = localHubPorts): string {
  if (!m.isHost || !m.hubUrl.startsWith('https://')) return m.hubUrl;
  try {
    const u = new URL(m.hubUrl);
    if (localPorts().includes(Number(u.port || 443))) return `https://127.0.0.1:${u.port || 443}`;
  } catch { /* not a URL: as is */ }
  return m.hubUrl;
}
export const target = (m: Membership): Target => ({ hubUrl: hubUrlFor(m), fingerprint: m.fingerprint, certPem: m.certPem, token: m.token });

// Circuit breaker: only a connection failure or the hard timeout opens it.
export function breakerOpen(m: Membership): boolean {
  const b = readJson<{ openUntil: number }>(breakerFile(m), { openUntil: 0 });
  return b.openUntil > Date.now();
}
export function tripBreaker(m: Membership, e: unknown) {
  if (e instanceof HmError && e.transport && e.code !== 'HM_HUB_SOFT_TIMEOUT') {
    writeJson(breakerFile(m), { openUntil: Date.now() + 5 * 60_000 });
    log(`breaker opened for ${m.hubUrl}: ${e.code} ${e.message}`);
  }
}
export function resetBreaker(m: Membership) { writeJson(breakerFile(m), { openUntil: 0 }); }

export const PERMANENT = new Set(['HM_CERT_CHANGED', 'HM_TOKEN_REVOKED', 'HM_TOKEN_INVALID', 'HM_CLIENT_TOO_OLD']);

export function older(a: string, b: string) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0);
  return false;
}
