// rango setup: what is missing on this computer and how it gets installed. Fake
// probes only: no test runs the real git, claude, codex or gh, nor installs anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { findNeeds, needLabel, rememberDeclined, setup, systemInstallCommand } from '../src/client/setup.ts';
import type { Probes } from '../src/client/setup.ts';
import { stateDir } from '../src/client/local.ts';

function probes(o: { missing?: string[]; claude?: boolean; codex?: boolean; signedIn?: string[]; gh?: boolean } = {}): Probes {
  return {
    has: (t) => !(o.missing ?? []).includes(t),
    agent: (name) => ((name === 'claude' ? o.claude : o.codex) ? `/bin/${name}` : null),
    signedIn: (name) => (o.signedIn ?? []).includes(name),
    gh: () => (o.gh ? '/bin/gh' : null),
  };
}

test('setup: nothing missing when the tools are there and signed in', () => {
  assert.deepEqual(findNeeds(['system', 'agent', 'gh'], probes({ claude: true, gh: true, signedIn: ['claude', 'gh'] })), []);
  // Codex alone, signed in, is enough: no Claude Code forced on them.
  assert.deepEqual(findNeeds(['agent'], probes({ codex: true, signedIn: ['codex'] })), []);
  // Claude Code there but signed out, Codex signed in: fine too.
  assert.deepEqual(findNeeds(['agent'], probes({ claude: true, codex: true, signedIn: ['codex'] })), []);
});

test('setup: a fresh computer needs git, python3, Claude Code and GitHub CLI, installed then signed in', () => {
  const needs = findNeeds(['system', 'agent', 'gh'], probes({ missing: ['git', 'python3'] }));
  assert.deepEqual(needs, [
    { id: 'system', tools: ['git', 'python3'] },
    { id: 'agent', agent: 'claude', install: true },
    { id: 'gh', install: true },
  ]);
  assert.deepEqual(needs.map((n) => needLabel(n, true)), [
    'git et python3, à installer',
    'Claude Code, à installer puis à connecter à ton compte Claude',
    'GitHub CLI, à installer puis à connecter à ton compte GitHub',
  ]);
});

test('setup: an agent or gh already there only needs signing in', () => {
  assert.deepEqual(findNeeds(['agent', 'gh'], probes({ claude: true, gh: true })), [
    { id: 'agent', agent: 'claude', install: false },
    { id: 'gh', install: false },
  ]);
  assert.deepEqual(findNeeds(['agent'], probes({ codex: true })), [{ id: 'agent', agent: 'codex', install: false }]);
  assert.equal(needLabel({ id: 'agent', agent: 'codex', install: false }, false), 'Codex, to sign in to your ChatGPT account');
  // Only what was asked for is checked.
  assert.deepEqual(findNeeds(['system'], probes({ missing: ['python3'] })), [{ id: 'system', tools: ['python3'] }]);
});

test('setup: git and python3 through the package manager found, in one sudo call', () => {
  const has = (...bins: string[]) => (b: string) => bins.includes(b);
  assert.deepEqual(systemInstallCommand(['git', 'python3'], has('apt-get', 'sudo'), false), {
    argv: ['sudo', 'sh', '-c', 'apt-get update -qq && apt-get install -y git python3'],
    shown: 'sudo apt-get install -y git python3',
  });
  assert.deepEqual(systemInstallCommand(['python3'], has('pacman', 'sudo'), false)?.argv, ['sudo', 'sh', '-c', 'pacman -S --needed --noconfirm python']);
  assert.deepEqual(systemInstallCommand(['git'], has('dnf'), true), { argv: ['sh', '-c', 'dnf install -y git'], shown: 'dnf install -y git' });
  assert.equal(systemInstallCommand(['git'], has('apt-get'), false), null, 'no sudo, not root: they do it by hand');
  assert.equal(systemInstallCommand(['git'], has('sudo'), false), null, 'no package manager known');
});

test('setup: a no from rango app is kept, and rango setup still offers', async () => {
  const file = join(stateDir(), 'app', 'setup.json');
  rmSync(file, { force: true });
  const lines: string[] = [];
  let asked = 0;
  const io = (answer: boolean) => ({ fr: true, ask: async () => { asked++; return answer; }, out: (s = '') => lines.push(s), err: (s: string) => lines.push(s) });
  const p = probes({ claude: true, signedIn: ['claude'] }); // gh missing
  try {
    assert.equal(await setup(['agent', 'gh'], io(false), { remember: true, probes: p }), false);
    assert.equal(asked, 1);
    assert.ok(lines.includes('  · GitHub CLI, à installer puis à connecter à ton compte GitHub'));
    assert.ok(lines.some((l) => l.includes('npx rango-app setup')));
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).declined, ['gh']);
    // Next launch of the app: not asked again.
    assert.equal(await setup(['agent', 'gh'], io(false), { remember: true, probes: p }), true);
    assert.equal(asked, 1);
    // rango setup: asked again.
    assert.equal(await setup(['agent', 'gh'], io(false), { probes: p }), false);
    assert.equal(asked, 2);
    // A no remembered from the join (GitHub declined there) adds up with the rest.
    rememberDeclined(['system']);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).declined, ['gh', 'system']);
    // Everything there: nothing asked, and rango setup says so.
    lines.length = 0;
    assert.equal(await setup(['agent'], io(true), { sayReady: true, probes: p }), true);
    assert.deepEqual(lines, ['✓ Tout est prêt.']);
  } finally { rmSync(file, { force: true }); }
  assert.ok(!existsSync(file));
});
