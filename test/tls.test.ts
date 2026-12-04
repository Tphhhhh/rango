import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as createHttpsServer } from 'node:https';
import { X509Certificate } from 'node:crypto';
import selfsigned from 'selfsigned';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startHub } from '../src/hub/main.ts';
import { decodeInvite } from '../src/shared/invite.ts';
import { fetchPinnedCert, call } from '../src/client/transport.ts';

test('HTTPS hub: pin checked before any credential is sent, and on every new socket', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hm-tls-'));
  const h = await startHub({ port: 0, bind: '127.0.0.1', advertise: '127.0.0.1', dataDir: dir, quiet: true });
  try {
    const inv = decodeInvite(h.hostInvite!);
    assert.match(inv.u, /^https:/);
    await assert.rejects(fetchPinnedCert(inv.u, 'AA:BB'), (e: any) => e.code === 'HM_CERT_CHANGED');
    const pem = await fetchPinnedCert(inv.u, inv.f);
    const r = await call({ hubUrl: inv.u, fingerprint: inv.f, certPem: pem }, 'POST', '/v1/join', { invite: inv.t, nonce: 'n'.repeat(20) });
    assert.equal(r.name, 'host');
    await assert.rejects(call({ hubUrl: inv.u, fingerprint: 'AA:BB', certPem: pem }, 'GET', '/v1/health'), (e: any) => e.code === 'HM_CERT_CHANGED');
    assert.equal((await call({ hubUrl: inv.u, fingerprint: inv.f, certPem: pem }, 'GET', '/v1/health')).ok, true);
    await assert.rejects(call({ hubUrl: 'http://10.1.2.3:7480', fingerprint: '' }, 'GET', '/v1/health'), (e: any) => e.code === 'HM_PLAINTEXT_REFUSED');
  } finally { await h.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('the certificate persists across hub restarts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hm-tls-'));
  const a = await startHub({ port: 0, bind: '127.0.0.1', advertise: '127.0.0.1', dataDir: dir, quiet: true });
  const fp = a.fingerprint; await a.close();
  const b = await startHub({ port: 0, bind: '127.0.0.1', advertise: '127.0.0.1', dataDir: dir, quiet: true });
  assert.equal(b.fingerprint, fp); await b.close();
  rmSync(dir, { recursive: true, force: true });
});

test('the hub host name goes in SNI (Tailscale Funnel routes by it), never an IP', async () => {
  const pems = selfsigned.generate([{ name: 'commonName', value: 'rango hub' }], { days: 1, keySize: 2048 } as any);
  const fp = new X509Certificate(pems.cert).fingerprint256;
  const seen: (string | false | null)[] = [];
  const srv = createHttpsServer({ cert: pems.cert, key: pems.private }, (_req, res) => { res.setHeader('content-type', 'application/json'); res.end('{"ok":true}'); });
  srv.on('secureConnection', (s) => seen.push(s.servername));
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as any).port;
  try {
    const pem = await fetchPinnedCert(`https://localhost:${port}`, fp);
    assert.equal((await call({ hubUrl: `https://localhost:${port}`, fingerprint: fp, certPem: pem }, 'GET', '/v1/health')).ok, true);
    await fetchPinnedCert(`https://127.0.0.1:${port}`, fp);
    for (let i = 0; i < 50 && seen.length < 3; i++) await new Promise((r) => setTimeout(r, 20)); // the server side may log it a moment later
    assert.deepEqual(seen, ['localhost', 'localhost', false]);
  } finally { srv.closeAllConnections(); srv.close(); }
});
