// Shared client logic: which membership a folder belongs to, session state,
// cache, and the call that turns a hub snapshot into injected text.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Membership } from './local.ts';
import { cacheFile, loadCredentials, log, pausedFile, readJson, sessionFile, stateDir, withLock, worktreeFile, worktreeId, writeJson } from './local.ts';
import { integrationState, repoInfo } from './git.ts';
import type { RepoInfo } from './git.ts';
import { HmError, PERMANENT } from './transport.ts';
import { emptyEmitted, noContractsNudge, pack } from '../shared/packer.ts';
import type { Emitted, Lang } from '../shared/packer.ts';
import type { Snapshot } from '../shared/types.ts';
import { contractLists } from './git.ts';

export interface Ctx { m: Membership; info: RepoInfo; worktreeId: string; lang: Lang }

export function findMembership(info: RepoInfo): Membership | undefined {
  const all = loadCredentials().memberships;
  return all.find((m) => m.roots.includes(info.mainRoot)) ?? all.find((m) => m.roots.includes(info.toplevel));
}

export function resolveCtx(cwd: string, opts: { requireActive?: boolean } = {}): Ctx | { error: HmError } {
  const info = repoInfo(cwd);
  if (!info) return { error: new HmError('HM_NOT_TEAM_REPO', `${cwd} is not a git repository`) };
  const m = findMembership(info);
  if (!m) return { error: new HmError('HM_NOT_TEAM_REPO', `${info.toplevel} is not an enrolled team clone (run rango join here, or hm link)`) };
  if ((opts.requireActive ?? true) && !m.activated) return { error: new HmError('HM_JOIN_PENDING', 'membership pending consent: finish rango join') };
  return { m, info, worktreeId: worktreeId(info.toplevel), lang: m.lang };
}

export const isPaused = (m: Membership) => existsSync(pausedFile(m));

// --- session state (one file per agent session; written only by that session's hooks)
export interface SessionState {
  sessionId: string;
  membershipId: string;
  worktreeId: string;
  agent: string;
  emitted: Emitted;
  epoch: string;
  seq: number;
  warned: Record<string, boolean>;
  task?: string; // session title shared with the team (see github.ts)
}

export function loadSession(id: string): SessionState | null {
  return readJson<SessionState | null>(sessionFile(id), null);
}
export function saveSession(s: SessionState) { writeJson(sessionFile(s.sessionId), s); }
export function newSession(ctx: Ctx, sessionId: string, agent: string): SessionState {
  return { sessionId, membershipId: ctx.m.id, worktreeId: ctx.worktreeId, agent, emitted: emptyEmitted(), epoch: '', seq: 0, warned: {} };
}
export function nextSeq(id: string): number {
  return withLock(`session-${id}`, () => {
    const s = loadSession(id);
    const seq = Math.max(s?.seq ?? 0, Date.now());
    if (s) { s.seq = seq; saveSession(s); }
    return seq;
  });
}

// --- worktree state (observation counter, previous HEAD, landing check list, builder outcome)
export interface WorktreeState {
  obs: number;
  prevHead: string | null;
  check: { branch: string; path: string; commit: string | null }[];
  builder?: { ok: boolean; at: string; obs?: number; error?: string; incomplete?: string; redactionFailed?: boolean };
  lastHookAt?: Record<string, string>;
}
export function loadWorktree(id: string): WorktreeState {
  return readJson<WorktreeState>(worktreeFile(id), { obs: 0, prevHead: null, check: [] });
}
export function updateWorktree(id: string, fn: (w: WorktreeState) => void) {
  withLock(`wt-${id}`, () => { const w = loadWorktree(id); fn(w); writeJson(worktreeFile(id), w); });
}
export function raiseObsFloor(id: string, hubLastObs: number) {
  updateWorktree(id, (w) => { w.obs = Math.max(w.obs, hubLastObs); });
}
export function allocObs(id: string): number {
  let obs = 0;
  updateWorktree(id, (w) => { w.obs += 1; obs = w.obs; });
  return obs;
}

// --- cache (kept per membership generation; served only on transport failure)
export interface Cache { at: number; snapshot: Snapshot; hubOffsetMs: number }
export function saveCache(m: Membership, snapshot: Snapshot) {
  writeJson(cacheFile(m), { at: Date.now(), snapshot, hubOffsetMs: Date.now() - Date.parse(snapshot.hubTime) } satisfies Cache);
}
export function loadCache(m: Membership): Cache | null { return readJson<Cache | null>(cacheFile(m), null); }

// --- injection
export function inject(ctx: Ctx, sess: SessionState, snapshot: Snapshot, mode: 'start' | 'prompt', opts: { typedOnly?: boolean; hubOffsetMs?: number; stale?: number } = {}) {
  if (snapshot.epoch && sess.epoch && snapshot.epoch !== sess.epoch) sess.emitted = emptyEmitted(); // hub restored: resync
  sess.epoch = snapshot.epoch || sess.epoch;
  const lang: Lang = snapshot.team?.lang === 'fr' || snapshot.team?.lang === 'en' ? (snapshot.team.lang as Lang) : ctx.lang;
  const out = pack({
    snapshot, myWorktreeId: ctx.worktreeId, mySessionId: sess.sessionId, emitted: sess.emitted, mode,
    budget: mode === 'start' ? 1200 : 600, lang, typedOnly: !!opts.typedOnly, defaultBranch: ctx.m.defaultBranch,
    hubOffsetMs: opts.hubOffsetMs ?? Date.now() - Date.parse(snapshot.hubTime),
    needsPull: (l) => integrationState(ctx.info.toplevel, l.path, l.commit),
  });
  sess.emitted = out.emitted;
  let text = out.text;
  let sys = out.systemMessage;
  if (mode === 'start') {
    const lists = contractLists(ctx.info.toplevel, ctx.m.defaultBranch);
    if (!lists.matcher.declared) text = [text, noContractsNudge(lang)].filter(Boolean).join('\n');
  }
  if (opts.stale != null && text) {
    const note = lang === 'fr' ? `(données en cache, âge ${Math.round(opts.stale / 1000)} s : hub injoignable)` : `(cached data, ${Math.round(opts.stale / 1000)} s old: hub unreachable)`;
    text += '\n' + note;
  }
  return { text, systemMessage: sys, lang };
}

// One error line for the human; temporary errors once per session, permanent ones every time.
export function errorLine(e: unknown, sess: SessionState | null, lang: Lang): string | null {
  const err = e instanceof HmError ? e : new HmError('HM_INTERNAL', (e as any)?.message ?? String(e));
  log(`${err.code} ${err.message}${err.requestId ? ` request_id=${err.requestId}` : ''}`);
  const permanent = PERMANENT.has(err.code);
  if (!permanent && sess) {
    if (sess.warned[err.code]) return null;
    sess.warned[err.code] = true;
  }
  const next: Record<string, string> = {
    HM_HUB_UNREACHABLE: 'rango doctor', HM_HUB_TIMEOUT: 'rango doctor', HM_CERT_CHANGED: 'rango join --rejoin <nouvelle invitation>',
    HM_TOKEN_REVOKED: "demande une invitation à l'hôte", HM_TOKEN_INVALID: 'rango doctor', HM_CLIENT_TOO_OLD: 'npm i -g rango-app',
  };
  const journal = join(stateDir(), 'hooks.log');
  return `rango : ${err.code} ${err.message} · ${next[err.code] ?? 'rango doctor'} · ${lang === 'fr' ? 'journal' : 'log'} ${journal}`;
}
