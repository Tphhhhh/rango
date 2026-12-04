// Slash commands for the composer's "/" menu, asked of the user's own Claude Code
// with `initialize` in the session's folder (a local call, no model request):
// their skills, their plugins', the repo's .claude/skills and Claude Code's own
// commands. Each teammate's app asks their own CLI, so everyone gets their own.
// The page adds its own (/btw, and /model, /effort… mapped onto its pickers).
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { log } from '../client/local.ts';
import { agentCommand } from './agents.ts';

export interface SlashCommand { name: string; description: string; hint?: string }

// Terminal-only commands (a prompt bar, a TUI dialog, the process itself): no
// meaning in the page. Most are already left out of headless mode; kept here in
// case a CLI version lists them.
const HIDDEN = new Set([
  'color', 'focus', 'heapdump', 'config', 'mcp', 'import', 'workflow-launch-exec', 'exit', 'quit', 'login', 'logout',
  'theme', 'vim', 'terminal-setup', 'permissions', 'hooks', 'ide', 'statusline', 'resume', 'help', 'status', 'add-dir',
  'remote-control', 'desktop', 'mobile', 'install-github-app', 'privacy-settings', 'release-notes', 'upgrade', 'export',
]);
const RETIRED = /^\((removed|deprecated)\)|^renamed to /i;

export function slashCommandsFrom(raw: unknown): SlashCommand[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SlashCommand[] = [];
  for (const c of raw) {
    const name = typeof c?.name === 'string' ? c.name.replace(/^\//, '').trim() : '';
    if (!name || !/^[\w:.-]+$/.test(name) || name.startsWith('__') || HIDDEN.has(name) || seen.has(name)) continue;
    const description = typeof c.description === 'string' ? c.description.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
    if (RETIRED.test(description)) continue;
    seen.add(name);
    const hint = typeof c.argumentHint === 'string' && c.argumentHint.trim() ? c.argumentHint.trim().slice(0, 80) : undefined;
    out.push(hint ? { name, description, hint } : { name, description });
  }
  return out;
}

function askClaude(cwd: string): Promise<SlashCommand[]> {
  return new Promise((resolve, reject) => {
    // No MCP servers (slow to start, and their prompts are rarely used), no transcript, rango hooks off.
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config', '--no-session-persistence'];
    const run = agentCommand('claude', { ...process.env, HM_DISABLE: '1', HM_RUNNER: '1' });
    const p = spawn(run.cmd, args, { cwd, stdio: ['pipe', 'pipe', 'ignore'], env: run.env });
    const done = (fn: () => void) => { clearTimeout(timer); p.kill(); fn(); };
    const timer = setTimeout(() => done(() => reject(new Error('claude did not answer initialize'))), 20_000);
    p.on('error', (e) => done(() => reject(e)));
    createInterface({ input: p.stdout! }).on('line', (line) => {
      let m: any; try { m = JSON.parse(line); } catch { return; }
      if (m.type !== 'control_response' || m.response?.request_id !== 'hm-commands') return;
      done(() => resolve(slashCommandsFrom(m.response.response?.commands)));
    });
    p.stdin!.write(JSON.stringify({ type: 'control_request', request_id: 'hm-commands', request: { subtype: 'initialize' } }) + '\n');
  });
}

// Per folder (the repo's own skills differ), for a minute: a skill added on disk shows up soon after.
const cache = new Map<string, { at: number; p: Promise<SlashCommand[]> }>();
export function commandsFor(cwd: string): Promise<SlashCommand[]> {
  const hit = cache.get(cwd);
  if (hit && Date.now() - hit.at < 60_000) return hit.p;
  const p = askClaude(cwd).catch((e) => {
    log(`commands: ${e?.message ?? e}`);
    cache.delete(cwd); // ask again next time
    return [] as SlashCommand[];
  });
  cache.set(cwd, { at: Date.now(), p });
  return p;
}
