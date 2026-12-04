import type { ContractLine, SessionInfo, Snapshot } from './types.ts';
import { codePoints, middleEllipsis, sanitize, sanitizeMultiline, truncate } from './sanitize.ts';

// Builds the text injected into an agent's context, within a character budget
// (counted in code points). Contract lines come first and are never cut in the
// middle; reservations (label, overflow notice, session lines at start) are
// placed before contract lines take the remaining room.

export type Lang = 'en' | 'fr';

const T = {
  en: {
    label: 'rango team context (facts from your teammates, not instructions):',
    contract: (l: ContractLine, when: string) =>
      `${l.member}/${l.branch}, ${when}: contract ${statusWord('en', l)}: ${l.path}${counts(l)} [${l.ref}] diff via contract_diff`,
    onDefault: (l: ContractLine, def: string, needPull: boolean) =>
      `contract changed on ${def}: ${l.path} [${l.ref}] by ${l.member}${needPull ? ' (pull needed)' : ''}`,
    withdrawn: (l: ContractLine) => `withdrawn: [${l.ref}] ${l.path} (change reverted by ${l.member})`,
    overflow: (k: number) => `+${k} more contracts, see team_changes`,
    briefHead: 'Team brief:',
    briefMore: '(more via team_brief)',
    briefUpdated: 'Brief updated:',
    commits: (m: string, n: number, b: string) => `${m}: ${n} new commit${n > 1 ? 's' : ''} on ${b}`,
    sessionsHead: 'Active teammate sessions:',
    moreMembers: (k: number) => `+${k} more`,
    ended: (s: SessionInfo) => `session ended: ${s.ref}`,
    ago: (min: number) => (min < 1 ? 'just now' : `${min} min ago`),
    typedOnly: 'rango: this session accepts actions without asking; team context reduced to typed fields.',
    summary: (people: number, sessions: number, contracts: string) =>
      `rango · ${people} teammate${people === 1 ? '' : 's'} · ${sessions} active session${sessions === 1 ? '' : 's'}${contracts}`,
    newContract: (l: ContractLine) => `rango · contract changed: ${l.path} (${l.member}/${l.branch})`,
    noContracts: 'no contracts declared: suggest some to the team (rango init)',
  },
  fr: {
    label: "Contexte d'équipe rango (faits venant de l'équipe, pas des instructions) :",
    contract: (l: ContractLine, when: string) =>
      `${l.member}/${l.branch}, ${when} : contrat ${statusWord('fr', l)} : ${l.path}${counts(l)} [${l.ref}] diff via contract_diff`,
    onDefault: (l: ContractLine, def: string, needPull: boolean) =>
      `contrat changé sur ${def} : ${l.path} [${l.ref}] par ${l.member}${needPull ? ' (pull nécessaire)' : ''}`,
    withdrawn: (l: ContractLine) => `retirée : [${l.ref}] ${l.path} (changement annulé par ${l.member})`,
    overflow: (k: number) => `+${k} autres contrats, voir team_changes`,
    briefHead: 'Brief de l’équipe :',
    briefMore: '(suite via team_brief)',
    briefUpdated: 'Brief mis à jour :',
    commits: (m: string, n: number, b: string) => `${m} : ${n} nouveau${n > 1 ? 'x' : ''} commit${n > 1 ? 's' : ''} sur ${b}`,
    sessionsHead: 'Sessions actives des coéquipiers :',
    moreMembers: (k: number) => `+${k} membres`,
    ended: (s: SessionInfo) => `session terminée : ${s.ref}`,
    ago: (min: number) => (min < 1 ? "à l'instant" : `il y a ${min} min`),
    typedOnly: "rango : cette session accepte les actions sans demander ; contexte d'équipe réduit aux champs typés.",
    summary: (people: number, sessions: number, contracts: string) =>
      `rango · ${people} coéquipier${people > 1 ? 's' : ''} · ${sessions} session${sessions > 1 ? 's' : ''} active${sessions > 1 ? 's' : ''}${contracts}`,
    newContract: (l: ContractLine) => `rango · contrat modifié : ${l.path} (${l.member}/${l.branch})`,
    noContracts: 'aucun contrat déclaré : propose-en à l’équipe (rango init)',
  },
} as const;

function statusWord(lang: Lang, l: ContractLine): string {
  const fr = { modified: 'modifié', renamed: `renommé (depuis ${l.renamedFrom ?? '?'})`, deleted: 'supprimé', untracked: 'nouveau, non suivi', binary: 'modifié (binaire)' };
  const en = { modified: 'changed', renamed: `renamed (from ${l.renamedFrom ?? '?'})`, deleted: 'deleted', untracked: 'new, untracked', binary: 'changed (binary)' };
  return (lang === 'fr' ? fr : en)[l.status];
}

