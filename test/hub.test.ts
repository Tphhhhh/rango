import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HubDb, HubError } from '../src/hub/db.ts';
import type { CardPayload, CardContract } from '../src/shared/types.ts';

function setup() {
  const db = new HubDb(':memory:');
  const team = db.createTeam('t');
  const tokA = db.createInvite(team.id, 'alice', true, 3600, null);
  const tokB = db.createInvite(team.id, 'bob', false, 3600, null);
  const a = db.redeem(tokA, 'nonce-aaaaaaaaaaaaaaaa');
  const b = db.redeem(tokB, 'nonce-bbbbbbbbbbbbbbbb');
  const A = db.memberByToken(a.token)!;
  const B = db.memberByToken(b.token)!;
  return { db, team, A, B, tokA };
}
const contract = (path: string, hash: string, extra: Partial<CardContract> = {}): CardContract =>
  ({ path, status: 'modified', plus: 1, minus: 0, diffHash: hash, diff: `diff ${hash}`, truncated: false, uncommitted: true, ...extra });
const card = (obs: number, contracts: CardContract[], extra: Partial<CardPayload> = {}): CardPayload => ({
  sessionId: 's1', worktreeId: 'w1', obs, branch: 'feat', head: 'h', snapshotAt: new Date().toISOString(), complete: true,
  title: 't', filesChanged: contracts.map((c) => c.path), filesMore: 0, commits: [], rewritten: false, contractListHash: 'x', contracts, ...extra,
});

test('an invitation is single use; the same nonce within 15 min rotates the token', () => {
  const { db, A, tokA } = setup();
  const again = db.redeem(tokA, 'nonce-aaaaaaaaaaaaaaaa');
  assert.equal(again.memberId, A.id);
  assert.equal(db.memberByToken(again.token)?.id, A.id);
  assert.throws(() => db.redeem(tokA, 'another-nonce-xxxxxxxx'), (e: any) => e instanceof HubError && e.code === 'HM_INVITE_USED');
});

test('a card with an observation number not above the last one is ignored', () => {
  const { db, A, B } = setup();
  assert.equal(db.ingestCard(A, card(2, [contract('model/schema.json', 'h2')])).accepted, true);
  assert.equal(db.ingestCard(A, card(1, [contract('model/schema.json', 'h1')])).accepted, false);
  const line = db.snapshot(B).contracts[0];
  assert.equal(db.revision(db.team()!.id, line.ref)!.diff, 'diff h2', 'late card must not overwrite');
});

test('register returns the hub floor so a wiped laptop restarts above it', () => {
  const { db, A } = setup();
  db.ingestCard(A, card(7, []));
  assert.equal(db.registerSession(A, { sessionId: 's2', agent: 'claude', worktreeId: 'w1', branch: 'feat' }).lastObs, 7);
});

test('references derive from the diff hash and stay stable', () => {
  const { db, A, B } = setup();
  db.ingestCard(A, card(1, [contract('model/schema.json', 'h1')]));
  const r1 = db.snapshot(B).contracts[0].ref;
  db.ingestCard(A, card(2, [contract('model/schema.json', 'h1')]));
  assert.equal(db.snapshot(B).contracts[0].ref, r1, 'same diff, same ref');
  db.ingestCard(A, card(3, [contract('model/schema.json', 'h2')]));
  const r2 = db.snapshot(B).contracts[0].ref;
  assert.notEqual(r2, r1);
  const old = db.revision(db.team()!.id, r1)!;
  assert.equal(old.diff, 'diff h1', 'an old ref still returns its own revision');
  assert.equal(old.current, false);
  assert.equal(old.currentRef, r2);
});

test('only a complete card withdraws a path; an incomplete or redaction-failed card never does', () => {
  const { db, A, B } = setup();
  db.ingestCard(A, card(1, [contract('model/schema.json', 'h1')]));
  db.ingestCard(A, card(2, [], { complete: false, incompleteReason: 'rebase in progress' }));
  assert.equal(db.snapshot(B).contracts[0].state, 'current');
  db.ingestCard(A, card(3, [], { redactionFailed: true }));
  assert.equal(db.snapshot(B).contracts[0].state, 'current');
  db.ingestCard(A, card(4, []));
  assert.equal(db.snapshot(B).contracts[0].state, 'withdrawn');
  db.ingestCard(A, card(5, [contract('model/schema.json', 'h1')]));
  assert.equal(db.snapshot(B).contracts[0].state, 'current', 'reappearing after a clean state is a new occurrence');
});

test('a landed line becomes "changed on default"', () => {
  const { db, A, B } = setup();
  const r = db.ingestCard(A, card(1, [contract('model/schema.json', 'h1', { uncommitted: false, commit: 'abc' })]));
  assert.deepEqual(r.check.map((x) => ({ ...x })), [{ branch: 'feat', path: 'model/schema.json', commit: 'abc' }]);
  db.ingestCard(A, { ...card(2, []), complete: true, landed: [{ branch: 'feat', path: 'model/schema.json' }] } as any);
  const l = db.snapshot(B).contracts[0];
  assert.equal(l.state, 'on-default');
});

test('rights come from the token: a member cannot write another member\'s worktree or session', () => {
  const { db, A, B } = setup();
  db.ingestCard(A, card(1, []));
  assert.throws(() => db.ingestCard(B, card(2, [])), (e: any) => e.code === 'HM_FORBIDDEN');
  db.registerSession(A, { sessionId: 'sx', agent: 'claude', worktreeId: 'w1', branch: 'feat' });
  assert.throws(() => db.setState(B, 'sx', 'ended', 99), (e: any) => e.code === 'HM_FORBIDDEN');
});

