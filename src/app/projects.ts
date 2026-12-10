// Projects for the page: repos opened by link (cloned for you), clones already
// enrolled in a team, and worktrees for isolated sessions. No clone by hand.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, appendFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve, isAbsolute, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { readJson, writeJson, stateDir, loadCredentials } from '../client/local.ts';
import { git, repoInfo, remoteUrl, normaliseRemote } from '../client/git.ts';
import { acceptRepoInvitation, createGithubRepo, isRepoName, githubRepo, ghCredentialHelper } from './repo-access.ts';
import { useSshAgent, sshRefused, sshHint } from './ssh-agent.ts';
import { L } from './lang.ts';

// hidden: removed from the sidebar. Kept in the file so a team clone does not come back by itself.
export interface Project { id: string; name: string; path: string; remote: string | null; addedAt: string; hidden?: boolean }

const file = () => join(stateDir(), 'app', 'projects.json');
export const workspaceDir = () => process.env.HM_WORKSPACE ?? join(homedir(), 'rango');
// The folder as the page shows it: ~/tphub rather than /home/me/tphub.
export function workspaceLabel(): string {
  const dir = resolve(workspaceDir()), home = homedir();
  return dir === home ? '~' : dir.startsWith(home + sep) ? '~/' + dir.slice(home.length + 1).split(sep).join('/') : dir;
}

export function listProjects(): Project[] {
  const saved = readJson<Project[]>(file(), []);
  const byPath = new Map(saved.map((p) => [p.path, p]));
  // Clones enrolled in a team show up without being opened again.
  for (const m of loadCredentials().memberships) for (const root of m.roots) {
    if (!byPath.has(root) && existsSync(root)) byPath.set(root, makeProject(root));
  }
  return [...byPath.values()].filter((p) => !p.hidden && existsSync(p.path)).sort((a, b) => a.name.localeCompare(b.name));
}
const hiddenProjects = () => readJson<Project[]>(file(), []).filter((p) => p.hidden && existsSync(p.path));

// Remove a repo from the sidebar. Nothing on disk changes, and its id comes from its
// folder: opened again (any way, which saves it without the flag), its sessions are there.
export function hideProject(id: string): Project {
  const p = projectById(id);
  if (!p) throw Object.assign(new Error(L('Projet inconnu.', 'Unknown project.')), { code: 'HM_PROJECT_UNKNOWN' });
  save({ ...p, hidden: true });
  return p;
}

function makeProject(path: string): Project {
  const url = remoteUrl(path);
  return { id: 'p' + createHash('sha256').update(path).digest('hex').slice(0, 10), name: basename(path), path, remote: url ? normaliseRemote(url) : null, addedAt: new Date().toISOString() };
}

function save(p: Project) {
  const all = readJson<Project[]>(file(), []).filter((x) => x.path !== p.path);
  all.push(p);
  writeJson(file(), all);
}

export const projectById = (id: string) => listProjects().find((p) => p.id === id);

// Never a prompt: no username question from git, no "authenticity of host" question
// from ssh. A key loaded in an agent works even when the app was started without a shell.
const run = (cmd: string, args: string[], cwd: string, timeoutMs = 180_000) => new Promise<{ code: number; out: string }>((res) => {
  useSshAgent();
  execFile(cmd, args, { cwd, timeout: timeoutMs, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? 'ssh -o BatchMode=yes' }, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
    const out = `${stdout}${stderr}`.trim();
    res({ code: err ? ((err as any).code === 'ENOENT' ? 127 : typeof (err as any).code === 'number' ? (err as any).code : 1) : 0, out: err && sshRefused(out) ? `${out}\n${sshHint()}` : out });
  });
});

// What the user pasted: a GitHub URL, owner/repo, a git URL, or a local folder.
export function parseSource(input: string): { kind: 'local'; path: string } | { kind: 'remote'; url: string; name: string; gh?: string } | null {
  const s = input.trim().replace(/\/+$/, '');
  if (!s) return null;
  const expanded = s.startsWith('~/') ? join(homedir(), s.slice(2)) : s;
  if (isAbsolute(expanded) && existsSync(expanded)) return { kind: 'local', path: resolve(expanded) };
  const gh = s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/.*)?$/) ?? s.match(/^git@github\.com:([\w.-]+)\/([\w.-]+?)(?:\.git)?$/) ?? s.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (gh) return { kind: 'remote', url: `https://github.com/${gh[1]}/${gh[2]}.git`, name: gh[2], gh: `${gh[1]}/${gh[2]}` };
  if (/^(https?:\/\/|git@|ssh:\/\/)/.test(s)) return { kind: 'remote', url: s, name: basename(s).replace(/\.git$/, '') };
  return null;
}

export async function openProject(input: string, note: (line: string) => void = () => {}): Promise<Project> {
  const src = parseSource(input);
  if (!src) throw Object.assign(new Error(L('Colle un lien GitHub (https://github.com/owner/repo), owner/repo, ou le chemin d’un dossier.', 'Paste a GitHub link (https://github.com/owner/repo), owner/repo, or the path of a folder.')), { code: 'HM_BAD_SOURCE' });
  if (src.kind === 'local') {
    const info = repoInfo(src.path);
    if (!info) throw Object.assign(new Error(L(`${src.path} n’est pas un repo git.`, `${src.path} is not a git repo.`)), { code: 'HM_NOT_GIT_REPO' });
    const p = makeProject(info.toplevel); save(p); return p;
  }
  // Already opened (same remote)? Reuse it. Removed from the sidebar? It comes back.
  const want = normaliseRemote(src.url);
  const existing = listProjects().find((p) => p.remote === want);
  if (existing) return existing;
  const removed = hiddenProjects().find((p) => p.remote === want);
  if (removed) { const p = makeProject(removed.path); save(p); return p; }
  // Already cloned somewhere under your home folder? Open that copy instead of cloning again.
  const onDisk = discoverRepos().find((r) => r.remote === want);
  if (onDisk) { const p = makeProject(onDisk.path); save(p); return p; }
  mkdirSync(workspaceDir(), { recursive: true });
  let dest = join(workspaceDir(), src.name);
  for (let i = 2; existsSync(dest); i++) dest = join(workspaceDir(), `${src.name}-${i}`);
  // gh uses the account you are already logged into (private repos work); else plain git.
  const clone = async () => {
    const r = src.gh ? await run('gh', ['repo', 'clone', src.gh, dest, '--', '--quiet'], workspaceDir()) : { code: 127, out: '' };
    return r.code === 0 ? r : run('git', ['clone', '--quiet', src.url, dest], workspaceDir());
  };
  let r = await clone();
  // The host added you to the private repo: accept GitHub's invitation to it, clone again.
  if (r.code !== 0 && src.gh && await acceptRepoInvitation(src.gh)) { note(L(`invitation GitHub à ${src.gh} acceptée`, `GitHub invitation to ${src.gh} accepted`)); r = await clone(); }
  if (r.code !== 0) {
    const ssh = src.gh ? await run('git', ['clone', '--quiet', `git@github.com:${src.gh}.git`, dest], workspaceDir()) : r;
    if (ssh.code !== 0) throw await cloneError(src.gh ?? src.url, src.gh, `${r.out}\n${ssh.out}`, (r.out || ssh.out).split('\n').filter(Boolean).slice(-2).join(' '));
  }
  const p = makeProject(dest); save(p); return p;
}

