// The plan's usage limits (5 hours, weekly), as Claude Desktop shows them next to
// the send button: asked of the user's own Claude Code with get_usage on the
// control channel (a local call, no model request). Cached a minute.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { log } from '../client/local.ts';
import { agentCommand } from './agents.ts';

export interface PlanUsage { plan: string | null; limits: { id: string; pct: number; resetsAt: string | null }[] }

// The limits the page knows how to name, in this order; the others are left out.
const KNOWN = ['five_hour', 'seven_day', 'seven_day_opus', 'seven_day_sonnet', 'seven_day_oauth_apps'];

export function usageFrom(r: any): PlanUsage | null {
  if (!r || r.rate_limits_available === false || !r.rate_limits || typeof r.rate_limits !== 'object') return null;
  const limits = KNOWN.flatMap((id) => {
    const v = r.rate_limits[id];
    if (!v || !Number.isFinite(v.utilization)) return [];
    return [{ id, pct: Math.max(0, Math.min(100, Math.round(v.utilization))), resetsAt: typeof v.resets_at === 'string' ? v.resets_at : null }];
  });
  return limits.length ? { plan: typeof r.subscription_type === 'string' ? r.subscription_type : null, limits } : null;
}

function askClaude(): Promise<PlanUsage | null> {
  return new Promise((resolve, reject) => {
    // Neutral folder, no MCP servers, no transcript, no slash commands, rango hooks off.
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands'];
    const run = agentCommand('claude', { ...process.env, HM_DISABLE: '1', HM_RUNNER: '1' });
    const p = spawn(run.cmd, args, { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'ignore'], env: run.env });
    const done = (fn: () => void) => { clearTimeout(timer); p.kill(); fn(); };
    const timer = setTimeout(() => done(() => reject(new Error('claude did not answer get_usage'))), 15_000);
    p.on('error', (e) => done(() => reject(e)));
    createInterface({ input: p.stdout! }).on('line', (line) => {
      let m: any; try { m = JSON.parse(line); } catch { return; }
      if (m.type !== 'control_response' || m.response?.request_id !== 'hm-usage') return;
      done(() => (m.response.subtype === 'error' ? reject(new Error(String(m.response.error))) : resolve(usageFrom(m.response.response))));
    });
    p.stdin!.write(JSON.stringify({ type: 'control_request', request_id: 'hm-usage', request: { subtype: 'get_usage' } }) + '\n');
  });
}

let cache: { at: number; p: Promise<PlanUsage | null> } | null = null;
export function planUsage(fresh = false): Promise<PlanUsage | null> {
  if (cache && Date.now() - cache.at < (fresh ? 15_000 : 60_000)) return cache.p;
  const p = askClaude().catch((e) => { log(`usage: ${e?.message ?? e}`); return null; });
  cache = { at: Date.now(), p };
  return p;
}
