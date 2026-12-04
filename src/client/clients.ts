// Registers hooks and the MCP bridge with the agent clients. Hooks go to the
// clone's .claude/settings.local.json (never a tracked file; kept out of git
// via .git/info/exclude); MCP goes through the clients' own commands.
import { execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { git } from './git.ts';
import { agentCommand, findAgent } from '../app/agents.ts';
import { loadCredentials } from './local.ts';

export const MARK = 'rango';
export const OLD_MARK = 'harness-multi'; // rango's name before: its registrations are replaced

export interface ClientResult { client: string; ok: boolean; detail: string }

const HOOKS: [string, string][] = [
  ['SessionStart', 'session-start'],
  ['UserPromptSubmit', 'user-prompt-submit'],
  ['Stop', 'stop'],
  ['SessionEnd', 'session-end'],
];

export function hookEntries(launcher: string) {
  const out: Record<string, any[]> = {};
  for (const [ev, name] of HOOKS) out[ev] = [{ hooks: [{ type: 'command', command: `${shq(launcher)} hook ${name}`, timeout: 5 }] }];
  return out;
}

const shq = (s: string) => (/^[\w./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
const isOurs = (h: any) => typeof h?.command === 'string' && / hook (session-start|user-prompt-submit|stop|session-end)$/.test(h.command) && /\bhm\b|rango|harness-multi/.test(h.command);

export function installClaudeHooks(toplevel: string, launcher: string): ClientResult {
  const rel = '.claude/settings.local.json';
  const file = join(toplevel, rel);
  if (git(toplevel, ['ls-files', '--error-unmatch', rel], { allowFail: true }) !== null) {
    return { client: 'claude', ok: false, detail: `${rel} is tracked by git; refusing to write it (use rango join --print-config)` };
  }
  let settings: any = {};
  if (existsSync(file)) {
    try { settings = JSON.parse(readFileSync(file, 'utf8')); } catch {
      return { client: 'claude', ok: false, detail: `HM_CLIENT_CONFIG_INVALID: ${file} is not valid JSON; nothing written` };
    }
    copyFileSync(file, file + '.bak');
  }
  settings.hooks ??= {};
  for (const [ev, entries] of Object.entries(hookEntries(launcher))) {
    const groups: any[] = Array.isArray(settings.hooks[ev]) ? settings.hooks[ev] : [];
    const kept = groups.map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h: any) => !isOurs(h)) })).filter((g) => g.hooks.length);
    settings.hooks[ev] = [...kept, ...entries];
  }
  mkdirSync(join(toplevel, '.claude'), { recursive: true });
  writeFileSync(file, JSON.stringify(settings, null, 2) + '\n');
  excludeLocally(toplevel, rel);
  return { client: 'claude', ok: true, detail: `hooks written to ${file}` };
}

// User scope (~/.claude/settings.json): also fires in Claude Code Desktop
// worktrees (.claude/worktrees/*), which never see the clone's settings.local.json.
// Outside an enrolled clone the launcher exits before starting Node.
export const claudeUserSettings = () => join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'settings.json');

export function installClaudeHooksUser(launcher: string): ClientResult {
  const file = claudeUserSettings();
  let settings: any = {};
  if (existsSync(file)) {
    try { settings = JSON.parse(readFileSync(file, 'utf8')); } catch {
      return { client: 'claude', ok: false, detail: `HM_CLIENT_CONFIG_INVALID: ${file} is not valid JSON; nothing written` };
    }
    copyFileSync(file, file + '.bak');
  }
  settings.hooks ??= {};
  for (const [ev, entries] of Object.entries(hookEntries(launcher))) {
    const groups: any[] = Array.isArray(settings.hooks[ev]) ? settings.hooks[ev] : [];
    const kept = groups.map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h: any) => !isOurs(h)) })).filter((g) => g.hooks.length);
    settings.hooks[ev] = [...kept, ...entries];
  }
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(settings, null, 2) + '\n');
  return { client: 'claude', ok: true, detail: `hooks written to ${file} (they do nothing outside enrolled clones)` };
}

// The launcher our user-level Claude hooks run, if they are installed.
export function claudeHookLauncher(): string | null {
  let settings: any;
  try { settings = JSON.parse(readFileSync(claudeUserSettings(), 'utf8')); } catch { return null; }
  for (const groups of Object.values<any>(settings?.hooks ?? {})) {
    for (const g of Array.isArray(groups) ? groups : []) {
      const h = (g.hooks ?? []).find(isOurs);
      if (h) { const cmd = String(h.command).replace(/ hook \S+$/, ''); return cmd.startsWith("'") ? cmd.slice(1, -1).replace(/'\\''/g, "'") : cmd; }
    }
  }
  return null;
}

// The app runs from one place (a clone it updates, a stable copy) but Claude got
// its hooks at join time, maybe from an older install: point them, and the MCP
// entries, at the launcher running now. Not for a launcher in npx's cache.
export function healClientLaunchers(): string | null {
  const launcher = process.env.HM_LAUNCHER;
  if (!launcher || !existsSync(launcher) || /[\\/]_npx[\\/]/.test(launcher)) return null;
  if (!loadCredentials().memberships.length) return null;
  const current = claudeHookLauncher();
  if (!current || current === launcher) return null;
  installClaudeHooksUser(launcher);
  if (findAgent('claude')) installClaudeMcp(homedir(), launcher, 'user');
  if (findAgent('codex')) installCodexMcp(launcher);
  return launcher;
}

export function removeClaudeHooksUser(): boolean {
  const file = claudeUserSettings();
  if (!existsSync(file)) return false;
  let settings: any;
  try { settings = JSON.parse(readFileSync(file, 'utf8')); } catch { return false; }
  copyFileSync(file, file + '.bak');
  for (const ev of Object.keys(settings.hooks ?? {})) {
    settings.hooks[ev] = (settings.hooks[ev] as any[]).map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h: any) => !isOurs(h)) })).filter((g) => g.hooks.length);
    if (!settings.hooks[ev].length) delete settings.hooks[ev];
  }
  writeFileSync(file, JSON.stringify(settings, null, 2) + '\n');
  return true;
}

