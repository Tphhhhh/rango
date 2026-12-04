// Card builder: one per worktree (lock + "redo" flag merge close Stop events),
// runs detached from the Stop hook, gives up after 5 s.
import { spawn } from 'node:child_process';
import { existsSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tryLock, stateDir, log } from './local.ts';
import { buildCard, repoInfo } from './git.ts';
import { call, target, HmError, breakerOpen, tripBreaker, resetBreaker } from './transport.ts';
import { allocObs, isPaused, loadSession, loadWorktree, nextSeq, raiseObsFloor, resolveCtx, saveCache, updateWorktree } from './core.ts';
import { githubLogin } from './github.ts';
import type { Ctx } from './core.ts';

// Bundled build: this code lives in dist/hm.js itself. From source: src/hm.ts.
export const HM_ENTRY = import.meta.url.endsWith('/dist/hm.js') ? fileURLToPath(import.meta.url) : fileURLToPath(new URL('../hm.ts', import.meta.url));

export function spawnDetached(args: string[], cwd: string) {
  const child = spawn(process.execPath, [...process.execArgv, HM_ENTRY, ...args], { cwd, detached: true, stdio: 'ignore', env: process.env });
  child.unref();
}

const redoFlag = (wt: string) => join(stateDir(), 'locks', `builder-${wt}.redo`);

export interface BuildOutcome { published: boolean; obs?: number; error?: HmError; skipped?: string; contracts?: number; incomplete?: string }

async function postState(ctx: Ctx, sessionId: string, state: 'waiting' | 'ended' | 'working', agent: string) {
  const t = target(ctx.m);
  const seq = nextSeq(sessionId);
  try {
    await call(t, 'POST', `/v1/sessions/${encodeURIComponent(sessionId)}/state`, { state, seq });
  } catch (e) {
    if (e instanceof HmError && e.code === 'HM_SESSION_UNKNOWN') {
      // Lazy registration (an agent with Stop but no SessionStart).
      const r = await call(t, 'POST', '/v1/sessions', { sessionId, agent, worktreeId: ctx.worktreeId, branch: ctx.info.branch ?? 'HEAD' });
      raiseObsFloor(ctx.worktreeId, r.lastObs ?? 0);
      await call(t, 'POST', `/v1/sessions/${encodeURIComponent(sessionId)}/state`, { state, seq: seq + 1 });
    } else throw e;
  }
}

export async function runBuilder(opts: { cwd: string; sessionId: string; state?: 'waiting' | 'ended'; agent?: string; force?: boolean }): Promise<BuildOutcome> {
  const r = resolveCtx(opts.cwd);
  if ('error' in r) return { published: false, error: r.error };
  const ctx = r;
  if (isPaused(ctx.m)) return { published: false, skipped: 'paused' };
  if (!opts.force && breakerOpen(ctx.m)) return { published: false, skipped: 'breaker open' };
  const agent = opts.agent ?? 'claude';
  try {
    if (opts.state) await postState(ctx, opts.sessionId, opts.state, agent);
  } catch (e) {
    tripBreaker(ctx.m, e);
    log(`state ${opts.state} failed: ${(e as any)?.code ?? ''} ${(e as any)?.message ?? e}`);
  }

  const release = tryLock(`builder-${ctx.worktreeId}`);
  if (!release) {
    mkdirSync(dirname(redoFlag(ctx.worktreeId)), { recursive: true });
    writeFileSync(redoFlag(ctx.worktreeId), String(Date.now()));
    return { published: false, skipped: 'another builder is running; it will rebuild' };
  }
  let outcome: BuildOutcome = { published: false };
  try {
    for (let round = 0; round < 3; round++) {
      rmSync(redoFlag(ctx.worktreeId), { force: true });
      outcome = await buildOnce(ctx, opts.sessionId);
      if (!existsSync(redoFlag(ctx.worktreeId))) break;
    }
  } finally {
    release();
  }
  return outcome;
}

async function buildOnce(ctx: Ctx, sessionId: string): Promise<BuildOutcome> {
  const wt = loadWorktree(ctx.worktreeId);
  const t = target(ctx.m);
  let attempt = 0;
  for (;;) {
    attempt++;
    const obs = allocObs(ctx.worktreeId);
    let built = buildCard({ cwd: ctx.info.toplevel, sessionId, worktreeId: ctx.worktreeId, obs, defaultBranch: ctx.m.defaultBranch, prevHead: wt.prevHead, check: wt.check, lang: ctx.lang });
    // Source captured at queue time must still be the source at the end; else rebuild once, then mark incomplete.
    const after = repoInfo(ctx.info.toplevel);
    if (after && (after.head ?? '') !== built.card.head) {
      built = buildCard({ cwd: ctx.info.toplevel, sessionId, worktreeId: ctx.worktreeId, obs, defaultBranch: ctx.m.defaultBranch, prevHead: wt.prevHead, check: wt.check, lang: ctx.lang });
      const again = repoInfo(ctx.info.toplevel);
      if (again && (again.head ?? '') !== built.card.head) { built.card.complete = false; built.card.incompleteReason = 'HEAD moved during capture'; }
    }
    if (isPaused(ctx.m)) return { published: false, skipped: 'paused' };
    built.card.task = loadSession(sessionId)?.task || undefined;
    built.card.github = githubLogin() ?? undefined;
    try {
      const ack = await call<{ accepted: boolean; lastObs: number; check: any[] }>(t, 'POST', '/v1/cards', built.card, 3000);
      if (!ack.accepted) {
        raiseObsFloor(ctx.worktreeId, ack.lastObs);
        if (attempt < 2) continue;
      }
      resetBreaker(ctx.m);
      updateWorktree(ctx.worktreeId, (w) => {
        w.prevHead = built.card.head || w.prevHead;
        w.check = ack.check ?? [];
        w.builder = { ok: ack.accepted, at: new Date().toISOString(), obs, incomplete: built.card.incompleteReason, redactionFailed: built.card.redactionFailed };
      });
      try { saveCache(ctx.m, await call(t, 'GET', '/v1/snapshot', undefined, 2000)); } catch { /* cache refresh is best effort */ }
      return { published: ack.accepted, obs, contracts: built.card.contracts.length, incomplete: built.card.incompleteReason };
    } catch (e) {
      tripBreaker(ctx.m, e);
      const err = e instanceof HmError ? e : new HmError('HM_INTERNAL', String((e as any)?.message ?? e));
      updateWorktree(ctx.worktreeId, (w) => { w.builder = { ok: false, at: new Date().toISOString(), error: `${err.code} ${err.message}` }; });
      log(`card not published: ${err.code} ${err.message}`);
      return { published: false, error: err };
    }
  }
}
