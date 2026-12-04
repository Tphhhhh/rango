// Read-only git access and the card builder. Every command runs with
// GIT_OPTIONAL_LOCKS=0 (never takes index.lock under the agent's feet) and -z
// wherever the output is parsed.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { contractMatcher } from '../shared/contracts.ts';
import type { ContractMatcher } from '../shared/contracts.ts';
import { redact, isEnvFile } from '../shared/redact.ts';
import type { CardContract, CardPayload, ContractStatus } from '../shared/types.ts';

const GIT_ENV = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' };
const DIFF_DISPLAY_MAX = 3 * 1024;
const UNTRACKED_MAX = 1024 * 1024;

export class GitError extends Error {}

export function git(cwd: string, args: string[], opts: { timeoutMs?: number; allowFail?: boolean; maxBuffer?: number } = {}): string | null {
  try {
    return execFileSync('git', args, {
      cwd, env: GIT_ENV, encoding: 'utf8', timeout: opts.timeoutMs ?? 4000, maxBuffer: opts.maxBuffer ?? 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (e: any) {
    if (opts.allowFail) return null;
    throw new GitError(`git ${args[0]} failed: ${(e?.stderr ?? e?.message ?? '').toString().trim().split('\n')[0]}`);
  }
}

export interface RepoInfo {
  toplevel: string;
  mainRoot: string; // root of the main clone (differs from toplevel in a linked worktree)
  gitDir: string;
  branch: string | null; // null when HEAD is detached
  head: string | null; // null on an unborn branch
}

export function repoInfo(cwd: string): RepoInfo | null {
  const out = git(cwd, ['rev-parse', '--show-toplevel', '--absolute-git-dir', '--git-common-dir'], { allowFail: true, timeoutMs: 1500 });
  if (!out) return null;
  const [toplevel, gitDir, commonRaw] = out.trim().split('\n');
  const common = isAbsolute(commonRaw) ? commonRaw : resolve(toplevel, commonRaw);
  const mainRoot = common.endsWith('/.git') ? common.slice(0, -5) : toplevel;
  const branch = git(toplevel, ['symbolic-ref', '-q', '--short', 'HEAD'], { allowFail: true })?.trim() || null;
  const head = git(toplevel, ['rev-parse', '-q', '--verify', 'HEAD'], { allowFail: true })?.trim() || null;
  return { toplevel, mainRoot, gitDir, branch, head };
}

// owner/repo form: scheme, user, trailing .git and host case ignored.
export function normaliseRemote(url: string): string {
  let u = url.trim();
  const scp = u.match(/^(?:[^@/]+@)?([^:/]+):(?!\/)(.+)$/); // git@github.com:owner/repo.git
  if (scp && !u.includes('://')) u = `ssh://${scp[1]}/${scp[2]}`;
  try {
    const p = new URL(u);
    const path = p.pathname.replace(/^\/+/, '').replace(/\/+$/, '').replace(/\.git$/, '');
    if (p.protocol === 'file:') return `file:${path}`;
    return `${p.hostname.toLowerCase()}/${path}`;
  } catch {
    return u.replace(/\.git$/, '');
  }
}

export function remoteUrl(cwd: string, remote = 'origin'): string | null {
  return git(cwd, ['remote', 'get-url', remote], { allowFail: true })?.trim() || null;
}

export function resolveDefaultBranch(cwd: string, remote = 'origin', configured?: string): string | null {
  if (configured) return configured;
  const sym = git(cwd, ['symbolic-ref', '-q', '--short', `refs/remotes/${remote}/HEAD`], { allowFail: true })?.trim();
  if (sym) return sym.replace(`${remote}/`, '');
  for (const b of ['main', 'master']) {
    if (git(cwd, ['rev-parse', '-q', '--verify', `refs/remotes/${remote}/${b}`], { allowFail: true })) return b;
  }
  return null;
}

function readRegularFile(path: string, max = UNTRACKED_MAX): string | null {
  try {
    const st = lstatSync(path);
    if (!st.isFile() || st.size > max) return null; // never follow symlinks
    return readFileSync(path, 'utf8');
  } catch { return null; }
}

export function contractLists(toplevel: string, defaultBranch: string | null, remote = 'origin') {
  const local = readRegularFile(join(toplevel, '.harness', 'contracts'), 64 * 1024);
  const onDefault = defaultBranch ? git(toplevel, ['show', `refs/remotes/${remote}/${defaultBranch}:.harness/contracts`], { allowFail: true }) : null;
  return { local, onDefault, matcher: contractMatcher(local, onDefault) };
}

interface Change { path: string; status: ContractStatus; renamedFrom?: string; untracked: boolean }

function parseNameStatus(z: string): Change[] {
  const parts = z.split('\0');
  const out: Change[] = [];
  for (let i = 0; i < parts.length && parts[i]; ) {
    const code = parts[i++];
    if (code.startsWith('R') || code.startsWith('C')) {
      const from = parts[i++];
      const to = parts[i++];
      out.push({ path: to, status: code.startsWith('R') ? 'renamed' : 'modified', renamedFrom: from, untracked: false });
    } else {
      const p = parts[i++];
      out.push({ path: p, status: code === 'D' ? 'deleted' : 'modified', untracked: false });
    }
  }
  return out;
}

function countDiff(diff: string) {
  let plus = 0, minus = 0, binary = false;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) plus++;
    else if (line.startsWith('-')) minus++;
    else if (/^Binary files .* differ$/.test(line) || line.startsWith('GIT binary patch')) binary = true;
  }
  return { plus, minus, binary };
}

function untrackedDiff(path: string, text: string) {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return `diff --git a/${path} b/${path}\nnew file\n--- /dev/null\n+++ b/${path}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => '+' + l).join('\n')}\n`;
}

function looksBinary(text: string) { return text.includes('\u0000'); }

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export interface BuildInput {
  cwd: string;
  sessionId: string;
  worktreeId: string;
  obs: number;
  defaultBranch: string;
  remote?: string;
  prevHead?: string | null;
  check?: { branch: string; path: string; commit: string | null }[];
  lang?: 'en' | 'fr';
  allow?: RegExp[];
}

export interface BuildResult { card: CardPayload & { landed: { branch: string; path: string }[] }; hits: { path: string; rule: string; count: number }[]; matcher: ContractMatcher }

export function buildCard(inp: BuildInput): BuildResult {
  const remote = inp.remote ?? 'origin';
  const snapshotAt = new Date().toISOString();
  const info = repoInfo(inp.cwd);
  if (!info) throw new GitError('not a git repository');
  const top = info.toplevel;
  const reasons: string[] = [];
  if (existsSync(join(info.gitDir, 'rebase-merge')) || existsSync(join(info.gitDir, 'rebase-apply'))) reasons.push('rebase in progress');
  if (existsSync(join(info.gitDir, 'MERGE_HEAD'))) reasons.push('merge in progress');
  const defRef = `refs/remotes/${remote}/${inp.defaultBranch}`;
  const { matcher } = contractLists(top, inp.defaultBranch, remote);
  let mb: string | null = null;
  if (info.head) {
    mb = git(top, ['merge-base', 'HEAD', defRef], { allowFail: true })?.trim() || null;
    if (!mb) reasons.push(git(top, ['rev-parse', '-q', '--verify', defRef], { allowFail: true }) ? 'no merge-base (shallow clone?)' : `${remote}/${inp.defaultBranch} not found`);
  } else {
    reasons.push('no commit yet');
  }
  const base = mb ?? (info.head ? 'HEAD' : null);

  // Tracked changes against the merge-base (working tree, so uncommitted included), then untracked files.
  const changes: Change[] = base ? parseNameStatus(git(top, ['diff', '--name-status', '-M', '-z', base]) ?? '') : [];
  // A trailing slash is a nested repository or linked worktree (e.g. .claude/worktrees/x/): not a change of this tree.
  const untracked = (git(top, ['ls-files', '--others', '--exclude-standard', '-z']) ?? '').split('\0').filter((p) => p && !p.endsWith('/'));
  for (const p of untracked) changes.push({ path: p, status: 'untracked', untracked: true });

  const files = changes.map((c) => c.path);
  const hits: BuildResult['hits'] = [];
  let redactionFailed = false;
  const contracts: CardContract[] = [];
  for (const ch of changes) {
    if (!(matcher.matches(ch.path) || (ch.renamedFrom && matcher.matches(ch.renamedFrom)))) continue;
    if (contracts.length >= 50) { reasons.push('more than 50 contract paths'); break; }
    let raw: string | null;
    if (ch.untracked) {
      const text = readRegularFile(join(top, ch.path));
      raw = text == null ? null : looksBinary(text) ? `Binary files /dev/null and b/${ch.path} differ\n` : untrackedDiff(ch.path, text);
      if (raw == null) { reasons.push(`unreadable or over 1 MB: ${ch.path}`); }
    } else {
      const paths = ch.renamedFrom ? [ch.renamedFrom, ch.path] : [ch.path];
      raw = git(top, ['diff', '-M', '--no-color', '--no-ext-diff', base!, '--', ...paths], { allowFail: true });
      if (raw == null) reasons.push(`git diff failed: ${ch.path}`);
    }
    let diff = '';
    try {
      if (raw != null) {
        if (isEnvFile(ch.path)) diff = `(env or key file: content not shared)\n`;
        else {
          const r = redact(raw, { allow: inp.allow });
          diff = r.text;
          for (const h of r.hits) hits.push({ path: ch.path, ...h });
        }
      }
    } catch {
      redactionFailed = true;
    }
    const { plus, minus, binary } = countDiff(raw ?? '');
    const committed = !ch.untracked && mb ? git(top, ['log', '-1', '--format=%H', `${mb}..HEAD`, '--', ch.path], { allowFail: true })?.trim() || undefined : undefined;
    const dirty = ch.untracked || (info.head ? (git(top, ['diff', '--quiet', 'HEAD', '--', ch.path], { allowFail: true }) === null) : true);
    const truncated = Buffer.byteLength(diff) > DIFF_DISPLAY_MAX;
    contracts.push({
      path: ch.path,
      status: binary ? 'binary' : ch.status,
      renamedFrom: ch.renamedFrom,
      plus, minus,
      diffHash: sha(diff || `${ch.status}:${ch.path}`),
      diff: redactionFailed ? null : truncated ? Buffer.from(diff).subarray(0, DIFF_DISPLAY_MAX).toString('utf8').replace(/�$/, '') : diff,
      truncated,
      commit: committed,
      uncommitted: dirty,
    });
  }

  // Commits since the previous card; a previous HEAD that is no longer an ancestor means a rewrite.
  let commits: { sha: string; subject: string }[] = [];
  let rewritten = false;
  if (inp.prevHead && info.head && inp.prevHead !== info.head) {
    const anc = git(top, ['merge-base', '--is-ancestor', inp.prevHead, info.head], { allowFail: true });
    if (anc === null) rewritten = true;
    else {
      const log = git(top, ['log', '-z', '--format=%H%x1f%s', '-n', '20', `${inp.prevHead}..${info.head}`], { allowFail: true }) ?? '';
      commits = log.split('\0').filter(Boolean).map((l) => { const [s, subject] = l.split('\x1f'); return { sha: s.trim(), subject: subject ?? '' }; });
    }
  }

  // Author check (condition 2): a committed line whose blob on origin/<default> equals its commit's blob has landed.
  const landed: { branch: string; path: string }[] = [];
  for (const c of inp.check ?? []) {
    if (!c.commit) continue;
    const a = git(top, ['rev-parse', '-q', '--verify', `${defRef}:${c.path}`], { allowFail: true })?.trim() ?? '';
    const b = git(top, ['rev-parse', '-q', '--verify', `${c.commit}:${c.path}`], { allowFail: true })?.trim() ?? '';
    if (a === b && git(top, ['cat-file', '-e', c.commit], { allowFail: true }) !== null) landed.push({ branch: c.branch, path: c.path });
  }

  // Title without an LLM, first rule that applies: contract changed, last commit subject, uncommitted files, nothing.
  const fr = inp.lang === 'fr';
  const lastSubject = mb && info.head ? git(top, ['log', '-1', '--format=%s', `${mb}..HEAD`], { allowFail: true })?.trim().slice(0, 72) : '';
  const shown = files.slice(0, 2).join(', ') + (files.length > 2 ? `, +${files.length - 2}` : '');
  const title = contracts.length ? `${fr ? 'contrat modifié' : 'contract changed'} : ${contracts[0].path}`.replace(' :', fr ? ' :' : ':')
    : lastSubject
    || (files.length ? (fr ? `${files.length} fichier${files.length > 1 ? 's' : ''} modifié${files.length > 1 ? 's' : ''} (non commités) : ${shown}` : `${files.length} file${files.length > 1 ? 's' : ''} changed (uncommitted): ${shown}`)
      : fr ? 'aucun changement' : 'no changes');

  const card: BuildResult['card'] = {
    sessionId: inp.sessionId,
    worktreeId: inp.worktreeId,
    obs: inp.obs,
    branch: info.branch ?? (fr ? 'HEAD détachée' : 'detached HEAD'),
    head: info.head ?? '',
    snapshotAt,
    complete: reasons.length === 0 && !redactionFailed,
    incompleteReason: reasons.length ? reasons.join('; ') : undefined,
    redactionFailed: redactionFailed || undefined,
    title,
    base: mb ?? undefined,
    ahead: mb && info.head ? Number(git(top, ['rev-list', '--count', `${mb}..HEAD`], { allowFail: true })?.trim() || 0) : undefined,
    filesChanged: files.slice(0, 200),
    filesMore: Math.max(0, files.length - 200),
    commits,
    rewritten,
    contractListHash: matcher.listHash,
    contracts: redactionFailed ? contracts.map((c) => ({ ...c, diff: null })) : contracts,
    landed,
  };
  return { card, hits, matcher };
}

// Reader side: does my HEAD already contain this on-default change?
// 'integrated': my HEAD has the same blob as the line's commit; true: the commit
// is not even fetched here (pull needed); false: fetched but not merged yet.
export function integrationState(cwd: string, path: string, commit: string | undefined): boolean | 'integrated' {
  if (!commit || git(cwd, ['cat-file', '-e', `${commit}^{commit}`], { allowFail: true }) === null) return true;
  const mine = git(cwd, ['rev-parse', '-q', '--verify', `HEAD:${path}`], { allowFail: true })?.trim() ?? '';
  const theirs = git(cwd, ['rev-parse', '-q', '--verify', `${commit}:${path}`], { allowFail: true })?.trim() ?? '';
  return mine === theirs ? 'integrated' : false;
}