test('session transitions are sequenced; ended is terminal', () => {
  const { db, A, B } = setup();
  db.registerSession(A, { sessionId: 'sx', agent: 'claude', worktreeId: 'w1', branch: 'feat' });
  assert.equal(db.setState(A, 'sx', 'working', 5), true);
  assert.equal(db.setState(A, 'sx', 'waiting', 4), false, 'a late transition never rolls back');
  assert.equal(db.snapshot(B).sessions[0].state, 'working');
  db.setState(A, 'sx', 'ended', 6);
  assert.equal(db.setState(A, 'sx', 'working', 7), false);
  assert.equal(db.snapshot(B).sessions[0].ref, 'alice/claude#1');
});

test('teammate text is sanitized at the hub', () => {
  const { db, A, B } = setup();
  db.ingestCard(A, card(1, [contract('model/sch‮ema.json\u001b[31m', 'h1')], { branch: 'fe​at\nx' }));
  const l = db.snapshot(B).contracts[0];
  assert.equal(l.branch, 'feat x');
  assert.ok(!/[‮\u001b]/.test(l.path), l.path);
});

test('session titles and GitHub logins reach teammates; a bad login is ignored', () => {
  const { db, A, B } = setup();
  db.registerSession(A, { sessionId: 's1', agent: 'claude', worktreeId: 'w1', branch: 'feat' });
  db.ingestCard(A, card(1, [], { task: 'Ajoute la pagination à /patients', github: 'alice-gh' }));
  const seen = db.snapshot(B).sessions.find((s) => s.id === 's1')!;
  assert.equal(seen.task, 'Ajoute la pagination à /patients');
  assert.equal(seen.github, 'alice-gh');
  assert.equal(db.snapshot(A).me.github, 'alice-gh');
  db.ingestCard(A, card(2, [], { github: 'not a login; drop table' }));
  assert.equal(db.snapshot(B).sessions.find((s) => s.id === 's1')!.github, 'alice-gh', 'kept the valid one');
});

test('a hub created before titles and logins existed gets the columns on start', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'hm-hubdb-'));
  try {
    const old = new DatabaseSync(join(dir, 'hub.db'));
    old.exec("CREATE TABLE members(id TEXT PRIMARY KEY, team_id TEXT, name TEXT, token_hash TEXT UNIQUE, is_host INTEGER DEFAULT 0, revoked INTEGER DEFAULT 0, created_at TEXT, UNIQUE(team_id, name)); CREATE TABLE sessions(team_id TEXT, id TEXT, member_id TEXT, agent TEXT, n INTEGER, worktree_id TEXT, branch TEXT, title TEXT DEFAULT '', state TEXT, state_seq INTEGER DEFAULT 0, started_at TEXT, last_seen TEXT, ended_at TEXT, PRIMARY KEY(team_id, id));");
    old.close();
    const db = new HubDb(join(dir, 'hub.db'));
    const cols = (t: string) => (db as any).all(`PRAGMA table_info(${t})`).map((c: any) => c.name);
    assert.ok(cols('members').includes('github') && cols('sessions').includes('task'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a teammate's branch is placed from their card: where it starts, its own commits, files changed", () => {
  const { db, A, B } = setup();
  db.registerSession(A, { sessionId: 's1', agent: 'claude', worktreeId: 'w1', branch: 'feat' });
  db.ingestCard(A, card(1, [contract('model/schema.json', 'h1')], { base: 'abc1234def', ahead: 2 }));
  const seen = db.snapshot(B).sessions.find((s) => s.id === 's1')!;
  assert.deepEqual([seen.base, seen.ahead, seen.files], ['abc1234def', 2, 1]);
});

test('the snapshot lists every member, sessions or not, without revoked ones', () => {
  const { db, A, B } = setup();
  const names = db.snapshot(A).members!.map((x) => x.name).sort();
  assert.deepEqual(names, ['alice', 'bob']);
  void B;
});

test('one pending invitation per person: inviting the same name again replaces it; the host can cancel one', () => {
  const { db, team } = setup();
  const first = db.createInvite(team.id, 'alex', false, 3600, null);
  const second = db.createInvite(team.id, 'Alex', false, 3600, null);
  assert.deepEqual(db.pendingInvites(team.id).map((p) => p.name), ['Alex'], 'one line listed, the newest');
  assert.throws(() => db.redeem(first, 'nonce-cccccccccccccccc'), (e: any) => e instanceof HubError && e.code === 'HM_INVITE_INVALID', 'the replaced line no longer works');
  db.createInvite(team.id, 'petit alex', false, 3600, null);
  assert.equal(db.cancelInvites(team.id, 'PETIT ALEX'), true);
  assert.equal(db.cancelInvites(team.id, 'petit alex'), false, 'nothing left to cancel');
  assert.deepEqual(db.pendingInvites(team.id).map((p) => p.name), ['Alex']);
  const joined = db.redeem(second, 'nonce-dddddddddddddddd');
  assert.equal(joined.name, 'Alex');
  assert.equal(db.cancelInvites(team.id, 'Alex'), false, 'a used invitation is a member now: revoke, not cancel');
});