// A new repo from the page: a folder in ~/rango with git, a README and a
// first commit (GitHub needs one to receive the push), opened as a project.
export async function createLocalRepo(input: string): Promise<{ project: Project; note?: string }> {
  const fail = (code: string, message: string) => Object.assign(new Error(message), { code });
  const name = input.trim().replace(/\s+/g, '-');
  if (!isRepoName(name)) throw fail('HM_BAD_NAME', L('Nom de repo invalide : lettres, chiffres, point, tiret et souligné.', 'Invalid repo name: letters, digits, dot, dash and underscore.'));
  const dest = join(workspaceDir(), name);
  const shown = dest.replace(homedir(), '~');
  if (existsSync(dest)) throw fail('HM_REPO_EXISTS', L(`${shown} existe déjà : choisis un autre nom, ou ouvre ce dossier.`, `${shown} already exists: pick another name, or open that folder.`));
  mkdirSync(dest, { recursive: true });
  const init = await run('git', ['init', '-q', '-b', 'main'], dest);
  if (init.code !== 0 && (await run('git', ['init', '-q'], dest)).code !== 0) throw fail('HM_GIT_INIT', L(`git init a échoué : ${init.out}`, `git init failed: ${init.out}`));
  writeFileSync(join(dest, 'README.md'), `# ${name}\n`);
  const commit = await run('git', ['add', 'README.md'], dest).then(() => run('git', ['commit', '-q', '-m', 'Initial commit'], dest));
  const p = makeProject(dest); save(p);
  // Git without a name: the repo is there, the first commit waits for it.
  const why = commit.out.split('\n').filter(Boolean).slice(-1)[0] ?? '';
  const note = commit.code === 0 ? undefined : /user\.(name|email)|identity|Please tell me who you are/i.test(commit.out)
    ? L('Git ne connaît pas encore ton nom : lance git config --global user.name "Ton Nom" et git config --global user.email ton@email, puis fais le premier commit.',
      'Git does not know your name yet: run git config --global user.name "Your Name" and git config --global user.email you@email, then make the first commit.')
    : L(`Premier commit pas fait : ${why}`, `First commit not made: ${why}`);
  return note ? { project: p, note } : { project: p };
}

// Publish a project that is only on this computer: a GitHub repo of the same
// name (or the one given), origin, the branch pushed. Then a team can be made.
export async function publishProject(id: string, opts: { name?: string; visibility?: 'private' | 'public' } = {}): Promise<{ project: Project; url: string }> {
  const fail = (code: string, message: string) => Object.assign(new Error(message), { code });
  const p = projectById(id);
  if (!p) throw fail('HM_PROJECT_UNKNOWN', L('projet inconnu', 'unknown project'));
  if ((await run('git', ['rev-parse', '--verify', '-q', 'HEAD'], p.path)).code !== 0) throw fail('HM_NO_COMMIT', L('Fais d’abord un premier commit : GitHub reçoit les commits, pas les fichiers seuls.', 'Make a first commit first: GitHub receives commits, not loose files.'));
  const origin = remoteUrl(p.path, 'origin');
  let full = origin ? githubRepo(normaliseRemote(origin)) : null;
  if (origin && !full) throw fail('HM_HAS_ORIGIN', L('Ce repo est déjà relié à un autre dépôt distant (origin).', 'This repo is already linked to another remote (origin).'));
  // origin on GitHub with the branch already there: published, the project just learns it.
  const pushed = full && (await run('git', ['rev-parse', '--verify', '-q', '@{u}'], p.path)).code === 0;
  if (!full) full = (await createGithubRepo(p.path, (opts.name || p.name).trim(), opts.visibility === 'public' ? 'public' : 'private')).full;
  if (!pushed) await pushToGithub(p.path, full!); // also picks up a publish cut short: repo made, push failed
  const next = makeProject(p.path); save(next);
  return { project: next, url: `https://github.com/${full}` };
}

// origin as gh set it first (SSH or HTTPS, the user's choice). If that fails (an SSH
// key behind a passphrase whose agent this app does not see), HTTPS with gh's own
// credentials, set for this repo only so the app's later pushes work the same way.
async function pushToGithub(path: string, full: string) {
  let r = await run('git', ['push', '-u', 'origin', 'HEAD'], path, 60_000);
  if (r.code === 0) return;
  const first = r.out;
  await run('git', ['remote', 'set-url', 'origin', `https://github.com/${full}.git`], path);
  await run('git', ['config', '--local', '--replace-all', 'credential.https://github.com.helper', ''], path);
  await run('git', ['config', '--local', '--add', 'credential.https://github.com.helper', ghCredentialHelper()], path);
  r = await run('git', ['push', '-u', 'origin', 'HEAD'], path, 60_000);
  if (r.code !== 0) {
    const last = (r.out || first).split('\n').filter(Boolean).slice(-2).join(' ');
    throw Object.assign(new Error(L(`Le repo GitHub ${full} est créé, mais l’envoi des commits a échoué : ${last}. Réessaie Publier.`, `The GitHub repo ${full} is created, but pushing the commits failed: ${last}. Click Publish again.`)), { code: 'HM_GH_PUSH_FAILED' });
  }
}