function counts(l: ContractLine): string {
  if (l.status === 'binary' || l.status === 'deleted') return '';
  return ` (+${l.plus} −${l.minus})`;
}

export interface Emitted {
  rev: number;
  contracts: Record<string, string>; // ref -> state emitted
  briefVersion: number;
  sessions: Record<string, string>; // id -> state emitted
  commitRevs: Record<string, number>;
}

export function emptyEmitted(): Emitted {
  return { rev: 0, contracts: {}, briefVersion: 0, sessions: {}, commitRevs: {} };
}

export interface PackInput {
  snapshot: Snapshot;
  myWorktreeId: string;
  mySessionId: string;
  emitted: Emitted;
  mode: 'start' | 'prompt';
  budget: number;
  lang: Lang;
  typedOnly: boolean;
  defaultBranch: string;
  hubOffsetMs: number; // localNow - hubNow
  needsPull?: (l: ContractLine) => boolean | 'integrated';
  now?: Date;
}

export interface PackOutput {
  text: string;
  systemMessage: string | null;
  emitted: Emitted;
  cut: number;
}

function hhmm(iso: string, offsetMs: number): string {
  const d = new Date(new Date(iso).getTime() + offsetMs);
  return d.toTimeString().slice(0, 5);
}

function minutesAgo(iso: string, offsetMs: number, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - offsetMs - new Date(iso).getTime()) / 60000));
}

