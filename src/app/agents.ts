// Find the claude and codex commands even when the app server was started with
// a thin PATH (an app launched from the Dock or a shortcut, a shell alias such as
// claude -> ~/.claude/local/claude, an nvm-only install). Found paths are kept;
// a missing agent is looked for again, so installing one later needs no restart.
import { execFile, execFileSync } from 'node:child_process';
import { accessSync, constants, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

export type AgentName = 'claude' | 'codex';

const isExec = (p: string) => { try { accessSync(p, constants.X_OK); return statSync(p).isFile(); } catch { return false; } };

function candidateDirs(): string[] {
  const home = homedir();
  const nvm = join(process.env.NVM_DIR ?? join(home, '.nvm'), 'versions', 'node');
  let nvmBins: string[] = [];
  try { nvmBins = readdirSync(nvm).sort().reverse().map((v) => join(nvm, v, 'bin')); } catch { /* no nvm */ }
  return [
    ...(process.env.PATH ?? '').split(delimiter).filter(Boolean),
    dirname(process.execPath), // npm -g installs land next to the node running us
    join(home, '.claude', 'local'), join(home, '.local', 'bin'),
    '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin',
    join(home, '.npm-global', 'bin'), join(home, '.volta', 'bin'), join(home, '.bun', 'bin'), join(home, '.local', 'share', 'pnpm'),
    ...nvmBins,
  ];
}

// Last resort: ask the user's own shell, with its startup files (aliases resolved to their target).
function fromShell(name: AgentName): string | null {
  const shell = process.env.SHELL || '/bin/sh';
  try {
    const out = execFileSync(shell, ['-ilc', `command -v ${name}`], { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] });
    for (const line of out.split('\n').reverse()) {
      const m = line.trim().match(/(\/[^\s'"]+)['"]?$/); // "/path/claude" or "alias claude='/path/claude'"
      if (m && isExec(m[1])) return m[1];
    }
  } catch { /* no such command, or the shell is slow */ }
  return null;
}

const found = new Map<AgentName, string>();
const lastMiss = new Map<AgentName, number>();
let lastShell = 0;

export function findAgent(name: AgentName): string | null {
  // PATH first, every time (a few stat calls): it is what the user expects to run.
  for (const d of (process.env.PATH ?? '').split(delimiter)) {
    if (d && isExec(join(d, name))) return join(d, name);
  }
  const known = found.get(name);
  if (known && isExec(known)) return known;
  if (Date.now() - (lastMiss.get(name) ?? 0) < 20_000) return null;
  for (const d of candidateDirs()) {
    const p = join(d, name);
    if (isExec(p)) { found.set(name, p); return p; }
  }
  if (Date.now() - lastShell > 5 * 60_000) {
    lastShell = Date.now();
    const p = fromShell(name);
    if (p) { found.set(name, p); return p; }
  }
  lastMiss.set(name, Date.now());
  return null;
}

// Just installed one (rango setup): look again now, not in 20 s.
export function forgetAgentMisses() { lastMiss.clear(); lastShell = 0; }

// Command and environment to run an agent: its own folder and node's on PATH
// (npm-installed agents start with `#!/usr/bin/env node`).
export function agentCommand(name: AgentName, env: NodeJS.ProcessEnv): { cmd: string; env: NodeJS.ProcessEnv } {
  const bin = findAgent(name);
  if (!bin) return { cmd: name, env };
  const path = [dirname(bin), dirname(process.execPath), env.PATH ?? ''].filter(Boolean).join(delimiter);
  return { cmd: bin, env: { ...env, PATH: path } };
}

// "2.1.3 (Claude Code)" for the Session panel; read once per binary.
const versions = new Map<string, Promise<string | null>>();
export function agentVersion(bin: string): Promise<string | null> {
  if (!versions.has(bin)) {
    versions.set(bin, new Promise((resolve) => execFile(bin, ['--version'], { timeout: 8000, env: agentCommand(bin.endsWith('codex') ? 'codex' : 'claude', process.env).env },
      (e, out) => resolve(e ? null : String(out).trim().split('\n')[0].slice(0, 80) || null))));
  }
  return versions.get(bin)!;
}
