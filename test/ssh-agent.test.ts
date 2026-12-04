import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { findSshAgent, sshRefused, sshHint } from '../src/app/ssh-agent.ts';
import { setAppLang } from '../src/app/lang.ts';

const has = (bin: string) => { try { execFileSync('sh', ['-c', `command -v ${bin}`], { stdio: 'ignore' }); return true; } catch { return false; } };

test('app started without a shell: finds the ssh-agent that holds a key, skips empty agents and dead sockets', { skip: !has('ssh-agent') || !has('ssh-keygen') }, () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-sa-'));
  const pids: string[] = [];
  // An agent at a socket of our choosing, like ssh-agent makes under /tmp/ssh-XXXX/.
  const agent = (dir: string) => {
    mkdirSync(join(root, dir), { mode: 0o700 });
    const sock = join(root, dir, 'agent.1');
    const out = execFileSync('ssh-agent', ['-s', '-a', sock], { encoding: 'utf8' });
    pids.push(out.match(/SSH_AGENT_PID=(\d+)/)![1]);
    return sock;
  };
  try {
    const keyed = agent('ssh-keyed');
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', join(root, 'key')]);
    execFileSync('ssh-add', ['-q', join(root, 'key')], { env: { ...process.env, SSH_AUTH_SOCK: keyed }, stdio: 'ignore' });
    agent('ssh-empty'); // newer, but holds no key
    mkdirSync(join(root, 'ssh-stale'), { mode: 0o700 });
    writeFileSync(join(root, 'ssh-stale', 'agent.9'), ''); // not a socket
    const look = () => findSshAgent({ tmp: [root], runtime: join(root, 'none') });
    assert.equal(look(), keyed);
    execFileSync('kill', [pids.shift()!]);
    for (let i = 0; i < 50 && look(); i++) execFileSync('sleep', ['0.05']);
    assert.equal(look(), null, 'no agent with a key: nothing, never a prompt');
  } finally {
    for (const p of pids) try { execFileSync('kill', [p]); } catch { /* gone */ }
    rmSync(root, { recursive: true, force: true });
  }
});

test('GitHub turning the SSH key away is told apart, only when no agent was found', () => {
  const prev = process.env.SSH_AUTH_SOCK;
  try {
    delete process.env.SSH_AUTH_SOCK;
    assert.ok(sshRefused('git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.'));
    assert.ok(!sshRefused('fatal: not a git repository'));
    process.env.SSH_AUTH_SOCK = '/tmp/x';
    assert.ok(!sshRefused('fatal: Could not read from remote repository.'), 'with an agent, the key itself is the problem');
  } finally { if (prev === undefined) delete process.env.SSH_AUTH_SOCK; else process.env.SSH_AUTH_SOCK = prev; }
});

test('server messages follow the app language: French by default, English once the page says en', async () => {
  const { createLocalRepo } = await import('../src/app/projects.ts');
  assert.match(sshHint(), /^Aucun agent SSH ne tient ta clé/);
  try {
    setAppLang('en');
    assert.equal(sshHint(), 'No SSH agent holds your key: load it (opening a terminal is enough if your shell does it, otherwise ssh-add), then try again.');
    // Refused before git or gh runs: nothing is created.
    await assert.rejects(createLocalRepo('../escape'), { code: 'HM_BAD_NAME', message: 'Invalid repo name: letters, digits, dot, dash and underscore.' });
  } finally { setAppLang('fr'); }
  assert.match(sshHint(), /^Aucun agent SSH/);
});
