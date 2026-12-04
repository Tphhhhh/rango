import { serve } from '@hono/node-server';
import { createServer as createHttpsServer } from 'node:https';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { lanAddresses, bestLanAddress } from '../shared/net.ts';
export { lanAddresses } from '../shared/net.ts';
import { join } from 'node:path';
import selfsigned from 'selfsigned';
import { HubDb } from './db.ts';
import { createApp } from './server.ts';
import { encodeInvite } from '../shared/invite.ts';
import { dataDir } from '../client/local.ts';

export interface HubOptions {
  dataDir?: string;
  port?: number;
  dev?: boolean; // plain HTTP on 127.0.0.1 only
  bind?: string;
  advertise?: string;
  teamName?: string;
  quiet?: boolean;
}

export function defaultHubDir() {
  return process.env.HM_HUB_DIR ?? join(dataDir(), 'hub');
}

function ensureCert(dir: string) {
  const certFile = join(dir, 'cert.pem');
  const keyFile = join(dir, 'key.pem');
  if (!existsSync(certFile) || !existsSync(keyFile)) {
    const notBefore = new Date(Date.now() - 24 * 3600_000); // clients with clocks behind still accept it
    const pems = selfsigned.generate([{ name: 'commonName', value: 'rango hub' }], {
      days: 3650, keySize: 2048, algorithm: 'sha256', notBeforeDate: notBefore,
    } as any);
    writeFileSync(certFile, pems.cert);
    writeFileSync(keyFile, pems.private, { mode: 0o600 });
    chmodSync(keyFile, 0o600);
  }
  const cert = readFileSync(certFile, 'utf8');
  const key = readFileSync(keyFile, 'utf8');
  const fingerprint = new X509Certificate(cert).fingerprint256;
  return { cert, key, fingerprint };
}

export function wslNat(): boolean {
  try {
    const rel = readFileSync('/proc/sys/kernel/osrelease', 'utf8').toLowerCase();
    if (!rel.includes('microsoft')) return false;
    return lanAddresses().every((a) => a.address.startsWith('172.'));
  } catch { return false; }
}

export async function startHub(opts: HubOptions = {}) {
  const dir = opts.dataDir ?? defaultHubDir();
  mkdirSync(dir, { recursive: true });
  const db = new HubDb(join(dir, 'hub.sqlite'));
  let firstRun = false;
  let team = db.team();
  if (!team) { team = db.createTeam(opts.teamName ?? 'team'); firstRun = true; }
  const app = createApp(db);
  const port = opts.port ?? (opts.dev ? 7480 : 7443);
  const log = (s: string) => { if (!opts.quiet) console.log(s); };
  let url: string;
  let fingerprint = '';
  let server: any;
  if (opts.dev) {
    server = serve({ fetch: app.fetch, port, hostname: '127.0.0.1' });
    url = `http://127.0.0.1:PORT`;
  } else {
    const tls = ensureCert(dir);
    fingerprint = tls.fingerprint;
    server = serve({ fetch: app.fetch, port, hostname: opts.bind ?? '0.0.0.0', createServer: createHttpsServer as any, serverOptions: { cert: tls.cert, key: tls.key } } as any);
    const adv = opts.advertise ?? bestLanAddress() ?? '127.0.0.1';
    url = `https://${adv}:PORT`;
  }
  await new Promise<void>((resolve, reject) => {
    if (server.listening) return resolve();
    server.once('listening', () => resolve());
    server.once('error', (e: any) => reject(e?.code === 'EADDRINUSE' ? Object.assign(new Error(`HM_PORT_IN_USE: port ${port} is already taken (rango hub --port <n>)`), { code: 'HM_PORT_IN_USE' }) : e));
  });
  url = url.replace('PORT', String(server.address()?.port ?? port));
  const purge = setInterval(() => db.purgeOld(), 3600_000);
  purge.unref();

  let hostInvite: string | null = null;
  const hasHost = db.members(team.id).some((m) => m.is_host);
  if (!hasHost) {
    const token = db.createInvite(team.id, 'host', true, 7 * 86400, null);
    hostInvite = encodeInvite({ u: url, f: fingerprint, t: token, n: 'host' });
  }
  log(`rango hub ${firstRun ? '(new team)' : ''} · team "${team.name}" · epoch ${db.epoch}`);
  log(`listening on ${url}${opts.dev ? ' (dev mode, plain HTTP on this machine only)' : ''}`);
  if (!opts.dev) {
    log(`certificate fingerprint: ${fingerprint}`);
    for (const a of lanAddresses()) log(`  address ${a.address} (${a.iface})`);
    if (wslNat()) {
      log('HM_WSL_NAT: this hub runs in WSL2 with NAT networking; other laptops cannot reach it.');
      log('  fix: add "[wsl2]\\nnetworkingMode=mirrored" to %UserProfile%\\.wslconfig, run "wsl --shutdown", restart the hub.');
    }
  }
  if (hostInvite) {
    log('');
    log('Host: in your team repo clone, run (once):');
    log(`  npx rango-app join ${hostInvite}`);
    log('then: rango init, commit and push .harness/contracts, rango brief set <file>, rango invite <name>');
  }
  return {
    url, fingerprint, db, hostInvite,
    close: () => new Promise<void>((resolve) => { clearInterval(purge); server.close(() => { db.db.close(); resolve(); }); }),
  };
}