export function claudeHooksStatus(toplevel: string): string[] {
  const found = new Set<string>();
  for (const f of [claudeUserSettings(), join(toplevel, '.claude', 'settings.local.json')]) {
    try {
      const s = JSON.parse(readFileSync(f, 'utf8'));
      for (const [ev, groups] of Object.entries<any[]>(s.hooks ?? {})) if (groups.some((g) => (g.hooks ?? []).some(isOurs))) found.add(ev);
    } catch { /* missing or invalid */ }
  }
  return [...found];
}

export function removeClaudeHooks(toplevel: string): boolean {
  const file = join(toplevel, '.claude/settings.local.json');
  if (!existsSync(file)) return false;
  let settings: any;
  try { settings = JSON.parse(readFileSync(file, 'utf8')); } catch { return false; }
  for (const ev of Object.keys(settings.hooks ?? {})) {
    settings.hooks[ev] = (settings.hooks[ev] as any[]).map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h: any) => !isOurs(h)) })).filter((g) => g.hooks.length);
    if (!settings.hooks[ev].length) delete settings.hooks[ev];
  }
  writeFileSync(file, JSON.stringify(settings, null, 2) + '\n');
  return true;
}

function excludeLocally(toplevel: string, rel: string) {
  const common = git(toplevel, ['rev-parse', '--git-common-dir'], { allowFail: true })?.trim();
  if (!common) return;
  const ex = join(common.startsWith('/') ? common : join(toplevel, common), 'info', 'exclude');
  const cur = existsSync(ex) ? readFileSync(ex, 'utf8') : '';
  if (!cur.split('\n').includes(rel)) {
    mkdirSync(join(ex, '..'), { recursive: true });
    appendFileSync(ex, `${cur && !cur.endsWith('\n') ? '\n' : ''}# ${MARK}\n${rel}\n`);
  }
}


export function installClaudeMcp(toplevel: string, launcher: string, scope: 'user' | 'local' = 'user'): ClientResult {
  if (!findAgent('claude')) return { client: 'claude mcp', ok: false, detail: `claude CLI not found; add the server by hand: claude mcp add -s ${scope} rango -- ${launcher} mcp` };
  const claude = agentCommand('claude', process.env);
  for (const name of [MARK, OLD_MARK]) {
    try { execFileSync(claude.cmd, ['mcp', 'remove', '-s', scope, name], { cwd: toplevel, stdio: 'ignore', timeout: 15000, env: claude.env }); } catch { /* not there yet */ }
  }
  try {
    execFileSync(claude.cmd, ['mcp', 'add', '-s', scope, MARK, '--', launcher, 'mcp'], { cwd: toplevel, stdio: 'pipe', timeout: 15000, env: claude.env });
    return { client: 'claude mcp', ok: true, detail: scope === 'user' ? 'bridge registered for all your projects (claude mcp add -s user); it answers only inside enrolled clones' : 'bridge registered for this clone (claude mcp add -s local)' };
  } catch (e: any) {
    return { client: 'claude mcp', ok: false, detail: `claude mcp add failed: ${(e?.stderr ?? e?.message ?? '').toString().trim().split('\n')[0]}` };
  }
}

export function installCodexMcp(launcher: string): ClientResult {
  if (!findAgent('codex')) return { client: 'codex', ok: false, detail: 'codex CLI not found (skipped)' };
  const codex = agentCommand('codex', process.env);
  for (const name of [MARK, OLD_MARK]) {
    try { execFileSync(codex.cmd, ['mcp', 'remove', name], { stdio: 'ignore', timeout: 15000, env: codex.env }); } catch { /* not there yet */ }
  }
  try {
    execFileSync(codex.cmd, ['mcp', 'add', MARK, '--', launcher, 'mcp'], { stdio: 'pipe', timeout: 15000, env: codex.env });
    return { client: 'codex', ok: true, detail: 'bridge registered (codex mcp add); it answers only inside the team clone' };
  } catch (e: any) {
    return { client: 'codex', ok: false, detail: `codex mcp add failed: ${(e?.stderr ?? e?.message ?? '').toString().trim().split('\n')[0]}` };
  }
}
