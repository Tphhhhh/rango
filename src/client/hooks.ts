// Claude Code hooks. Each hook reads its JSON input on stdin, never blocks the
// agent (hard exit timer), and prints {hookSpecificOutput, systemMessage}.
import { call, target, HmError, breakerOpen, tripBreaker, resetBreaker } from './transport.ts';
import { errorLine, inject, isPaused, loadCache, loadSession, newSession, nextSeq, raiseObsFloor, resolveCtx, saveCache, saveSession, updateWorktree } from './core.ts';
import type { Ctx, SessionState } from './core.ts';
import { spawnDetached } from './builder.ts';
import { emptyEmitted } from '../shared/packer.ts';
import type { Snapshot } from '../shared/types.ts';
import { log } from './local.ts';
import { taskFrom } from './github.ts';

export type HookEvent = 'session-start' | 'user-prompt-submit' | 'stop' | 'session-end';
const EVENT_NAME: Record<HookEvent, string> = { 'session-start': 'SessionStart', 'user-prompt-submit': 'UserPromptSubmit', stop: 'Stop', 'session-end': 'SessionEnd' };

interface HookInput { session_id?: string; cwd?: string; source?: string; permission_mode?: string; prompt?: string; hook_event_name?: string }

export async function readStdin(timeoutMs = 300): Promise<string> {
  if (process.stdin.isTTY) return '';
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    const done = () => resolve(Buffer.concat(chunks).toString('utf8'));
    const t = setTimeout(done, timeoutMs);
    process.stdin.on('data', (c) => chunks.push(c));
    process.stdin.on('end', () => { clearTimeout(t); done(); });
    process.stdin.on('error', () => { clearTimeout(t); done(); });
  });
}

function emit(event: HookEvent, context: string | null, systemMessage: string | null) {
  const out: any = {};
  if (context && (event === 'session-start' || event === 'user-prompt-submit')) out.hookSpecificOutput = { hookEventName: EVENT_NAME[event], additionalContext: context };
  if (systemMessage) out.systemMessage = systemMessage;
  if (Object.keys(out).length) process.stdout.write(JSON.stringify(out) + '\n');
}

export async function runHook(event: HookEvent, rawInput?: string): Promise<void> {
  if (process.env.HM_DISABLE === '1') return;
  // Only sessions run through rango are shared: Claude Code in a terminal
  // or in Desktop stays out of the team, for you as for your teammates.
  if (process.env.HM_RUNNER !== '1') return;
  const raw = rawInput ?? await readStdin();
  let input: HookInput = {};
  try { input = raw ? JSON.parse(raw) : {}; } catch { log(`${event}: unreadable hook input`); return; }
  const cwd = input.cwd || process.cwd();
  const sessionId = input.session_id;
  if (!sessionId) return;
  const r = resolveCtx(cwd);
  if ('error' in r) return; // not a team repo, or membership pending consent: do nothing
  const ctx = r;
  if (isPaused(ctx.m)) return;
  updateWorktree(ctx.worktreeId, (w) => { w.lastHookAt = { ...(w.lastHookAt ?? {}), [`claude:${EVENT_NAME[event]}`]: new Date().toISOString() }; });
  const typedOnly = input.permission_mode === 'bypassPermissions';

  if (event === 'stop') {
    spawnDetached(['card', 'build', '--session', sessionId, '--state', 'waiting', '--agent', 'claude'], ctx.info.toplevel);
    return;
  }
  if (event === 'session-end') {
    // The app keeps its sessions after the Claude process stops (restart, idle): still there, just waiting.
    try { await call(target(ctx.m), 'POST', `/v1/sessions/${encodeURIComponent(sessionId)}/state`, { state: 'waiting', seq: nextSeq(sessionId) }, 1000); } catch (e) { log(`session-end: ${(e as any)?.code ?? e}`); }
    return;
  }

  let sess = loadSession(sessionId) ?? newSession(ctx, sessionId, 'claude');
  if (event === 'session-start') {
    if (input.source && input.source !== 'startup') sess.emitted = emptyEmitted(); // after resume/clear/compact the model lost earlier lines
    await sessionStart(ctx, sess, typedOnly);
    spawnDetached(['card', 'build', '--session', sessionId, '--agent', 'claude'], ctx.info.toplevel);
  } else {
    if (!sess.task) { const task = taskFrom(input.prompt); if (task) sess.task = task; }
    await promptSubmit(ctx, sess, typedOnly);
  }
}