// Say what to do, not just git's error. GitHub answers "not found" to an account
// without access to a private repo: signed in, it is access to ask the owner for;
// not signed in, it is a login.
async function cloneError(what: string, gh: string | undefined, out: string, detail: string) {
  const fail = (message: string, code: string, next: string) => Object.assign(new Error(message), { code, next });
  const auth = /could not read Username|Authentication failed|Permission denied \(publickey\)|Host key verification failed|Repository not found|Could not resolve to a Repository|terminal prompts disabled/i.test(out);
  if (!auth) return fail(L(`Impossible de cloner ${what} : ${detail}`, `Could not clone ${what}: ${detail}`), 'HM_CLONE_FAILED', 'check the repository link, then paste the same line again');
  const me = gh ? await run('gh', ['api', 'user', '--jq', '.login'], workspaceDir(), 10_000) : null;
  const login = me?.code === 0 ? me.out.match(/^[A-Za-z0-9-]{1,39}$/)?.[0] : undefined;
  if (gh && login) {
    const owner = gh.split('/')[0];
    return fail(L(`Ton compte GitHub ${login} n’a pas accès à ${gh} : c’est un repo privé. Demande à ${owner} de t’ajouter au repo (bouton Inviter de l’app, ou https://github.com/${gh}/settings/access), puis recolle la même ligne : l’invitation GitHub est acceptée toute seule, et l’invitation d’équipe reste valable.`,
      `Your GitHub account ${login} has no access to ${gh}: it is a private repo. Ask ${owner} to add you to the repo (the app’s Invite button, or https://github.com/${gh}/settings/access), then paste the same line again: the GitHub invitation is accepted by itself, and the team invitation stays valid.`),
      'HM_REPO_NO_ACCESS', `ask ${owner} to add ${login} to ${gh}, then paste the same line again`);
  }
  return fail(L(`Impossible de cloner ${what} : cet ordinateur n’est pas connecté à GitHub. Lance gh auth login puis gh auth setup-git dans un terminal, et recolle le lien (une invitation reste valable). Détail : ${detail}`,
    `Could not clone ${what}: this computer is not signed in to GitHub. Run gh auth login then gh auth setup-git in a terminal, and paste the link again (an invitation stays valid). Detail: ${detail}`),
    'HM_CLONE_FAILED', 'gh auth login, then gh auth setup-git, then paste the same line again');
}

// An invitation names the team repo: clone it if needed, so joining is one paste.
export async function projectForRemote(remote: string, note?: (line: string) => void): Promise<Project> {
  const existing = listProjects().find((p) => p.remote === remote);
  if (existing) return existing;
  const m = remote.match(/^github\.com\/([\w.-]+)\/([\w.-]+)$/);
  return openProject(m ? `${m[1]}/${m[2]}` : `https://${remote}.git`, note);
}

// Isolated session: a worktree on a new branch, kept out of git status.
export function createWorktree(p: Project, slug: string): { path: string; branch: string } {
  const dir = join(p.path, '.hm', 'worktrees', slug);
  const branch = `hm/${slug}`;
  if (!git(p.path, ['rev-parse', '-q', '--verify', 'HEAD'], { allowFail: true })) throw Object.assign(new Error(L('Ce repo n’a encore aucun commit : un worktree part d’un commit. Fais un premier commit, puis réessaie.', 'This repo has no commit yet: a worktree starts from a commit. Make a first commit, then try again.')), { code: 'HM_NO_COMMIT' });
  git(p.path, ['worktree', 'add', '-q', '-b', branch, dir, 'HEAD'], { timeoutMs: 30_000 });
  const common = git(p.path, ['rev-parse', '--git-common-dir'])!.trim();
  const ex = join(isAbsolute(common) ? common : join(p.path, common), 'info', 'exclude');
  const cur = existsSync(ex) ? readFileSync(ex, 'utf8') : '';
  if (!cur.split('\n').includes('.hm/')) appendFileSync(ex, `${cur && !cur.endsWith('\n') ? '\n' : ''}.hm/\n`);
  return { path: dir, branch };
}

export function currentBranch(path: string) { return repoInfo(path)?.branch ?? 'HEAD'; }

// What changed in a folder (a session's, or the project's): what is not
// committed yet (diff against HEAD plus new files), and on a branch other than
// main, what its commits bring that main does not have yet (what a PR shows).
type FileChange = { path: string; status: string; plus: number; minus: number };
export interface FolderChanges { files: FileChange[]; diff: string; branch: { base: string; commits: number; files: FileChange[]; diff: string } | null }
const capDiff = (d: string) => (d.length > 400_000 ? d.slice(0, 400_000) + L('\n… (diff tronqué)', '\n… (diff truncated)') : d);
function changedFiles(path: string, range: string[]): FileChange[] {
  const status = new Map((git(path, ['diff', '--no-renames', '--name-status', ...range], { allowFail: true }) ?? '').split('\n').filter(Boolean)
    .map((l) => { const [s, ...p] = l.split('\t'); return [p.join('\t'), s[0]] as const; }));
  return (git(path, ['diff', '--no-renames', '--numstat', ...range], { allowFail: true }) ?? '').split('\n').filter(Boolean).map((l) => {
    const [a, d, ...rest] = l.split('\t'); const p = rest.join('\t');
    return { path: p, status: status.get(p) ?? 'M', plus: Number(a) || 0, minus: Number(d) || 0 };
  });
}
export function folderChanges(path: string): FolderChanges {
  const files = changedFiles(path, ['HEAD']);
  const untracked = (git(path, ['ls-files', '--others', '--exclude-standard'], { allowFail: true }) ?? '').split('\n').filter((x) => x && !x.endsWith('/') && !x.startsWith('.hm/'));
  for (const u of untracked) files.push({ path: u, status: 'A', plus: 0, minus: 0 });
  let diff = git(path, ['diff', '--no-renames', '--no-color', 'HEAD'], { allowFail: true, maxBuffer: 2 * 1024 * 1024 }) ?? '';
  for (const u of untracked.slice(0, 20)) {
    try {
      const t = readFileSync(join(path, u), 'utf8');
      if (t.length < 50_000 && !t.includes('\u0000')) diff += `diff --git a/${u} b/${u}\nnew file\n--- /dev/null\n+++ b/${u}\n${t.split('\n').map((x) => '+' + x).join('\n')}\n`;
    } catch { /* unreadable */ }
  }
  let branch: FolderChanges['branch'] = null;
  const def = defaultBranchOf(path), current = repoInfo(path)?.branch;
  const base = current && current !== def ? git(path, ['merge-base', `origin/${def}`, 'HEAD'], { allowFail: true })?.trim() : null;
  if (base) {
    const commits = countOf(path, `origin/${def}..HEAD`);
    const bfiles = commits ? changedFiles(path, [base, 'HEAD']) : [];
    if (bfiles.length) branch = { base: def, commits, files: bfiles, diff: capDiff(git(path, ['diff', '--no-renames', '--no-color', base, 'HEAD'], { allowFail: true, maxBuffer: 2 * 1024 * 1024 }) ?? '') };
  }
  return { files, diff: capDiff(diff), branch };
}

