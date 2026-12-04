// /btw, like Claude Desktop: a side question about a session, answered from a
// throwaway fork of its conversation (claude --resume … --fork-session, nothing
// saved, no tools). The session itself gets nothing added and can keep working
// meanwhile. Claude Code has no headless /btw, so the app runs it.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { agentCommand } from './agents.ts';
import type { SessionMeta } from './runner.ts';
import { L } from './lang.ts';

export interface AsideTurn { q: string; a: string }

const ASIDE = [
  'The user is asking a side question (/btw) about this conversation, outside the main task, which keeps running elsewhere.',
  'Answer it directly and briefly from what you already know of the conversation and of the code you have seen.',
  'You have no tools here: do not try to read files or run commands; if you would need to check something, say what.',
  'Answer in the language the user writes in.',
].join(' ');

// Earlier questions of the same aside go with the new one, so a follow-up has their context.
export function asidePrompt(text: string, history: AsideTurn[] = []): string {
  const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
  const past = history.slice(-6).filter((t) => t?.q && t?.a).map((t) => `Q: ${clip(String(t.q), 2000)}\nA: ${clip(String(t.a), 4000)}`);
  return past.length ? `Earlier side questions in this aside:\n\n${past.join('\n\n')}\n\nNew side question: ${text}` : text;
}

export interface Aside { done: Promise<void>; cancel: () => void }
export function askAside(meta: SessionMeta, text: string, history: AsideTurn[], onText: (delta: string) => void): Aside {
  const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--no-session-persistence', '--strict-mcp-config', '--tools', '', '--append-system-prompt', ASIDE,
    ...(meta.agentSessionId ? ['--resume', meta.agentSessionId, '--fork-session'] : []),
    ...(meta.model ? ['--model', meta.model] : [])];
  // HM_DISABLE: the fork is not a session of its own for the team.
  const run = agentCommand('claude', { ...process.env, HM_DISABLE: '1', HM_RUNNER: '1' });
  const p = spawn(run.cmd, args, { cwd: meta.cwd, stdio: ['pipe', 'pipe', 'pipe'], env: run.env });
  let stderr = '', streamed = false, settled = false;
  p.stderr!.on('data', (d) => { stderr = (stderr + d).slice(-1000); });
  const done = new Promise<void>((resolve, reject) => {
    const finish = (e?: Error) => { if (settled) return; settled = true; clearTimeout(timer); p.kill(); if (e) reject(e); else resolve(); };
    const timer = setTimeout(() => finish(new Error(L('Pas de réponse au bout de 3 minutes.', 'No answer after 3 minutes.'))), 180_000);
    p.on('error', (e) => finish(new Error(L(`Impossible de lancer claude : ${e.message}`, `Could not start claude: ${e.message}`))));
    p.on('close', (code) => finish(code === 0 || code === null ? undefined : new Error(stderr.split('\n').filter(Boolean).slice(-2).join(' ') || L(`claude s’est arrêté (code ${code})`, `claude stopped (code ${code})`))));
    createInterface({ input: p.stdout! }).on('line', (line) => {
      let m: any; try { m = JSON.parse(line); } catch { return; }
      if (m.type === 'stream_event' && m.event?.type === 'content_block_delta' && m.event.delta?.type === 'text_delta') { streamed = true; onText(m.event.delta.text); return; }
      // Without partial messages (older CLIs, the test double): the whole text at once.
      if (m.type === 'assistant' && !streamed) { const t = (m.message?.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join(''); if (t) onText(t); return; }
      if (m.type === 'control_request') { p.stdin!.write(JSON.stringify({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: 'no tools in /btw' } }) + '\n'); return; }
      if (m.type === 'result') finish(m.is_error ? new Error(String(m.result || L('erreur', 'error'))) : undefined);
    });
  });
  p.stdin!.write(JSON.stringify({ type: 'user', message: { role: 'user', content: asidePrompt(text, history) } }) + '\n');
  return { done, cancel: () => { if (!settled) p.kill(); } };
}
