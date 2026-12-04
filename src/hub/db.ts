import type { DatabaseSync } from 'node:sqlite';
// Loaded only when a hub actually starts, so member commands never need node:sqlite.
const sqlite = () => process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { CardPayload, ContractLine, SessionInfo, Snapshot } from '../shared/types.ts';
import { sanitize, sanitizeMultiline } from '../shared/sanitize.ts';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = (bytes = 24) => randomBytes(bytes).toString('base64url');
const nowIso = () => new Date().toISOString();

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS teams(id TEXT PRIMARY KEY, name TEXT, lang TEXT DEFAULT 'en', rev INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, team_id TEXT, name TEXT, token_hash TEXT UNIQUE, is_host INTEGER DEFAULT 0,
  revoked INTEGER DEFAULT 0, created_at TEXT, github TEXT DEFAULT '', UNIQUE(team_id, name));
CREATE TABLE IF NOT EXISTS invites(token_hash TEXT PRIMARY KEY, team_id TEXT, name TEXT, is_host INTEGER DEFAULT 0, expires_at TEXT,
  nonce TEXT, member_id TEXT, redeemed_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS worktrees(team_id TEXT, id TEXT, member_id TEXT, last_obs INTEGER DEFAULT 0, PRIMARY KEY(team_id, id));
CREATE TABLE IF NOT EXISTS sessions(team_id TEXT, id TEXT, member_id TEXT, agent TEXT, n INTEGER, worktree_id TEXT, branch TEXT,
  title TEXT DEFAULT '', state TEXT, state_seq INTEGER DEFAULT 0, started_at TEXT, last_seen TEXT, ended_at TEXT, task TEXT DEFAULT '', PRIMARY KEY(team_id, id));
CREATE TABLE IF NOT EXISTS cards(team_id TEXT, worktree_id TEXT, branch TEXT, member_id TEXT, session_id TEXT, obs INTEGER,
  payload TEXT, received_at TEXT, PRIMARY KEY(team_id, worktree_id, branch));
CREATE TABLE IF NOT EXISTS contract_lines(team_id TEXT, member_id TEXT, worktree_id TEXT, branch TEXT, path TEXT, ref TEXT,
  diff_hash TEXT, status TEXT, renamed_from TEXT, plus INTEGER, minus INTEGER, commit_sha TEXT, uncommitted INTEGER,
  first_seen TEXT, state TEXT, reason TEXT, rev INTEGER, updated_at TEXT, PRIMARY KEY(team_id, member_id, worktree_id, branch, path));
CREATE TABLE IF NOT EXISTS revisions(team_id TEXT, ref TEXT, member_id TEXT, worktree_id TEXT, branch TEXT, path TEXT, status TEXT,
  plus INTEGER, minus INTEGER, diff TEXT, truncated INTEGER, created_at TEXT, PRIMARY KEY(team_id, ref));
CREATE TABLE IF NOT EXISTS brief(team_id TEXT, version INTEGER, text TEXT, author TEXT, created_at TEXT, PRIMARY KEY(team_id, version));
CREATE TABLE IF NOT EXISTS commit_events(team_id TEXT, member_id TEXT, branch TEXT, count INTEGER, rev INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS questions(team_id TEXT, id TEXT PRIMARY KEY, asker_id TEXT, target_session TEXT, owner_id TEXT, text TEXT,
  card_obs INTEGER, outcome TEXT DEFAULT 'unknown', created_at TEXT);
`;

export interface Member { id: string; team_id: string; name: string; is_host: number; revoked: number }

export class HubDb {
  db: DatabaseSync;
  epoch: string;
  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    const fresh = file === ':memory:' || !existsSync(file);
    this.db = new (sqlite().DatabaseSync)(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 2000;');
    this.db.exec(SCHEMA);
    // Columns added after the first release: hubs created earlier get them here.
    const has = (table: string, col: string) => this.all<{ name: string }>(`PRAGMA table_info(${table})`).some((c) => c.name === col);
    if (!has('members', 'github')) this.db.exec("ALTER TABLE members ADD COLUMN github TEXT DEFAULT ''");
    if (!has('sessions', 'task')) this.db.exec("ALTER TABLE sessions ADD COLUMN task TEXT DEFAULT ''");
    let epoch = this.get<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'epoch')?.value;
    if (!epoch || fresh) {
      epoch = randomUUID().slice(0, 8);
      this.run('INSERT OR REPLACE INTO meta(key, value) VALUES (?, ?)', 'epoch', epoch);
    }
    this.epoch = epoch;
  }
  get<T>(sql: string, ...args: any[]): T | undefined { return this.db.prepare(sql).get(...args) as T | undefined; }
  all<T>(sql: string, ...args: any[]): T[] { return this.db.prepare(sql).all(...args) as T[]; }
  run(sql: string, ...args: any[]) { return this.db.prepare(sql).run(...args); }
  tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  bump(teamId: string): number {
    this.run('UPDATE teams SET rev = rev + 1 WHERE id = ?', teamId);
    return this.get<{ rev: number }>('SELECT rev FROM teams WHERE id = ?', teamId)!.rev;
  }

  // --- teams, members, invites
  team() { return this.get<{ id: string; name: string; lang: string; rev: number }>('SELECT * FROM teams LIMIT 1'); }
  createTeam(name: string, lang = 'en') {
    const id = randomUUID().slice(0, 8);
    this.run('INSERT INTO teams(id, name, lang, rev, created_at) VALUES (?, ?, ?, 0, ?)', id, sanitize(name, 60), lang, nowIso());
    return this.team()!;
  }
  createInvite(teamId: string, name: string, isHost: boolean, ttlSec: number, createdBy: string | null) {
    const clean = sanitize(name, 40);
    if (!clean) throw new HubError(400, 'HM_BAD_NAME', 'name required');
    const existing = this.get<{ id: string }>('SELECT id FROM members WHERE team_id = ? AND lower(name) = lower(?)', teamId, clean);
    if (existing) throw new HubError(409, 'HM_NAME_TAKEN', `name already taken: ${clean}`);
    const token = newToken(18); // 144 bits
    // One line per person: inviting the same name again replaces the line not used yet.
    this.run('DELETE FROM invites WHERE team_id = ? AND lower(name) = lower(?) AND redeemed_at IS NULL', teamId, clean);
    this.run('INSERT INTO invites(token_hash, team_id, name, is_host, expires_at, created_by) VALUES (?, ?, ?, ?, ?, ?)',
      sha256(token), teamId, clean, isHost ? 1 : 0, new Date(Date.now() + ttlSec * 1000).toISOString(), createdBy);
    return token;
  }
  redeem(inviteToken: string, nonce: string) {
    return this.tx(() => {
      const inv = this.get<any>('SELECT * FROM invites WHERE token_hash = ?', sha256(inviteToken));
      if (!inv) throw new HubError(404, 'HM_INVITE_INVALID', 'invitation invalid');
      if (inv.redeemed_at) {
        if (inv.nonce !== nonce || Date.now() - Date.parse(inv.redeemed_at) > 15 * 60_000) {
          const who = this.get<{ name: string }>('SELECT name FROM members WHERE id = ?', inv.member_id)?.name;
          throw new HubError(409, 'HM_INVITE_USED', `invitation already used${who ? ` by ${who}` : ''} at ${inv.redeemed_at}`);
        }
        // Same machine retrying: rotate the token (we only store its hash).
        const token = newToken(32);
        this.run('UPDATE members SET token_hash = ? WHERE id = ?', sha256(token), inv.member_id);
        return { memberId: inv.member_id as string, name: inv.name as string, token, isHost: !!inv.is_host };
      }
      if (Date.parse(inv.expires_at) < Date.now()) throw new HubError(410, 'HM_INVITE_EXPIRED', 'invitation expired');
      const memberId = randomUUID().slice(0, 8);
      const token = newToken(32);
      this.run('INSERT INTO members(id, team_id, name, token_hash, is_host, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        memberId, inv.team_id, inv.name, sha256(token), inv.is_host, nowIso());
      this.run('UPDATE invites SET redeemed_at = ?, nonce = ?, member_id = ? WHERE token_hash = ?', nowIso(), nonce, memberId, inv.token_hash);
      this.bump(inv.team_id);
      return { memberId, name: inv.name as string, token, isHost: !!inv.is_host };
    });
  }
  memberByToken(token: string) { return this.get<Member>('SELECT * FROM members WHERE token_hash = ?', sha256(token)); }
  members(teamId: string) { return this.all<Member & { created_at: string; github: string }>('SELECT id, name, is_host, revoked, created_at, github FROM members WHERE team_id = ?', teamId); }
  pendingInvites(teamId: string) {
    return this.all<{ name: string; expires_at: string }>('SELECT name, expires_at FROM invites WHERE team_id = ? AND redeemed_at IS NULL AND expires_at > ?', teamId, nowIso());
  }
  // The host takes back an invitation nobody used yet (a typo, a second line for the same person).
  cancelInvites(teamId: string, name: string) {
    return this.run('DELETE FROM invites WHERE team_id = ? AND lower(name) = lower(?) AND redeemed_at IS NULL', teamId, name).changes > 0;
  }
  revoke(teamId: string, name: string) {
    const r = this.run('UPDATE members SET revoked = 1 WHERE team_id = ? AND lower(name) = lower(?) AND is_host = 0', teamId, name);
    if (r.changes) this.bump(teamId);
    return r.changes > 0;
  }

  // --- sessions
  registerSession(m: Member, b: { sessionId: string; agent: string; worktreeId: string; branch: string }) {
    return this.tx(() => {
      const existing = this.get<any>('SELECT * FROM sessions WHERE team_id = ? AND id = ?', m.team_id, b.sessionId);
      if (existing && existing.member_id !== m.id) throw new HubError(403, 'HM_FORBIDDEN', 'session belongs to another member');
      this.run('INSERT INTO worktrees(team_id, id, member_id, last_obs) VALUES (?, ?, ?, 0) ON CONFLICT DO NOTHING', m.team_id, b.worktreeId, m.id);
      const wt = this.get<any>('SELECT * FROM worktrees WHERE team_id = ? AND id = ?', m.team_id, b.worktreeId);
      if (wt.member_id !== m.id) throw new HubError(403, 'HM_FORBIDDEN', 'worktree belongs to another member');
      if (!existing) {
        const agent = sanitize(b.agent, 20) || 'agent';
        const n = (this.get<{ n: number }>('SELECT max(n) AS n FROM sessions WHERE team_id = ? AND member_id = ? AND agent = ?', m.team_id, m.id, agent)?.n ?? 0) + 1;
        this.run('INSERT INTO sessions(team_id, id, member_id, agent, n, worktree_id, branch, state, state_seq, started_at, last_seen) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
          m.team_id, b.sessionId, m.id, agent, n, b.worktreeId, sanitize(b.branch, 120), 'waiting', 0, nowIso(), nowIso());
      } else {
        this.run("UPDATE sessions SET branch = ?, last_seen = ?, state = CASE WHEN state = 'ended' THEN 'waiting' ELSE state END, ended_at = NULL WHERE team_id = ? AND id = ?",
          sanitize(b.branch, 120), nowIso(), m.team_id, b.sessionId);
      }
      this.bump(m.team_id);
      return { lastObs: wt.last_obs as number };
    });
  }
  setState(m: Member, sessionId: string, state: 'working' | 'waiting' | 'ended', seq: number) {
    const s = this.get<any>('SELECT * FROM sessions WHERE team_id = ? AND id = ?', m.team_id, sessionId);
    if (!s) throw new HubError(404, 'HM_SESSION_UNKNOWN', 'unknown session');
    if (s.member_id !== m.id) throw new HubError(403, 'HM_FORBIDDEN', 'session belongs to another member');
    if (s.state === 'ended' && state !== 'ended') return false; // SessionEnd is terminal for this instance
    if (seq <= s.state_seq) { this.run('UPDATE sessions SET last_seen = ? WHERE team_id = ? AND id = ?', nowIso(), m.team_id, sessionId); return false; }
    this.run('UPDATE sessions SET state = ?, state_seq = ?, last_seen = ?, ended_at = ? WHERE team_id = ? AND id = ?',
      state, seq, nowIso(), state === 'ended' ? nowIso() : null, m.team_id, sessionId);
    this.bump(m.team_id);
    return true;
  }
  heartbeat(m: Member, sessionId: string) {
    this.run('UPDATE sessions SET last_seen = ? WHERE team_id = ? AND id = ? AND member_id = ?', nowIso(), m.team_id, sessionId, m.id);
  }

  // --- cards and contract lines
  ingestCard(m: Member, c: CardPayload) {
    return this.tx(() => {
      const wt = this.get<any>('SELECT * FROM worktrees WHERE team_id = ? AND id = ?', m.team_id, c.worktreeId);
      if (!wt) {
        this.run('INSERT INTO worktrees(team_id, id, member_id, last_obs) VALUES (?, ?, ?, 0)', m.team_id, c.worktreeId, m.id);
      } else if (wt.member_id !== m.id) throw new HubError(403, 'HM_FORBIDDEN', 'worktree belongs to another member');
      const lastObs = wt?.last_obs ?? 0;
      if (c.obs <= lastObs) return { accepted: false, lastObs, check: this.checkList(m, c.worktreeId, c.branch) };
      this.run('UPDATE worktrees SET last_obs = ? WHERE team_id = ? AND id = ?', c.obs, m.team_id, c.worktreeId);
      const rev = this.bump(m.team_id);
      const branch = sanitize(c.branch, 120);
      this.run('INSERT OR REPLACE INTO cards(team_id, worktree_id, branch, member_id, session_id, obs, payload, received_at) VALUES (?,?,?,?,?,?,?,?)',
        m.team_id, c.worktreeId, branch, m.id, c.sessionId, c.obs, JSON.stringify(c), nowIso());
      this.run("UPDATE sessions SET title = ?, last_seen = ? WHERE team_id = ? AND id = ? AND member_id = ?", sanitize(c.title, 80), nowIso(), m.team_id, c.sessionId, m.id);
      if (typeof c.task === 'string' && c.task.trim()) this.run('UPDATE sessions SET task = ? WHERE team_id = ? AND id = ? AND member_id = ?', sanitize(c.task, 80), m.team_id, c.sessionId, m.id);
      if (typeof c.github === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(c.github)) this.run('UPDATE members SET github = ? WHERE id = ?', c.github, m.id);
      if (c.commits.length) this.run('INSERT INTO commit_events(team_id, member_id, branch, count, rev, created_at) VALUES (?,?,?,?,?,?)', m.team_id, m.id, branch, c.commits.length, rev, nowIso());
      const seen = new Set<string>();
      for (const k of c.contracts.slice(0, 50)) {
        const path = sanitize(k.path, 300);
        seen.add(path);
        const prev = this.get<any>('SELECT * FROM contract_lines WHERE team_id = ? AND member_id = ? AND worktree_id = ? AND branch = ? AND path = ?', m.team_id, m.id, c.worktreeId, branch, path);
        const changed = !prev || prev.diff_hash !== k.diffHash || prev.state !== 'current';
        if (!changed) continue;
        const ref = this.allocRef(m.team_id, m.id, c.worktreeId, branch, path, k.diffHash);
        this.run('INSERT OR IGNORE INTO revisions(team_id, ref, member_id, worktree_id, branch, path, status, plus, minus, diff, truncated, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          m.team_id, ref, m.id, c.worktreeId, branch, path, k.status, k.plus, k.minus, k.diff, k.truncated ? 1 : 0, nowIso());
        this.run(`INSERT INTO contract_lines(team_id, member_id, worktree_id, branch, path, ref, diff_hash, status, renamed_from, plus, minus, commit_sha, uncommitted, first_seen, state, reason, rev, updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'current', NULL, ?, ?)
          ON CONFLICT(team_id, member_id, worktree_id, branch, path) DO UPDATE SET ref = excluded.ref, diff_hash = excluded.diff_hash, status = excluded.status,
            renamed_from = excluded.renamed_from, plus = excluded.plus, minus = excluded.minus, commit_sha = excluded.commit_sha, uncommitted = excluded.uncommitted,
            first_seen = excluded.first_seen, state = 'current', reason = NULL, rev = excluded.rev, updated_at = excluded.updated_at`,
          m.team_id, m.id, c.worktreeId, branch, path, ref, k.diffHash, k.status, k.renamedFrom ?? null, k.plus, k.minus, k.commit ?? null, k.uncommitted ? 1 : 0, nowIso(), rev, nowIso());
      }
      // Lines still current for this worktree+branch get their freshness refreshed.
      this.run("UPDATE contract_lines SET updated_at = ? WHERE team_id = ? AND worktree_id = ? AND branch = ? AND state = 'current'", nowIso(), m.team_id, c.worktreeId, branch);
      const landed = new Set((c as any).landed?.map((x: any) => `${x.branch}\0${x.path}`) ?? []);
      for (const x of ((c as any).landed ?? []) as { branch: string; path: string }[]) {
        this.run("UPDATE contract_lines SET state = 'on-default', reason = 'landed', rev = ?, updated_at = ? WHERE team_id = ? AND member_id = ? AND worktree_id = ? AND branch = ? AND path = ? AND state = 'current'",
          rev, nowIso(), m.team_id, m.id, c.worktreeId, sanitize(x.branch, 120), sanitize(x.path, 300));
      }
      // Condition 1: only a complete card can remove a path.
      if (c.complete && !c.redactionFailed) {
        const current = this.all<any>("SELECT path FROM contract_lines WHERE team_id = ? AND member_id = ? AND worktree_id = ? AND branch = ? AND state = 'current'", m.team_id, m.id, c.worktreeId, branch);
        for (const row of current) {
          if (seen.has(row.path) || landed.has(`${branch}\0${row.path}`)) continue;
          this.run("UPDATE contract_lines SET state = 'withdrawn', reason = 'removed from latest card', rev = ?, updated_at = ? WHERE team_id = ? AND member_id = ? AND worktree_id = ? AND branch = ? AND path = ?",
            rev, nowIso(), m.team_id, m.id, c.worktreeId, branch, row.path);
        }
      }
      return { accepted: true, lastObs: c.obs, check: this.checkList(m, c.worktreeId, branch) };
    });
  }
  // Current lines of this worktree on other branches (or committed lines here): the author checks them for landing.
  checkList(m: Member, worktreeId: string, _branch: string) {
    return this.all<{ branch: string; path: string; commit: string | null }>(
      "SELECT branch, path, commit_sha AS 'commit' FROM contract_lines WHERE team_id = ? AND member_id = ? AND worktree_id = ? AND state = 'current' AND uncommitted = 0",
      m.team_id, m.id, worktreeId);
  }
  allocRef(teamId: string, memberId: string, worktreeId: string, branch: string, path: string, diffHash: string) {
    const h = sha256([teamId, memberId, worktreeId, branch, path, diffHash].join('\0'));
    for (let len = 5; len <= 16; len++) {
      const ref = 'c' + h.slice(0, len);
      const row = this.get<any>('SELECT member_id, worktree_id, branch, path FROM revisions WHERE team_id = ? AND ref = ?', teamId, ref);
      if (!row || (row.member_id === memberId && row.worktree_id === worktreeId && row.branch === branch && row.path === path)) return ref;
    }
    return 'c' + h;
  }

  // --- reads
  snapshot(m: Member, since = 0): Snapshot {
    const team = this.get<any>('SELECT * FROM teams WHERE id = ?', m.team_id);
    const roster = this.members(m.team_id);
    const names = new Map(roster.map((x) => [x.id, x.name]));
    const githubs = new Map(roster.map((x) => [x.id, x.github || '']));
    const now = Date.now();
    // Condition 3: 12 h without a card for that worktree+branch.
    const stale = new Date(now - 12 * 3600_000).toISOString();
    const expired = this.all<any>("SELECT member_id, worktree_id, branch, path FROM contract_lines WHERE team_id = ? AND state = 'current' AND updated_at < ?", m.team_id, stale);
    if (expired.length) {
      const rev = this.bump(m.team_id);
      for (const e of expired) this.run("UPDATE contract_lines SET state = 'expired', reason = '12 h without a card', rev = ? WHERE team_id = ? AND member_id = ? AND worktree_id = ? AND branch = ? AND path = ?", rev, m.team_id, e.member_id, e.worktree_id, e.branch, e.path);
    }
    const keepUntil = new Date(now - 48 * 3600_000).toISOString();
    const lines = this.all<any>("SELECT * FROM contract_lines WHERE team_id = ? AND (state IN ('current') OR updated_at > ?) ORDER BY rev DESC", m.team_id, keepUntil);
    const contracts: ContractLine[] = lines.map((r) => ({
      ref: r.ref, member: names.get(r.member_id) ?? '?', memberId: r.member_id, worktreeId: r.worktree_id, branch: r.branch, path: r.path,
      status: r.status, renamedFrom: r.renamed_from ?? undefined, plus: r.plus, minus: r.minus, firstSeen: r.first_seen, state: r.state,
      reason: r.reason ?? undefined, commit: r.commit_sha ?? undefined, rev: r.rev,
    }));
    const recentEnd = new Date(now - 30 * 60_000).toISOString();
    const srows = this.all<any>('SELECT * FROM sessions WHERE team_id = ? AND (ended_at IS NULL OR ended_at > ?) ORDER BY started_at', m.team_id, recentEnd);
    // Each session's branch as its latest card describes it (where it starts, its own commits, files changed).
    const cardOf = new Map<string, { base?: string; ahead?: number; files?: number }>();
    for (const c of this.all<{ worktree_id: string; branch: string; payload: string }>('SELECT worktree_id, branch, payload FROM cards WHERE team_id = ?', m.team_id)) {
      try { const p = JSON.parse(c.payload); cardOf.set(`${c.worktree_id}\0${c.branch}`, { base: typeof p.base === 'string' ? p.base : undefined, ahead: Number.isFinite(p.ahead) ? p.ahead : undefined, files: Array.isArray(p.filesChanged) ? p.filesChanged.length + (p.filesMore || 0) : undefined }); } catch { /* skip */ }
    }
    const sameBranch = new Map<string, number>();
    for (const r of srows) sameBranch.set(`${r.member_id}\0${r.branch}`, (sameBranch.get(`${r.member_id}\0${r.branch}`) ?? 0) + 1);
    const sessions: SessionInfo[] = srows.map((r) => {
      let state = r.state as SessionInfo['state'];
      if (state !== 'ended' && now - Date.parse(r.last_seen) > 30 * 60_000) state = 'inactive';
      const member = names.get(r.member_id) ?? '?';
      const dup = (sameBranch.get(`${r.member_id}\0${r.branch}`) ?? 0) > 1;
      return { id: r.id, ref: `${member.toLowerCase()}/${r.agent}#${r.n}`, member, memberId: r.member_id, agent: r.agent, branch: r.branch,
        worktreeId: r.worktree_id, name: `${r.agent} · ${r.branch}${dup ? ` #${r.n}` : ''}`, title: r.title ?? '', task: r.task || undefined, github: githubs.get(r.member_id) || undefined, ...cardOf.get(`${r.worktree_id}\0${r.branch}`), state, lastSeen: r.last_seen };
    });
    const b = this.get<any>('SELECT * FROM brief WHERE team_id = ? ORDER BY version DESC LIMIT 1', m.team_id);
    const commits = this.all<any>('SELECT member_id, branch, sum(count) AS count, max(rev) AS rev FROM commit_events WHERE team_id = ? AND rev > ? GROUP BY member_id, branch', m.team_id, since)
      .filter((c) => c.member_id !== m.id)
      .map((c) => ({ member: names.get(c.member_id) ?? '?', branch: c.branch, count: c.count, rev: c.rev }));
    const fresh = this.get<{ rev: number }>('SELECT rev FROM teams WHERE id = ?', m.team_id)!.rev;
    return {
      rev: fresh, epoch: this.epoch, hubTime: nowIso(), team: { id: team.id, name: team.name, lang: team.lang },
      me: { memberId: m.id, name: m.name, github: githubs.get(m.id) || undefined }, contracts, sessions,
      members: roster.filter((x) => !x.revoked).map((x) => ({ memberId: x.id, name: x.name, github: x.github || undefined })),
      brief: b ? { version: b.version, text: b.text, author: names.get(b.author) ?? '?', at: b.created_at } : null,
      commits,
    };
  }
  revision(teamId: string, ref: string) {
    const r = this.get<any>('SELECT * FROM revisions WHERE team_id = ? AND ref = ?', teamId, ref);
    if (!r) return null;
    const cur = this.get<any>('SELECT ref, state FROM contract_lines WHERE team_id = ? AND member_id = ? AND worktree_id = ? AND branch = ? AND path = ?', teamId, r.member_id, r.worktree_id, r.branch, r.path);
    const member = this.get<{ name: string }>('SELECT name FROM members WHERE id = ?', r.member_id)?.name ?? '?';
    return { ref: r.ref, member, branch: r.branch, path: r.path, status: r.status, plus: r.plus, minus: r.minus, diff: r.diff, truncated: !!r.truncated,
      createdAt: r.created_at, current: cur ? cur.ref === r.ref && cur.state === 'current' : false, currentRef: cur?.ref ?? null, currentState: cur?.state ?? null };
  }
  findRevision(teamId: string, member: string, branch: string, path: string) {
    const r = this.get<any>(`SELECT l.ref FROM contract_lines l JOIN members m ON m.id = l.member_id WHERE l.team_id = ? AND lower(m.name) = lower(?) AND l.branch = ? AND l.path = ? ORDER BY l.rev DESC LIMIT 1`, teamId, member, branch, path);
    return r ? this.revision(teamId, r.ref) : null;
  }
  sessionCard(teamId: string, sessionRefOrId: string) {
    const snapMember = this.get<Member>('SELECT * FROM members WHERE team_id = ? LIMIT 1', teamId)!;
    const s = this.snapshot(snapMember).sessions.find((x) => x.id === sessionRefOrId || x.ref === sessionRefOrId.toLowerCase());
    if (!s) return null;
    const card = this.get<any>('SELECT payload, received_at FROM cards WHERE team_id = ? AND worktree_id = ? AND branch = ?', teamId, s.worktreeId, s.branch);
    return { session: s, card: card ? { ...JSON.parse(card.payload), receivedAt: card.received_at } : null };
  }
  setBrief(m: Member, text: string) {
    return this.tx(() => {
      const v = (this.get<{ v: number }>('SELECT max(version) AS v FROM brief WHERE team_id = ?', m.team_id)?.v ?? 0) + 1;
      this.run('INSERT INTO brief(team_id, version, text, author, created_at) VALUES (?,?,?,?,?)', m.team_id, v, sanitizeMultiline(text, 4000), m.id, nowIso());
      this.bump(m.team_id);
      return v;
    });
  }
  setLang(teamId: string, lang: string) { this.run('UPDATE teams SET lang = ? WHERE id = ?', lang, teamId); this.bump(teamId); }

  // --- questions (card mode)
  ask(m: Member, targetRef: string, text: string, askId: string) {
    const sc = this.sessionCard(m.team_id, targetRef);
    if (!sc) throw new HubError(404, 'HM_ASK_SESSION_GONE', 'unknown or ended session');
    const existing = this.get<any>('SELECT * FROM questions WHERE id = ? AND asker_id = ?', askId, m.id);
    if (!existing) {
      this.run('INSERT INTO questions(team_id, id, asker_id, target_session, owner_id, text, card_obs, created_at) VALUES (?,?,?,?,?,?,?,?)',
        m.team_id, askId, m.id, sc.session.id, sc.session.memberId, sanitize(text, 500), sc.card?.obs ?? null, nowIso());
      this.bump(m.team_id);
    }
    return { askId, state: 'answered', kind: 'card', cardObs: sc.card?.obs ?? null, session: sc.session, card: sc.card };
  }
  questionsFor(m: Member) {
    const since = new Date(Date.now() - 48 * 3600_000).toISOString();
    return this.all<any>('SELECT q.id, q.text, q.outcome, q.created_at, a.name AS asker FROM questions q JOIN members a ON a.id = q.asker_id WHERE q.team_id = ? AND q.owner_id = ? AND q.created_at > ? ORDER BY q.created_at DESC', m.team_id, m.id, since);
  }
  markOutcome(m: Member, askId: string, outcome: string) {
    if (!['resolved_by_card', 'still_unanswered', 'unknown'].includes(outcome)) throw new HubError(400, 'HM_BAD_OUTCOME', 'bad outcome');
    return this.run('UPDATE questions SET outcome = ? WHERE id = ? AND asker_id = ?', outcome, askId, m.id).changes > 0;
  }
  purgeOld() {
    const cutoff = new Date(Date.now() - 48 * 3600_000).toISOString();
    this.run("DELETE FROM contract_lines WHERE state != 'current' AND updated_at < ?", cutoff);
    this.run('DELETE FROM revisions WHERE created_at < ? AND ref NOT IN (SELECT ref FROM contract_lines)', cutoff);
    this.run('DELETE FROM questions WHERE created_at < ?', cutoff);
    this.run('DELETE FROM commit_events WHERE created_at < ?', cutoff);
  }
}

export class HubError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, detail: string) { super(detail); this.status = status; this.code = code; }
}
