import { Hono } from 'hono';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { randomUUID } from 'node:crypto';
import { HubDb, HubError, type Member } from './db.ts';
import type { CardPayload } from '../shared/types.ts';
import { VERSION, MIN_CLIENT } from '../shared/version.ts';

type Env = { Variables: { member: Member; rid: string } };

function problem(c: Context, status: number, code: string, detail: string) {
  const rid = (c.get('rid') as string) ?? randomUUID().slice(0, 8);
  return c.json({ type: `https://github.com/Tphhhhh/rango/blob/main/docs/errors.md#${code}`, title: code, status, code, detail, request_id: rid },
    status as any, { 'content-type': 'application/problem+json' });
}

export function createApp(db: HubDb) {
  const app = new Hono<Env>();
  const joinAttempts = new Map<string, number[]>();

  app.use('*', async (c, next) => {
    c.set('rid', randomUUID().slice(0, 8));
    c.header('x-hm-version', VERSION);
    c.header('x-hm-min-client', MIN_CLIENT);
    c.header('x-hm-epoch', db.epoch);
    await next();
  });
  app.use('*', bodyLimit({ maxSize: 256 * 1024, onError: (c) => problem(c, 413, 'HM_BODY_TOO_LARGE', 'request body over 256 KB') }));
  app.onError((err, c) => {
    if (err instanceof HubError) return problem(c, err.status, err.code, err.message);
    console.error(`[hub] ${c.get('rid')} ${err?.stack ?? err}`);
    return problem(c, 500, 'HM_HUB_INTERNAL', 'internal error, see hub log');
  });

  app.get('/v1/health', (c) => c.json({ ok: true, version: VERSION, epoch: db.epoch, hubTime: new Date().toISOString() }));

  app.post('/v1/join', async (c) => {
    const ip = (c.env as any)?.incoming?.socket?.remoteAddress ?? 'unknown';
    const now = Date.now();
    const recent = (joinAttempts.get(ip) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= 10) return problem(c, 429, 'HM_RATE_LIMITED', 'too many join attempts, wait a minute');
    joinAttempts.set(ip, [...recent, now]);
    const body = await c.req.json<{ invite: string; nonce: string }>();
    if (!body?.invite || !body?.nonce || body.nonce.length < 16) return problem(c, 400, 'HM_BAD_REQUEST', 'invite and nonce required');
    const r = db.redeem(body.invite, body.nonce);
    const team = db.team()!;
    return c.json({ ...r, team: { id: team.id, name: team.name, lang: team.lang }, epoch: db.epoch });
  });

  // Everything below needs a member token.
  app.use('/v1/*', async (c, next) => {
    const h = c.req.header('authorization') ?? '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    const m = token ? db.memberByToken(token) : undefined;
    if (!m) return problem(c, 401, 'HM_TOKEN_INVALID', 'missing or unknown token');
    if (m.revoked) return problem(c, 401, 'HM_TOKEN_REVOKED', 'this member was revoked by the host');
    c.set('member', m);
    await next();
  });
  const host = (c: Context<Env>) => { if (!c.get('member').is_host) throw new HubError(403, 'HM_NOT_HOST', 'only the hub host can do this'); };

  app.get('/v1/whoami', (c) => { const m = c.get('member'); return c.json({ memberId: m.id, name: m.name, isHost: !!m.is_host, team: db.team() }); });
  app.post('/v1/invites', async (c) => {
    host(c);
    const b = await c.req.json<{ name: string; ttlSec?: number }>();
    const ttl = Math.min(Math.max(b.ttlSec ?? 7200, 60), 7 * 86400);
    const token = db.createInvite(c.get('member').team_id, b.name, false, ttl, c.get('member').id);
    return c.json({ invite: token, expiresInSec: ttl });
  });
  app.get('/v1/members', (c) => c.json({ members: db.members(c.get('member').team_id), pendingInvites: c.get('member').is_host ? db.pendingInvites(c.get('member').team_id) : [] }));
  app.post('/v1/invites/:name/cancel', (c) => { host(c); return c.json({ cancelled: db.cancelInvites(c.get('member').team_id, c.req.param('name')) }); });
  app.post('/v1/members/:name/revoke', (c) => { host(c); return c.json({ revoked: db.revoke(c.get('member').team_id, c.req.param('name')) }); });

  app.post('/v1/sessions', async (c) => {
    const m = c.get('member');
    const b = await c.req.json<{ sessionId: string; agent: string; worktreeId: string; branch: string }>();
    if (!b?.sessionId || !b.worktreeId) return problem(c, 400, 'HM_BAD_REQUEST', 'sessionId and worktreeId required');
    const { lastObs } = db.registerSession(m, b);
    return c.json({ snapshot: db.snapshot(m), lastObs });
  });
  app.post('/v1/sessions/:id/prompt', async (c) => {
    const m = c.get('member');
    const b = await c.req.json<{ seq: number; since: number }>();
    try { db.setState(m, c.req.param('id'), 'working', b.seq ?? 0); } catch (e) { if (!(e instanceof HubError && e.code === 'HM_SESSION_UNKNOWN')) throw e; }
    const team = db.team()!;
    if (b.since && team.rev === b.since) return c.json({ unchanged: true, rev: team.rev, epoch: db.epoch, hubTime: new Date().toISOString() });
    const snap = db.snapshot(m, b.since ?? 0);
    return c.json(snap);
  });
  app.post('/v1/sessions/:id/state', async (c) => {
    const b = await c.req.json<{ state: 'working' | 'waiting' | 'ended'; seq: number }>();
    if (!['working', 'waiting', 'ended'].includes(b.state)) return problem(c, 400, 'HM_BAD_REQUEST', 'bad state');
    return c.json({ applied: db.setState(c.get('member'), c.req.param('id'), b.state, b.seq ?? 0) });
  });
  app.post('/v1/sessions/:id/heartbeat', (c) => { db.heartbeat(c.get('member'), c.req.param('id')); return c.json({ ok: true }); });
  app.get('/v1/sessions/:ref/card', (c) => {
    const r = db.sessionCard(c.get('member').team_id, decodeURIComponent(c.req.param('ref')));
    return r ? c.json(r) : problem(c, 404, 'HM_SESSION_UNKNOWN', 'unknown session');
  });

  app.post('/v1/cards', async (c) => {
    const card = await c.req.json<CardPayload>();
    if (!card?.worktreeId || typeof card.obs !== 'number' || !Array.isArray(card.contracts)) return problem(c, 400, 'HM_BAD_CARD', 'malformed card');
    if (JSON.stringify(card).length > 64 * 1024) return problem(c, 413, 'HM_CARD_TOO_LARGE', 'card over 64 KB');
    return c.json(db.ingestCard(c.get('member'), card));
  });
  app.get('/v1/snapshot', (c) => c.json(db.snapshot(c.get('member'), Number(c.req.query('since') ?? 0))));
  app.get('/v1/contracts/:ref', (c) => {
    const r = db.revision(c.get('member').team_id, c.req.param('ref'));
    return r ? c.json(r) : problem(c, 404, 'HM_REF_UNKNOWN', 'unknown or expired reference');
  });
  app.get('/v1/contracts', (c) => {
    const { member, branch, path } = c.req.query();
    const r = member && branch && path ? db.findRevision(c.get('member').team_id, member, branch, path) : null;
    return r ? c.json(r) : problem(c, 404, 'HM_REF_UNKNOWN', 'no such contract line');
  });
  app.get('/v1/brief', (c) => c.json({ brief: db.snapshot(c.get('member')).brief }));
  app.put('/v1/brief', async (c) => { const b = await c.req.json<{ text: string }>(); return c.json({ version: db.setBrief(c.get('member'), b.text ?? '') }); });
  app.put('/v1/team/lang', async (c) => { host(c); const b = await c.req.json<{ lang: string }>(); if (!['en', 'fr'].includes(b.lang)) return problem(c, 400, 'HM_BAD_REQUEST', 'lang must be en or fr'); db.setLang(c.get('member').team_id, b.lang); return c.json({ ok: true }); });

  app.post('/v1/questions', async (c) => {
    const b = await c.req.json<{ target: string; text: string; askId: string }>();
    if (!b?.target || !b.askId) return problem(c, 400, 'HM_BAD_REQUEST', 'target and askId required');
    return c.json(db.ask(c.get('member'), b.target, b.text ?? '', b.askId));
  });
  app.get('/v1/questions', (c) => c.json({ questions: db.questionsFor(c.get('member')) }));
  app.post('/v1/questions/:id/outcome', async (c) => { const b = await c.req.json<{ outcome: string }>(); return c.json({ ok: db.markOutcome(c.get('member'), c.req.param('id'), b.outcome) }); });
  return app;
}
