// Install counter. The first time rango runs on a computer, one request tells the
// site "one more install" with the version, nothing else: no id, no name, no path.
// The site adds 1 to a count per day and version and keeps nothing about the caller
// (functions/api/install.js). The request leaves from a detached process, so no
// command waits for it; if it fails, the next run tries again.
// Never from the sources or a git checkout (rango's own developers), a test, CI,
// or with DO_NOT_TRACK=1.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../shared/version.ts';
import { stateDir } from './local.ts';

const COUNT_URL = 'https://getrango.pages.dev/api/install';

// Written before the request (two rango started together count once), removed if it fails.
export const countedFile = () => join(stateDir(), 'counted');

export function shouldCount(env: NodeJS.ProcessEnv, entry: string, marker: string): boolean {
  if (env.DO_NOT_TRACK && env.DO_NOT_TRACK !== '0') return false;
  if (existsSync(marker)) return false;
  if (env.HM_COUNT_URL) return true; // the tests of this file, against a local server
  if (env.CI || env.HM_TEST_HOME) return false;
  if (!entry.endsWith('/dist/hm.js')) return false; // run from the sources
  return !existsSync(join(dirname(entry), '..', '.git')); // a built checkout
}

// Runs in its own Node process: argv = url, version, marker.
const SEND = `const [u, v, m] = process.argv.slice(1);
fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ v }), signal: AbortSignal.timeout(15000) })
  .then((r) => { if (!r.ok) throw new Error(String(r.status)); })
  .catch(() => require('node:fs').rmSync(m, { force: true }));`;

export function countInstall(env: NodeJS.ProcessEnv = process.env): void {
  try {
    const marker = countedFile();
    if (!shouldCount(env, fileURLToPath(import.meta.url), marker)) return;
    mkdirSync(dirname(marker), { recursive: true });
    writeFileSync(marker, new Date().toISOString().slice(0, 10) + '\n', { flag: 'wx' });
    spawn(process.execPath, ['-e', SEND, env.HM_COUNT_URL ?? COUNT_URL, VERSION, marker], { detached: true, stdio: 'ignore' }).unref();
  } catch { /* counted already, or no way to write the marker: never disturb the command */ }
}
