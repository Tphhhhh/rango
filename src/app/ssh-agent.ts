// Started from the Windows shortcut (wsl.exe -e rango app) or a desktop entry, the
// server has no shell behind it, so no SSH_AUTH_SOCK: git over SSH then cannot use
// a key with a passphrase, even one a terminal already loaded into an agent, and
// fetch, pull, push and Update fail with "Could not read from remote repository".
// Find that agent: the sockets ssh-agent makes (/tmp/ssh-*/agent.*) and the usual
// desktop ones, newest first, the first one holding a key. Yours only, never asked.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { L } from './lang.ts';

const uid = process.getuid?.() ?? -1;
const mine = (p: string, kind: 'dir' | 'socket') => {
  try { const s = statSync(p); return s.uid === uid && (kind === 'dir' ? s.isDirectory() : s.isSocket()) ? s.mtimeMs : null; } catch { return null; }
};

// ssh-add -l exits 0 when the agent holds a key, 1 when it holds none, 2 when nobody answers.
const holdsKey = (sock: string) => {
  try { execFileSync('ssh-add', ['-l'], { env: { ...process.env, SSH_AUTH_SOCK: sock }, stdio: 'ignore', timeout: 2000 }); return true; } catch { return false; }
};

export function findSshAgent(opts: { tmp?: string[]; runtime?: string } = {}): string | null {
  const found: { path: string; at: number }[] = [];
  for (const tmp of new Set(opts.tmp ?? [tmpdir(), '/tmp'])) {
    let names: string[] = [];
    try { names = readdirSync(tmp).filter((n) => n.startsWith('ssh-')); } catch { continue; }
    for (const n of names) {
      const dir = join(tmp, n);
      if (mine(dir, 'dir') === null) continue;
      let socks: string[] = [];
      try { socks = readdirSync(dir).filter((s) => s.startsWith('agent.')); } catch { continue; }
      for (const s of socks) { const at = mine(join(dir, s), 'socket'); if (at !== null) found.push({ path: join(dir, s), at }); }
    }
  }
  const run = opts.runtime ?? process.env.XDG_RUNTIME_DIR;
  if (run) for (const s of ['ssh-agent.socket', 'openssh_agent', 'keyring/ssh', 'gcr/ssh']) {
    const at = mine(join(run, s), 'socket');
    if (at !== null) found.push({ path: join(run, s), at });
  }
  found.sort((a, b) => b.at - a.at);
  return found.slice(0, 8).find((f) => holdsKey(f.path))?.path ?? null;
}

// Before git or an agent starts: an SSH_AUTH_SOCK that works stays as it is; none
// (or a dead one we set) means look again, at most every 30 s.
let lastLook = 0, ours: string | null = null;
export function useSshAgent(): void {
  const cur = process.env.SSH_AUTH_SOCK;
  if (cur && (cur !== ours || existsSync(cur))) return;
  if (Date.now() - lastLook < 30_000) return;
  lastLook = Date.now();
  const sock = findSshAgent();
  if (sock) { process.env.SSH_AUTH_SOCK = ours = sock; return; }
  if (cur === ours) delete process.env.SSH_AUTH_SOCK;
}

// What to tell the user when GitHub turned the SSH key away and no agent holds it.
export const sshHint = () => L('Aucun agent SSH ne tient ta clé : charge-la (ouvrir un terminal suffit si ton shell le fait, sinon ssh-add), puis réessaie.',
  'No SSH agent holds your key: load it (opening a terminal is enough if your shell does it, otherwise ssh-add), then try again.');
export const sshRefused = (out: string) => /Could not read from remote repository|Permission denied \(publickey/.test(out) && !process.env.SSH_AUTH_SOCK;