// ---------------------------------------------------------------- git view
// What a teammate wants at a glance: where my branch stands against GitHub,
// the latest commits pushed there (who, when), and three buttons in plain git
// words: Pull (this branch and main), Push, PR + merge. A branch already merged
// gets one instead: start again from main.
type Pr = { number: number; url: string; state: 'OPEN' | 'MERGED' | 'CLOSED' };
export interface GitView {
  branch: string | null; upstream: string | null; ahead: number; behind: number; dirty: number;
  defaultBranch: string; behindDefault: number; aheadDefault: number; incoming: number; fetchedAt: string | null; fetchError?: string;
  merged: { pr: number | null } | null;
  latest: { branch: string; sha: string; author: string; at: string; subject: string }[];
  log: { sha: string; author: string; at: string; subject: string }[];
  gh: boolean; pr: Pr | null;
  graph: BranchGraph;
}
// The Git panel's graph: main as a trunk (its last commits) and the branches that
// matter next to it: this folder's worktrees, local branches with work of their
// own, and branches recently pushed to GitHub (teammates').
export interface BranchGraph {
  trunk: { sha: string; author: string; at: string; subject: string }[]; // oldest first
  branches: { name: string; worktree: boolean; current: boolean; pushed: boolean; ahead: number; behind: number; dirty: number; fork: number; author: string; at: string; subject: string }[];
}
const lastFetch = new Map<string, number>();
const prSeen = new Map<string, { branch: string; pr: Pr | null }>();
const runGit = (cwd: string, args: string[], timeoutMs = 20_000) => run('git', args, cwd, timeoutMs);
const upstreamOf = (cwd: string) => git(cwd, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], { allowFail: true })?.trim() || null;
const countOf = (cwd: string, ...revs: string[]) => Number(git(cwd, ['rev-list', '--count', ...revs], { allowFail: true })?.trim() ?? 0) || 0;
const dirtyFiles = (cwd: string) => (git(cwd, ['status', '--porcelain'], { allowFail: true }) ?? '').split('\n').filter((l) => l.trim() && !l.slice(3).startsWith('.hm/')).map((l) => l.slice(3));
const dirtyOf = (cwd: string) => dirtyFiles(cwd).length;
const defaultBranchOf = (cwd: string) => {
  const sym = git(cwd, ['symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD'], { allowFail: true })?.trim();
  return sym ? sym.replace(/^origin\//, '') : (git(cwd, ['rev-parse', '-q', '--verify', 'refs/remotes/origin/main'], { allowFail: true }) ? 'main' : 'master');
};
// The pull request of this branch on GitHub, whatever its state (gh, your account).
async function prOf(cwd: string, head: string): Promise<Pr | null> {
  const r = await run('gh', ['pr', 'view', head, '--json', 'number,url,state'], cwd, 20_000);
  try { const p = JSON.parse(r.out); return r.code === 0 && p.number ? { number: p.number, url: p.url, state: p.state } : null; } catch { return null; }
}
const headOf = (cwd: string, branch: string) => upstreamOf(cwd)?.replace(/^origin\//, '') ?? branch;
const ghFound = new Map<string, boolean>(); // by PATH
const hasGh = () => {
  const path = process.env.PATH ?? '';
  if (!ghFound.has(path)) { try { execFileSync('sh', ['-c', 'command -v gh'], { stdio: 'ignore' }); ghFound.set(path, true); } catch { ghFound.set(path, false); } }
  return ghFound.get(path)!;
};
const hasRemoteRef = (cwd: string, ref: string) => !!git(cwd, ['rev-parse', '-q', '--verify', `refs/remotes/${ref}`], { allowFail: true });

// What Push would send that is this branch's own work: commits already in main
// (brought by a merge of main, or the branch merged on GitHub) are left out.
function aheadOf(cwd: string, def: string): number {
  const base = `origin/${def}`;
  return countOf(cwd, '@{u}..HEAD', ...(hasRemoteRef(cwd, base) ? ['--not', base] : []));
}

// Everything committed on this branch is in main: its tip is (merge commit,
// fast-forward), or merging it would change nothing (squash, rebase).
function inMain(cwd: string, base: string, ref = 'HEAD'): boolean {
  if (countOf(cwd, `${base}..${ref}`) === 0) return true;
  const tree = git(cwd, ['merge-tree', '--write-tree', base, ref], { allowFail: true })?.split('\n')[0].trim();
  return !!tree && tree === git(cwd, ['rev-parse', `${base}^{tree}`], { allowFail: true })?.trim();
}

// Merged: its pull request says so, or its commits are in main without being its
// ancestors (a squash), and nothing was committed since. A new branch with no
// commits of its own, or one GitHub has more of, is not.
function mergedOf(cwd: string, def: string, branch: string | null, pr: Pr | null): GitView['merged'] {
  const base = `origin/${def}`;
  if (!branch || branch === def || !hasRemoteRef(cwd, base)) return null;
  if (upstreamOf(cwd) && countOf(cwd, 'HEAD..@{u}') > 0) return null;
  const prMerged = pr?.state === 'MERGED';
  if (!prMerged && countOf(cwd, `${base}..HEAD`) === 0) return null;
  return inMain(cwd, base) ? { pr: prMerged ? pr!.number : null } : null;
}
const knownPr = (cwd: string, branch: string | null) => { const seen = prSeen.get(cwd); return seen && seen.branch === branch ? seen.pr : null; };

export async function gitView(cwd: string, opts: { fetch?: boolean } = {}): Promise<GitView> {
  let fetchError: string | undefined;
  const key = repoInfo(cwd)?.mainRoot ?? cwd;
  const info = repoInfo(cwd);
  const branch = info?.branch ?? null;
  const defaultBranch = defaultBranchOf(cwd);
  const gh = hasGh();
  if (opts.fetch && Date.now() - (lastFetch.get(key) ?? 0) > 30_000) {
    lastFetch.set(key, Date.now());
    const r = await runGit(cwd, ['fetch', '--quiet', '--prune', 'origin'], 25_000);
    if (r.code !== 0) fetchError = r.out.split('\n').filter(Boolean).slice(-1)[0] || L('git fetch a échoué', 'git fetch failed');
    if (gh && branch && branch !== defaultBranch) prSeen.set(cwd, { branch, pr: await prOf(cwd, headOf(cwd, branch)) });
  }
  const upstream = upstreamOf(cwd);
  const ahead = upstream ? aheadOf(cwd, defaultBranch) : 0;
  const behind = upstream ? countOf(cwd, 'HEAD..@{u}') : 0;
  const dirty = dirtyOf(cwd);
  const behindDefault = countOf(cwd, `HEAD..origin/${defaultBranch}`);
  const aheadDefault = countOf(cwd, `origin/${defaultBranch}..HEAD`);
  // What Pull would bring: this branch on GitHub and main, each commit once.
  const from = [...new Set([behind ? upstream : null, behindDefault ? `origin/${defaultBranch}` : null].filter((x): x is string => !!x))];
  const incoming = from.length ? countOf(cwd, '^HEAD', ...from) : 0;
  const pr = knownPr(cwd, branch);
  const merged = mergedOf(cwd, defaultBranch, branch, pr);
  const SEP = '\x1f';
  const latest = (git(cwd, ['for-each-ref', 'refs/remotes/origin', '--sort=-committerdate', '--count=8', `--format=%(refname:short)${SEP}%(objectname:short)${SEP}%(authorname)${SEP}%(committerdate:iso-strict)${SEP}%(contents:subject)`], { allowFail: true }) ?? '')
    .split('\n').filter((l) => l && !l.startsWith('origin/HEAD') && l.split(SEP)[0] !== 'origin')
    .map((l) => { const [b, sha, author, at, subject] = l.split(SEP); return { branch: b.replace(/^origin\//, ''), sha, author, at, subject }; });
  const log = (git(cwd, ['log', `origin/${defaultBranch}`, '-n', '10', `--format=%h${SEP}%an${SEP}%cI${SEP}%s`], { allowFail: true }) ?? '')
    .split('\n').filter(Boolean).map((l) => { const [sha, author, at, subject] = l.split(SEP); return { sha, author, at, subject }; });
  const fetched = lastFetch.get(key);
  return { branch, upstream, ahead, behind, dirty, defaultBranch, behindDefault, aheadDefault, incoming, fetchedAt: fetched ? new Date(fetched).toISOString() : null, fetchError, merged, latest, log, gh, pr, graph: branchGraph(cwd, defaultBranch, branch) };
}

function branchGraph(cwd: string, def: string, current: string | null): BranchGraph {
  const SEP = '\x1f';
  const base = git(cwd, ['rev-parse', '-q', '--verify', `origin/${def}`], { allowFail: true }) ? `origin/${def}` : def;
  const trunkFull = (git(cwd, ['log', base, '-n', '6', `--format=%H${SEP}%h${SEP}%an${SEP}%cI${SEP}%s`], { allowFail: true }) ?? '')
    .split('\n').filter(Boolean).map((l) => l.split(SEP)).reverse();
  const at = new Map(trunkFull.map((t, i) => [t[0], i]));
  // Candidates: worktrees of this folder, then local and pushed branches, newest first.
  const wt = new Map<string, string>(); // branch -> worktree folder
  for (const block of (git(cwd, ['worktree', 'list', '--porcelain'], { allowFail: true }) ?? '').split('\n\n')) {
    const b = block.match(/^branch refs\/heads\/(.+)$/m)?.[1];
    const path = block.match(/^worktree (.+)$/m)?.[1];
    if (b && path && b !== def) wt.set(b, path);
  }
  const refs = (pattern: string) => (git(cwd, ['for-each-ref', pattern, '--sort=-committerdate', '--count=12', `--format=%(refname:short)${SEP}%(authorname)${SEP}%(committerdate:iso-strict)${SEP}%(contents:subject)`], { allowFail: true }) ?? '')
    .split('\n').filter(Boolean).map((l) => l.split(SEP));
  const seen = new Map<string, BranchGraph['branches'][number] & { ref: string }>();
  for (const [ref, author, when, subject] of refs('refs/heads')) {
    if (ref === def) continue;
    seen.set(ref, { name: ref, ref, worktree: wt.has(ref), current: ref === current, pushed: false, ahead: 0, behind: 0, dirty: 0, fork: -1, author, at: when, subject });
  }
  for (const [ref, author, when, subject] of refs('refs/remotes/origin')) {
    const name = ref.replace(/^origin\//, '');
    if (name === def || name === 'HEAD' || ref === 'origin') continue;
    const mine = seen.get(name);
    if (mine) {
      mine.pushed = true;
      // A local copy left behind GitHub (an old checkout): show what GitHub has.
      if (!mine.worktree && !mine.current && countOf(cwd, `${mine.ref}..${ref}`) > 0) Object.assign(mine, { ref, author, at: when, subject });
    } else seen.set(name, { name, ref, worktree: false, current: false, pushed: true, ahead: 0, behind: 0, dirty: 0, fork: -1, author, at: when, subject });
  }
  const out: (BranchGraph['branches'][number] & { ref: string })[] = [];
  for (const b of seen.values()) {
    b.ahead = countOf(cwd, `${base}..${b.ref}`);
    // A worktree with nothing committed yet may still have work in progress.
    if (!b.ahead && b.worktree) b.dirty = dirtyOf(wt.get(b.name)!);
    // Merged or empty branches are noise, except the one you are on and this folder's
    // worktrees: every session shows the same worktrees, even one with nothing in it yet.
    // Merged includes a squash: its commits are not main's, but their changes are.
    if (!b.current && !b.worktree && (!b.ahead || inMain(cwd, base, b.ref))) continue;
    b.behind = countOf(cwd, `${b.ref}..${base}`);
    const mb = git(cwd, ['merge-base', base, b.ref], { allowFail: true })?.trim();
    b.fork = mb && at.has(mb) ? at.get(mb)! : -1;
    out.push(b);
  }
  out.sort((a, b) => Number(b.current) - Number(a.current) || Date.parse(b.at) - Date.parse(a.at));
  // Keep the 7 that matter most, then draw them so lines never cross: latest fork point on top.
  const shown = out.slice(0, 7).sort((a, b) => b.fork - a.fork || Date.parse(b.at) - Date.parse(a.at));
  return {
    trunk: trunkFull.map(([, sha, author, when, subject]) => ({ sha, author, at: when, subject })),
    branches: shown.map(({ ref: _ref, ...b }) => b),
  };
}

type GitResult = { ok: boolean; message: string; branch?: string }; // branch: the folder moved to it
const short = (s: string) => s.split('\n').filter(Boolean).slice(-3).join(' ');
const commits = (n: number) => `${n} commit${n > 1 ? 's' : ''}`;

// Merge a ref into the branch; on conflicts nothing is left half-done.
async function mergeIn(cwd: string, ref: string): Promise<string | null> {
  const r = await runGit(cwd, ['merge', '--no-edit', ref], 60_000);
  if (r.code === 0) return null;
  if (/would be overwritten|local changes/i.test(r.out)) return L(`Des fichiers non commités seraient écrasés en récupérant ${ref} : demande à ton agent de commiter, puis réessaie.`, `Uncommitted files would be overwritten by pulling ${ref}: ask your agent to commit, then try again.`);
  if (git(cwd, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { allowFail: true })) {
    await runGit(cwd, ['merge', '--abort']);
    return L(`Conflits avec ${ref} : rien n’a changé. Demande à ton agent de fusionner ${ref} dans ta branche et de résoudre les conflits.`, `Conflicts with ${ref}: nothing changed. Ask your agent to merge ${ref} into your branch and resolve the conflicts.`);
  }
  return short(r.out) || L(`git merge ${ref} a échoué`, `git merge ${ref} failed`);
}

// Pull: what GitHub has on this branch, then the new commits of main. Nothing is
// pushed. Never on a merged branch: merging main there only makes commits to push.
async function pullBranch(cwd: string): Promise<GitResult> {
  const branch = repoInfo(cwd)?.branch;
  if (!branch) return { ok: false, message: L('Pas de branche (HEAD détachée) : demande à ton agent de se remettre sur une branche.', 'No branch (detached HEAD): ask your agent to get back on a branch.') };
  const f = await runGit(cwd, ['fetch', '--quiet', '--prune', 'origin'], 25_000);
  if (f.code !== 0) return { ok: false, message: L(`GitHub injoignable : ${short(f.out)}`, `GitHub unreachable: ${short(f.out)}`) };
  lastFetch.set(repoInfo(cwd)?.mainRoot ?? cwd, Date.now());
  const def = defaultBranchOf(cwd), base = `origin/${def}`;
  if (mergedOf(cwd, def, branch, knownPr(cwd, branch))) return { ok: false, message: L(`Cette branche est déjà dans ${def} : repars de ${def} au lieu de la mettre à jour.`, `This branch is already in ${def}: start again from ${def} instead of updating it.`) };
  const upstream = upstreamOf(cwd);
  const done: string[] = [];
  const fromUp = upstream ? countOf(cwd, 'HEAD..@{u}') : 0;
  if (fromUp) { const e = await mergeIn(cwd, upstream!); if (e) return { ok: false, message: e }; done.push(L(`${commits(fromUp)} de ${upstream}`, `${commits(fromUp)} from ${upstream}`)); }
  const fromBase = upstream === base ? 0 : countOf(cwd, `HEAD..${base}`);
  if (fromBase) { const e = await mergeIn(cwd, base); if (e) return { ok: false, message: e }; done.push(L(`${commits(fromBase)} de ${def}`, `${commits(fromBase)} from ${def}`)); }
  return { ok: true, message: done.length ? L(`Pull : ${done.join(' et ')} récupéré${fromUp + fromBase > 1 ? 's' : ''}.`, `Pull: got ${done.join(' and ')}.`) : L('Déjà à jour.', 'Already up to date.') };
}

// Push: the branch's commits to GitHub; the first push publishes the branch,
// unless it has nothing of its own (same files as main).
async function pushBranch(cwd: string): Promise<GitResult> {
  if (!repoInfo(cwd)?.branch) return { ok: false, message: L('Pas de branche (HEAD détachée) : demande à ton agent de se remettre sur une branche.', 'No branch (detached HEAD): ask your agent to get back on a branch.') };
  const upstream = upstreamOf(cwd), def = defaultBranchOf(cwd), base = `origin/${def}`;
  const own = () => countOf(cwd, `${base}..HEAD`) > 0 && git(cwd, ['diff', '--quiet', base, 'HEAD'], { allowFail: true }) === null;
  // n: the branch's own commits (what the counter shows); main's commits it carries go up with them.
  const n = upstream ? aheadOf(cwd, def) : own() ? 1 : 0;
  if (!n && !(upstream && countOf(cwd, '@{u}..HEAD'))) return { ok: true, message: L('Rien à pousser.', 'Nothing to push.') };
  const r = await runGit(cwd, upstream ? ['push', '--quiet'] : ['push', '--quiet', '-u', 'origin', 'HEAD'], 60_000);
  if (r.code !== 0) return { ok: false, message: /rejected|fetch first|non-fast-forward/i.test(r.out) ? L('GitHub a des commits que tu n’as pas : fais Pull d’abord.', 'GitHub has commits you do not have: Pull first.') : short(r.out) };
  if (!upstream) return { ok: true, message: L('Branche publiée sur GitHub.', 'Branch published on GitHub.') };
  return { ok: true, message: n ? L(`${commits(n)} poussé${n > 1 ? 's' : ''} sur GitHub.`, `${commits(n)} pushed to GitHub.`) : L(`Branche mise à jour sur GitHub (rien de neuf : ses commits étaient déjà dans ${def}).`, `Branch updated on GitHub (nothing new: its commits were already in ${def}).`) };
}

// PR + merge: pull (stops on conflicts), push, open the pull request if there
// is none, then squash-merge it into main (gh, your GitHub account). The branch
// is kept: the session still works in it.
async function prAndMerge(cwd: string): Promise<GitResult> {
  const branch = repoInfo(cwd)?.branch;
  const def = defaultBranchOf(cwd);
  if (!branch || branch === def) return { ok: false, message: L(`Tu es sur ${def} : il n’y a pas de PR à faire.`, `You are on ${def}: there is no PR to make.`) };
  const dirty = dirtyOf(cwd);
  if (dirty) return { ok: false, message: L(`${dirty} fichier${dirty > 1 ? 's' : ''} non commité${dirty > 1 ? 's' : ''} ne serai${dirty > 1 ? 'en' : ''}t pas dans la PR : demande à ton agent de commiter, puis réessaie.`, `${dirty} uncommitted file${dirty > 1 ? 's' : ''} would not be in the PR: ask your agent to commit, then try again.`) };
  const pulled = await pullBranch(cwd);
  if (!pulled.ok) return pulled;
  if (git(cwd, ['diff', '--quiet', `origin/${def}`, 'HEAD'], { allowFail: true }) !== null) return { ok: false, message: L(`Ta branche n’apporte rien de plus que ${def}.`, `Your branch brings nothing that ${def} does not already have.`) };
  const pushed = await pushBranch(cwd);
  if (!pushed.ok) return pushed;
  const head = headOf(cwd, branch);
  let pr = await prOf(cwd, head);
  if (pr?.state !== 'OPEN') {
    const c = await run('gh', ['pr', 'create', '--fill-first', '--base', def, '--head', head], cwd, 60_000);
    if (c.code !== 0) return { ok: false, message: short(c.out) || L('gh pr create a échoué', 'gh pr create failed') };
    pr = await prOf(cwd, head);
    if (pr?.state !== 'OPEN') return { ok: false, message: L('PR créée, mais GitHub ne la montre pas encore : réessaie dans un instant.', 'PR created, but GitHub does not show it yet: try again in a moment.') };
  }
  prSeen.set(cwd, { branch, pr });
  const sha = git(cwd, ['rev-parse', 'HEAD'])!.trim();
  const m = await run('gh', ['pr', 'merge', String(pr.number), '--squash', '--match-head-commit', sha], cwd, 60_000);
  if (m.code !== 0) return { ok: false, message: L(`PR #${pr.number} ouverte, mais pas mergée : ${short(m.out)}`, `PR #${pr.number} opened, but not merged: ${short(m.out)}`) };
  prSeen.set(cwd, { branch, pr: { ...pr, state: 'MERGED' } });
  await runGit(cwd, ['fetch', '--quiet', '--prune', 'origin'], 25_000);
  return { ok: true, message: L(`PR #${pr.number} mergée dans ${def} : pour la suite, repars de ${def}.`, `PR #${pr.number} merged into ${def}: start again from ${def} for what comes next.`) };
}

// Start again from main once the branch is merged: a new branch at origin/main,
// the uncommitted files carried over. The old branch stays as it was. git
// refuses, and nothing changes, when main changed those same files.
async function restartFromMain(cwd: string): Promise<GitResult> {
  const branch = repoInfo(cwd)?.branch;
  const def = defaultBranchOf(cwd), base = `origin/${def}`;
  if (!branch) return { ok: false, message: L('Pas de branche (HEAD détachée) : demande à ton agent de se remettre sur une branche.', 'No branch (detached HEAD): ask your agent to get back on a branch.') };
  if (branch === def) return { ok: false, message: L(`Tu es déjà sur ${def}.`, `You are already on ${def}.`) };
  const f = await runGit(cwd, ['fetch', '--quiet', '--prune', 'origin'], 25_000);
  if (f.code !== 0) return { ok: false, message: L(`GitHub injoignable : ${short(f.out)}`, `GitHub unreachable: ${short(f.out)}`) };
  lastFetch.set(repoInfo(cwd)?.mainRoot ?? cwd, Date.now());
  if (!hasRemoteRef(cwd, base)) return { ok: false, message: L(`${base} introuvable : rien d’où repartir.`, `${base} not found: nothing to start again from.`) };
  if (!inMain(cwd, base)) return { ok: false, message: L(`Cette branche a des commits qui ne sont pas dans ${def} : fais PR + merge d’abord.`, `This branch has commits that are not in ${def}: do PR + merge first.`) };
  const name = nextBranch(cwd, branch);
  const dirty = dirtyOf(cwd);
  const r = await runGit(cwd, ['switch', '--quiet', '--no-track', '-c', name, base]);
  if (r.code !== 0) return { ok: false, message: /overwritten|local changes|untracked/i.test(r.out) ? L(`Des fichiers non commités ont aussi changé sur ${def} : demande à ton agent de les commiter, puis réessaie.`, `Uncommitted files also changed on ${def}: ask your agent to commit them, then try again.`) : short(r.out) };
  prSeen.delete(cwd);
  const carried = !dirty ? '' : L(`, avec ${dirty > 1 ? `tes ${dirty} fichiers non commités` : 'ton fichier non commité'}`, `, with ${dirty > 1 ? `your ${dirty} uncommitted files` : 'your uncommitted file'}`);
  return { ok: true, message: L(`Nouvelle branche ${name}, partie de ${def}${carried}.`, `New branch ${name}, started from ${def}${carried}.`), branch: name };
}
// feat → feat-2 → feat-3…, skipping names taken here or on GitHub.
function nextBranch(cwd: string, branch: string): string {
  const m = branch.match(/^(.+)-(\d{1,2})$/);
  const stem = m ? m[1] : branch;
  for (let i = m ? Number(m[2]) + 1 : 2; ; i++) {
    const name = `${stem}-${i}`;
    if (!git(cwd, ['rev-parse', '-q', '--verify', `refs/heads/${name}`], { allowFail: true }) && !hasRemoteRef(cwd, `origin/${name}`)) return name;
  }
}

export type GitActionName = 'pull' | 'push' | 'merge' | 'restart';
export async function gitAction(cwd: string, action: GitActionName): Promise<GitResult> {
  return action === 'merge' ? prAndMerge(cwd) : action === 'push' ? pushBranch(cwd) : action === 'restart' ? restartFromMain(cwd) : pullBranch(cwd);
}

// ---------------------------------------------------------------- session worktrees
// Deleting an isolated session can take its worktree along: .hm/worktrees/… only,
// never the repo folder or another tool's worktree. What it would lose is said
// first: the uncommitted files. The branch goes only when its work is already in
// main; otherwise it stays, commits and all, and only the folder goes.
export interface WorktreeLoss { path: string; branch: string | null; dirty: number; files: string[]; inMain: boolean; commits: number }
export interface WorktreeRemoval { removed: boolean; branch: string | null; branchDeleted: boolean; error?: string }

const isAppWorktree = (projectPath: string, wtPath: string) =>
  resolve(wtPath).startsWith(join(resolve(projectPath), '.hm', 'worktrees') + sep) && existsSync(wtPath);
// What "in main" is measured against: GitHub's main, or the local one in a repo never pushed.
function mainRef(cwd: string): string | null {
  const def = defaultBranchOf(cwd);
  if (hasRemoteRef(cwd, `origin/${def}`)) return `origin/${def}`;
  for (const b of new Set([def, 'main', 'master'])) if (git(cwd, ['rev-parse', '-q', '--verify', `refs/heads/${b}`], { allowFail: true })) return b;
  return null;
}

export function worktreeLoss(projectPath: string, wtPath: string): WorktreeLoss | null {
  if (!isAppWorktree(projectPath, wtPath)) return null;
  const info = repoInfo(wtPath);
  if (!info) return null;
  const files = dirtyFiles(wtPath);
  const base = mainRef(wtPath);
  const all = !!base && inMain(wtPath, base);
  return { path: wtPath, branch: info.branch, dirty: files.length, files: files.slice(0, 3), inMain: all, commits: base && !all ? countOf(wtPath, `${base}..HEAD`) : 0 };
}

export async function removeWorktree(projectPath: string, wtPath: string): Promise<WorktreeRemoval> {
  const loss = worktreeLoss(projectPath, wtPath);
  if (!loss) return { removed: false, branch: null, branchDeleted: false, error: L('ce n’est pas un worktree de l’app', 'not one of the app’s worktrees') };
  const r = await runGit(projectPath, ['worktree', 'remove', '--force', wtPath], 30_000);
  if (r.code !== 0) return { removed: false, branch: loss.branch, branchDeleted: false, error: short(r.out) || L('git worktree remove a échoué', 'git worktree remove failed') };
  const drop = loss.inMain && !!loss.branch && ![defaultBranchOf(projectPath), 'main', 'master'].includes(loss.branch);
  const branchDeleted = drop && (await runGit(projectPath, ['branch', '-D', loss.branch!])).code === 0;
  return { removed: true, branch: loss.branch, branchDeleted };
}

// ---------------------------------------------------------------- discover local repos
// Git repos under your home folder, newest activity first. Reads .git files
// directly (no git process per repo) and stops after a time budget.
export interface FoundRepo { name: string; path: string; branch: string | null; remote: string | null; activeAt: string | null; opened: boolean }
const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'target', 'vendor', 'venv', '__pycache__', 'Library', 'AppData', 'snap', 'go', 'Applications', 'Pictures', 'Music', 'Movies', 'Videos']);
let discoverCache: { at: number; repos: FoundRepo[] } | null = null;

export function discoverRepos(force = false): FoundRepo[] {
  if (!force && discoverCache && Date.now() - discoverCache.at < 60_000) return markOpened(discoverCache.repos);
  const home = homedir();
  const roots = [home, ...(process.env.HM_DISCOVER_ROOTS ?? '').split(':').filter(Boolean)];
  const found: FoundRepo[] = [];
  const deadline = Date.now() + 1500;
  const queue: { dir: string; depth: number }[] = roots.map((dir) => ({ dir, depth: 0 }));
  const seen = new Set<string>();
  while (queue.length && Date.now() < deadline && found.length < 80) {
    const { dir, depth } = queue.shift()!;
    if (seen.has(dir)) continue;
    seen.add(dir);
    let entries: import('node:fs').Dirent[];
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    if (entries.some((e) => e.name === '.git' && e.isDirectory())) { found.push(repoFacts(dir)); continue; }
    if (depth >= 4) continue;
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || SKIP.has(e.name)) continue;
      queue.push({ dir: join(dir, e.name), depth: depth + 1 });
    }
  }
  found.sort((a, b) => (b.activeAt ?? '').localeCompare(a.activeAt ?? ''));
  discoverCache = { at: Date.now(), repos: found };
  return markOpened(found);
}
function markOpened(repos: FoundRepo[]) {
  const open = new Set(listProjects().map((p) => p.path));
  // Repos removed from the sidebar are listed to open again, even where the search does not look (/mnt/c…).
  const found = new Set(repos.map((r) => r.path));
  const removed = hiddenProjects().filter((p) => !found.has(p.path)).map((p) => repoFacts(p.path));
  const all = removed.length ? [...repos, ...removed].sort((a, b) => (b.activeAt ?? '').localeCompare(a.activeAt ?? '')) : repos;
  return all.map((r) => ({ ...r, opened: open.has(r.path) }));
}
function repoFacts(dir: string): FoundRepo {
  const g = join(dir, '.git');
  let branch: string | null = null, remote: string | null = null, activeAt = 0;
  try { const head = readFileSync(join(g, 'HEAD'), 'utf8').trim(); branch = head.startsWith('ref: refs/heads/') ? head.slice(16) : head.slice(0, 7); } catch { /* unreadable */ }
  try {
    const cfg = readFileSync(join(g, 'config'), 'utf8');
    const m = cfg.match(/\[remote "origin"\][^[]*?url\s*=\s*(\S+)/);
    if (m) remote = normaliseRemote(m[1]);
  } catch { /* no config */ }
  for (const f of ['index', 'HEAD', 'FETCH_HEAD', 'ORIG_HEAD', 'logs/HEAD']) { try { activeAt = Math.max(activeAt, statSync(join(g, f)).mtimeMs); } catch { /* absent */ } }
  return { name: basename(dir), path: dir, branch, remote, activeAt: activeAt ? new Date(activeAt).toISOString() : null, opened: false };
}

// ---------------------------------------------------------------- native folder picker
// Windows (WSL): the modern Explorer folder dialog, WSL folders included
// (\\wsl.localhost\<distro>\home\…), converted back with wslpath. macOS: Finder.
// Linux: zenity or kdialog. Resolves null when cancelled.
const PICKER_CS = String.raw`
using System; using System.Runtime.InteropServices;
public static class HmFolderPicker {
  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class FileOpenDialogRCW {}
  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IFileDialog {
    [PreserveSig] int Show(IntPtr parent);
    void SetFileTypes(uint c, IntPtr f); void SetFileTypeIndex(uint i); void GetFileTypeIndex(out uint i);
    void Advise(IntPtr p, out uint c); void Unadvise(uint c);
    void SetOptions(uint fos); void GetOptions(out uint fos);
    void SetDefaultFolder(IShellItem psi); void SetFolder(IShellItem psi); void GetFolder(out IShellItem psi); void GetCurrentSelection(out IShellItem psi);
    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n); void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string n);
    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t); void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string l); void GetResult(out IShellItem psi);
    void AddPlace(IShellItem psi, int a); void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string e);
    void Close(int hr); void SetClientGuid(ref Guid g); void ClearClientData(); void SetFilter(IntPtr f);
  }
  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItem {
    void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv); void GetParent(out IShellItem psi);
    void GetDisplayName(uint sigdn, [MarshalAs(UnmanagedType.LPWStr)] out string name);
    void GetAttributes(uint mask, out uint attrs); void Compare(IShellItem psi, uint hint, out int order);
  }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr pbc, ref Guid riid, out IShellItem item);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  public static string Pick(string title, string ok, string start) {
    IFileDialog d = (IFileDialog)new FileOpenDialogRCW();
    uint o; d.GetOptions(out o); d.SetOptions(o | 0x20 | 0x40);
    d.SetTitle(title); d.SetOkButtonLabel(ok);
    if (!String.IsNullOrEmpty(start)) { try { Guid g = typeof(IShellItem).GUID; IShellItem si; SHCreateItemFromParsingName(start, IntPtr.Zero, ref g, out si); d.SetFolder(si); } catch {} }
    if (d.Show(GetForegroundWindow()) != 0) return null;
    IShellItem r; d.GetResult(out r); string p; r.GetDisplayName(0x80058000, out p); return p;
  }
}`;

export async function pickFolder(title = L('Ouvrir un repo', 'Open a repo'), ok = L('Ouvrir', 'Open')): Promise<string | null> {
  let wsl = false;
  try { wsl = readFileSync('/proc/sys/kernel/osrelease', 'utf8').toLowerCase().includes('microsoft'); } catch { /* not linux */ }
  if (wsl) {
    const distro = process.env.WSL_DISTRO_NAME ?? 'Ubuntu';
    const start = `\\\\wsl.localhost\\${distro}${homedir().replace(/\//g, '\\')}`;
    const ps = `[Console]::OutputEncoding = [Text.Encoding]::UTF8; Add-Type -TypeDefinition @'\n${PICKER_CS}\n'@; $p = [HmFolderPicker]::Pick('${title.replace(/'/g, "''")}', '${ok.replace(/'/g, "''")}', '${start.replace(/'/g, "''")}'); if ($p) { [Console]::Out.Write($p) }`;
    const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', ps], '/mnt/c', 600_000);
    const win = r.out.trim().split('\n').pop()?.trim();
    if (r.code !== 0 || !win || /^(Add-Type|At line|Exception)/.test(win)) return null;
    const conv = await run('wslpath', ['-u', win], '/', 10_000);
    return conv.code === 0 ? conv.out.trim() : null;
  }
  if (process.platform === 'darwin') {
    const r = await run('osascript', ['-e', `POSIX path of (choose folder with prompt "${title.replace(/"/g, '')}")`], homedir(), 600_000);
    return r.code === 0 ? r.out.trim().replace(/\/$/, '') : null;
  }
  for (const [cmd, args] of [['zenity', ['--file-selection', '--directory', `--title=${title}`]], ['kdialog', ['--getexistingdirectory', homedir(), '--title', title]]] as const) {
    const r = await run(cmd, [...args], homedir(), 600_000);
    if (r.code === 127) continue;
    return r.code === 0 && r.out.trim() ? r.out.trim() : null;
  }
  throw Object.assign(new Error(L('Aucun sélecteur de dossier disponible ici : colle le chemin du dossier à la place.', 'No folder picker available here: paste the folder path instead.')), { code: 'HM_NO_PICKER' });
}