export async function sessionStart(ctx: Ctx, sess: SessionState, typedOnly: boolean, agent = 'claude', print = true) {
  const t = target(ctx.m);
  let snap: Snapshot | null = null;
  let stale: number | undefined;
  let offset: number | undefined;
  let err: unknown = null;
  if (!breakerOpen(ctx.m)) {
    try {
      const res = await call<{ snapshot: Snapshot; lastObs: number }>(t, 'POST', '/v1/sessions', { sessionId: sess.sessionId, agent, worktreeId: ctx.worktreeId, branch: ctx.info.branch ?? 'HEAD' }, 1500);
      snap = res.snapshot;
      raiseObsFloor(ctx.worktreeId, res.lastObs ?? 0);
      saveCache(ctx.m, snap);
      resetBreaker(ctx.m);
    } catch (e) { err = e; tripBreaker(ctx.m, e); }
  } else err = new HmError('HM_HUB_UNREACHABLE', 'circuit breaker open (hub failed recently), retrying in under 5 min', { transport: true });
  if (!snap && err instanceof HmError && err.transport) {
    const c = loadCache(ctx.m);
    if (c) { snap = c.snapshot; stale = Date.now() - c.at; offset = c.hubOffsetMs; }
  }
  let text = '';
  let sys: string | null = null;
  if (snap) {
    const o = inject(ctx, sess, snap, 'start', { typedOnly, stale, hubOffsetMs: offset });
    text = o.text; sys = o.systemMessage;
  }
  if (err) {
    const line = errorLine(err, sess, ctx.lang);
    if (line) sys = [sys, line].filter(Boolean).join('\n');
    if (!snap) text = ctx.lang === 'fr' ? "rango : contexte d'équipe indisponible (hub injoignable)." : 'rango: team context unavailable (hub unreachable).';
  }
  saveSession(sess);
  if (print) emit('session-start', text || null, sys);
  return { text, systemMessage: sys, ok: !!snap && !err };
}

// Conditional read in the same POST that carries the "working" state; soft
// budget 300 ms (over it, serve the cache), only a connection failure trips the breaker.
async function promptSubmit(ctx: Ctx, sess: SessionState, typedOnly: boolean) {
  const t = target(ctx.m);
  let snap: Snapshot | null = null;
  let stale: number | undefined;
  let offset: number | undefined;
  let err: unknown = null;
  if (!breakerOpen(ctx.m)) {
    const req = call<any>(t, 'POST', `/v1/sessions/${encodeURIComponent(sess.sessionId)}/prompt`, { seq: nextSeq(sess.sessionId), since: sess.emitted.rev }, 1500);
    const soft = new Promise<'soft'>((res) => setTimeout(() => res('soft'), Number(process.env.HM_SOFT_BUDGET_MS ?? 300)).unref());
    try {
      const res = await Promise.race([req, soft]);
      if (res === 'soft') {
        err = new HmError('HM_HUB_SOFT_TIMEOUT', 'hub slower than 300 ms; served from cache', { transport: true });
        req.catch(() => {});
      } else if (res.unchanged) {
        resetBreaker(ctx.m);
        saveSession(sess);
        return;
      } else {
        snap = res as Snapshot;
        saveCache(ctx.m, snap);
        resetBreaker(ctx.m);
      }
    } catch (e) { err = e; tripBreaker(ctx.m, e); }
  }
  if (!snap && (!err || (err instanceof HmError && err.transport))) {
    const c = loadCache(ctx.m);
    if (c && c.snapshot.rev > sess.emitted.rev) { snap = c.snapshot; stale = Date.now() - c.at; offset = c.hubOffsetMs; }
  }
  let text = '';
  let sys: string | null = null;
  if (snap) {
    const o = inject(ctx, sess, snap, 'prompt', { typedOnly, stale, hubOffsetMs: offset });
    text = o.text; sys = o.systemMessage;
  }
  if (err && !(err instanceof HmError && err.code === 'HM_HUB_SOFT_TIMEOUT')) {
    const line = errorLine(err, sess, ctx.lang);
    if (line) sys = [sys, line].filter(Boolean).join('\n');
  }
  saveSession(sess);
  emit('user-prompt-submit', text || null, sys);
}