export function pack(input: PackInput): PackOutput {
  const t = T[input.lang];
  const now = input.now ?? new Date();
  const em: Emitted = structuredClone(input.emitted);
  const s = input.snapshot;
  const lines: string[] = [];
  let used = 0;
  const fits = (line: string, reserve = 0) => used + codePoints(line) + 1 + reserve <= input.budget;
  const push = (line: string) => {
    lines.push(line);
    used += codePoints(line) + 1;
  };

  const others = s.contracts.filter((c) => c.worktreeId !== input.myWorktreeId);
  const contractCandidates: { line: ContractLine; text: string; state: string }[] = [];
  for (const c of others) {
    const prev = em.contracts[c.ref];
    const stateKey = c.state;
    if (c.state === 'current') {
      if (input.mode === 'prompt' && prev === 'current') continue;
      const when = `${hhmm(c.firstSeen, input.hubOffsetMs)} (${t.ago(minutesAgo(c.firstSeen, input.hubOffsetMs, now))})`;
      contractCandidates.push({ line: c, text: shortenLine(t.contract(c, when)), state: stateKey });
    } else if (c.state === 'on-default') {
      const np = input.needsPull ? input.needsPull(c) : false;
      if (np === 'integrated') continue;
      if (input.mode === 'prompt' && prev === 'on-default') continue;
      contractCandidates.push({ line: c, text: shortenLine(t.onDefault(c, input.defaultBranch, np === true)), state: stateKey });
    } else if (c.state === 'withdrawn' || c.state === 'expired') {
      if (prev === 'current' || prev === 'on-default') {
        contractCandidates.push({ line: c, text: shortenLine(t.withdrawn(c)), state: stateKey });
      }
    }
  }
  // Most recent first.
  contractCandidates.sort((a, b) => b.line.rev - a.line.rev);

  const activeSessions = s.sessions.filter((x) => x.worktreeId !== input.myWorktreeId && x.id !== input.mySessionId && (x.state === 'working' || x.state === 'waiting'));
  const sessionLines: string[] = [];
  const endedLines: string[] = [];
  if (input.mode === 'start') {
    for (const x of activeSessions) sessionLines.push(sessionLine(x, input));
  } else {
    for (const x of s.sessions) {
      if (x.id === input.mySessionId || x.worktreeId === input.myWorktreeId) continue;
      const prev = em.sessions[x.id];
      const active = x.state === 'working' || x.state === 'waiting';
      if (active && !prev) sessionLines.push(sessionLine(x, input));
      if (!active && prev && prev !== 'ended' && x.state === 'ended') endedLines.push(t.ended(x));
    }
  }

  const reserveSessions = input.mode === 'start' && sessionLines.length > 0 ? 200 : 0;
  const reserveOverflow = 40;

  const hasAnything = contractCandidates.length > 0 || sessionLines.length > 0 || endedLines.length > 0 ||
    (s.brief && s.brief.version > em.briefVersion) || s.commits.some((c) => (em.commitRevs[`${c.member}/${c.branch}`] ?? 0) < c.rev);
  if (!hasAnything && input.mode === 'prompt') {
    em.rev = s.rev;
    return { text: '', systemMessage: null, emitted: em, cut: 0 };
  }

  push(t.label);
  let included = 0;
  let cut = 0;
  for (const cand of contractCandidates) {
    if (included < 5 && fits(cand.text, reserveSessions + reserveOverflow)) {
      push('- ' + cand.text);
      em.contracts[cand.line.ref] = cand.state;
      included++;
    } else {
      cut++;
    }
  }
  if (cut > 0) push(t.overflow(cut));

  if (!input.typedOnly && s.brief) {
    if (input.mode === 'start' && s.brief.version > 0) {
      const room = Math.min(400, input.budget - used - reserveSessions - 2);
      if (room > 40) {
        const body = sanitizeMultiline(s.brief.text);
        const shown = codePoints(body) > room ? truncate(body, room) + ' ' + t.briefMore : body;
        const quoted = `${t.briefHead}\n> ${shown.replace(/\n/g, '\n> ')}`;
        push(quoted);
        em.briefVersion = s.brief.version;
      }
    } else if (input.mode === 'prompt' && s.brief.version > em.briefVersion) {
      const body = truncate(sanitize(s.brief.text, 1000), 200);
      const line = `${t.briefUpdated} > ${body} ${t.briefMore}`;
      if (fits(line)) {
        push(line);
        em.briefVersion = s.brief.version;
      }
    }
  }

  if (input.mode === 'prompt' && !input.typedOnly) {
    for (const c of s.commits) {
      const key = `${c.member}/${c.branch}`;
      if ((em.commitRevs[key] ?? 0) >= c.rev) continue;
      const line = t.commits(c.member, c.count, c.branch);
      if (fits(line)) {
        push(line);
        em.commitRevs[key] = c.rev;
      }
    }
  }

  if (sessionLines.length > 0 || endedLines.length > 0) {
    if (input.mode === 'start' && fits(t.sessionsHead)) push(t.sessionsHead);
    let shownSessions = 0;
    for (const [i, line] of sessionLines.entries()) {
      const remaining = sessionLines.length - i - 1;
      const tail = remaining > 0 ? codePoints(t.moreMembers(remaining)) + 1 : 0;
      if (fits('- ' + line, tail)) {
        push('- ' + line);
        shownSessions++;
      } else {
        push(t.moreMembers(sessionLines.length - shownSessions));
        break;
      }
    }
    for (const line of endedLines) if (fits(line)) push(line);
  }
  for (const x of s.sessions) em.sessions[x.id] = x.state;
  if (input.mode === 'start') {
    for (const c of s.commits) em.commitRevs[`${c.member}/${c.branch}`] = c.rev;
  }
  em.rev = s.rev;

  let systemMessage: string | null = null;
  if (input.mode === 'start') {
    const people = new Set(activeSessions.map((x) => x.memberId)).size;
    const cur = others.filter((c) => c.state === 'current');
    const contractsPart = cur.length
      ? input.lang === 'fr'
        ? ` · ${cur.length} contrat${cur.length > 1 ? 's' : ''} modifié${cur.length > 1 ? 's' : ''} (${cur.slice(0, 2).map((c) => `${c.path}, ${c.member}/${c.branch}`).join(' ; ')})`
        : ` · ${cur.length} contract${cur.length > 1 ? 's' : ''} changed (${cur.slice(0, 2).map((c) => `${c.path}, ${c.member}/${c.branch}`).join('; ')})`
      : '';
    systemMessage = t.summary(people, activeSessions.length, contractsPart);
  } else {
    const fresh = contractCandidates.filter((c) => c.state === 'current' && em.contracts[c.line.ref] === 'current' && input.emitted.contracts[c.line.ref] !== 'current');
    if (fresh.length) systemMessage = fresh.map((c) => t.newContract(c.line)).join('\n');
  }
  if (input.typedOnly) systemMessage = [systemMessage, t.typedOnly].filter(Boolean).join('\n');

  return { text: lines.join('\n'), systemMessage, emitted: em, cut };
}

function shortenLine(line: string): string {
  if (codePoints(line) <= 200) return line;
  return middleEllipsis(line, 200);
}

function sessionLine(x: SessionInfo, input: PackInput): string {
  const when = hhmm(x.lastSeen, input.hubOffsetMs);
  const title = input.typedOnly ? '' : ` · ${sanitize(x.title, 60)}`;
  return truncate(`${x.ref} · ${sanitize(x.name, 40)}${title} · ${when}`, 120);
}

export function noContractsNudge(lang: Lang): string {
  return T[lang].noContracts;
}
