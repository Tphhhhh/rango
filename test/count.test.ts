import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { countInstall, countedFile, shouldCount } from '../src/client/count.ts';
import { VERSION } from '../src/shared/version.ts';

// This file's own state folder: the marker never touches the one other test files share.
process.env.HM_STATE_DIR = mkdtempSync(join(tmpdir(), 'hm-count-'));

test('only an installed copy counts: not the sources, a checkout, a test, CI or DO_NOT_TRACK', () => {
  const pkg = mkdtempSync(join(tmpdir(), 'hm-pkg-'));
  const entry = join(pkg, 'dist', 'hm.js');
  const marker = join(pkg, 'counted');
  assert.equal(shouldCount({}, entry, marker), true);
  assert.equal(shouldCount({}, join(pkg, 'src', 'hm.ts'), marker), false);
  assert.equal(shouldCount({ CI: 'true' }, entry, marker), false);
  assert.equal(shouldCount({ HM_TEST_HOME: '/tmp/x' }, entry, marker), false);
  assert.equal(shouldCount({ DO_NOT_TRACK: '1' }, entry, marker), false);
  assert.equal(shouldCount({ DO_NOT_TRACK: '1', HM_COUNT_URL: 'http://127.0.0.1:1' }, entry, marker), false);
  assert.equal(shouldCount({ DO_NOT_TRACK: '0' }, entry, marker), true);
  writeFileSync(marker, '');
  assert.equal(shouldCount({}, entry, marker), false, 'counted already');
  rmSync(marker);
  mkdirSync(join(pkg, '.git'));
  assert.equal(shouldCount({}, entry, marker), false, 'a built git checkout');
});

async function counter(status: number) {
  const bodies: unknown[] = [];
  let got: () => void = () => {};
  const arrived = new Promise<void>((r) => { got = r; });
  const srv = createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => { bodies.push({ method: req.method, url: req.url, body: JSON.parse(b) }); res.writeHead(status).end(); got(); });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/install`, bodies, arrived, close: () => srv.close() };
}

const waitFor = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 50)); };

test('the first run sends the version once, a failed send is retried on the next run', async () => {
  const fail = await counter(500);
  countInstall({ HM_COUNT_URL: fail.url });
  await fail.arrived;
  await waitFor(() => !existsSync(countedFile()));
  fail.close();
  assert.equal(existsSync(countedFile()), false, 'marker removed after a failed send');

  const ok = await counter(204);
  countInstall({ HM_COUNT_URL: ok.url });
  countInstall({ HM_COUNT_URL: ok.url }); // started at the same time: counts once
  await ok.arrived;
  await new Promise((r) => setTimeout(r, 300));
  countInstall({ HM_COUNT_URL: ok.url }); // a later run
  await new Promise((r) => setTimeout(r, 300));
  ok.close();
  assert.deepEqual(ok.bodies, [{ method: 'POST', url: '/api/install', body: { v: VERSION } }]);
  assert.equal(existsSync(countedFile()), true);
});
