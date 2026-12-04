import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, lstatSync, readlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { ourDir } from '../src/client/local.ts';

test('formerly harness-multi: its folder takes the name rango, the old path still leads there', () => {
  const base = mkdtempSync(join(tmpdir(), 'hm-ren-'));
  try {
    mkdirSync(join(base, 'harness-multi', 'app'), { recursive: true });
    writeFileSync(join(base, 'harness-multi', 'app', 'hubs.json'), '[]');
    assert.equal(ourDir(base), join(base, 'rango'));
    assert.equal(readFileSync(join(base, 'rango', 'app', 'hubs.json'), 'utf8'), '[]');
    assert.ok(lstatSync(join(base, 'harness-multi')).isSymbolicLink());
    assert.equal(readlinkSync(join(base, 'harness-multi')), 'rango', 'relative: survives a moved home');
    writeFileSync(join(base, 'harness-multi', 'app', 'new.json'), '{}'); // an old hub still writing
    assert.ok(existsSync(join(base, 'rango', 'app', 'new.json')));
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('formerly harness-multi: nothing moves when rango is already there or there was never an old folder', () => {
  const base = mkdtempSync(join(tmpdir(), 'hm-ren-'));
  try {
    mkdirSync(join(base, 'rango'));
    mkdirSync(join(base, 'harness-multi'));
    assert.equal(ourDir(base), join(base, 'rango'));
    assert.ok(lstatSync(join(base, 'harness-multi')).isDirectory(), 'both there: left as they are');
    const fresh = mkdtempSync(join(tmpdir(), 'hm-ren-'));
    assert.equal(ourDir(fresh), join(fresh, 'rango'));
    assert.ok(!existsSync(join(fresh, 'harness-multi')));
    rmSync(fresh, { recursive: true, force: true });
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('formerly harness-multi: the launcher reads the old state folder until the app moved it', () => {
  const base = mkdtempSync(join(tmpdir(), 'hm-ren-'));
  try {
    mkdirSync(join(base, 'harness-multi'));
    writeFileSync(join(base, 'harness-multi', 'node'), '/opt/node/bin/node\n');
    // The hook fast path: outside an agent of the app it exits at once, before Node.
    const run = () => execFileSync('sh', [join(import.meta.dirname, '..', 'bin', 'hm'), 'hook', 'stop'], { env: { PATH: process.env.PATH, HOME: base, XDG_STATE_HOME: base }, encoding: 'utf8' });
    assert.equal(run(), '');
    const script = readFileSync(join(import.meta.dirname, '..', 'bin', 'hm'), 'utf8');
    const pick = script.split('\n').filter((l) => l.startsWith('st=') || l.startsWith('[ -d "$st" ]')).join('\n');
    const st = () => execFileSync('sh', ['-c', `${pick}\necho "$st"`], { env: { PATH: process.env.PATH, HOME: base, XDG_STATE_HOME: base }, encoding: 'utf8' }).trim();
    assert.equal(st(), join(base, 'harness-multi'));
    ourDir(base);
    assert.equal(st(), join(base, 'rango'));
  } finally { rmSync(base, { recursive: true, force: true }); }
});
