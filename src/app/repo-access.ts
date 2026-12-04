// Private repos: a teammate's clone needs their GitHub account on the repo. The
// host's Invite button adds it with the host's gh; the teammate's join then
// accepts GitHub's invitation for that repo, so nobody opens github.com.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { L } from './lang.ts';

const gh = (args: string[], timeout = 15_000) => new Promise<{ code: number; out: string }>((res) => {
  execFile('gh', args, { timeout, env: { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' }, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
    res({ code: err ? ((err as any).code === 'ENOENT' ? 127 : typeof (err as any).code === 'number' ? (err as any).code : 1) : 0, out: `${stdout}${stderr}`.trim() });
  });
});

export const isGithubLogin = (s: string) => /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(s);
export const githubRepo = (remote: string | null | undefined) => remote?.match(/^github\.com\/([\w.-]+\/[\w.-]+)$/)?.[1] ?? null;

export interface RepoInfo { private: boolean; admin: boolean }
const cache = new Map<string, { at: number; info: RepoInfo | null; pending?: boolean }>();

// What the panel needs, without waiting on GitHub: the cached answer, refreshed every 10 minutes.
export function peekRepo(full: string): RepoInfo | null {
  const c = cache.get(full);
  if (!c || (Date.now() - c.at > 10 * 60_000 && !c.pending)) {
    cache.set(full, { at: c?.at ?? 0, info: c?.info ?? null, pending: true });
    void gh(['api', `repos/${full}`, '--jq', '[.private, (.permissions.admin // false)] | @tsv'], 10_000).then((r) => {
      const [priv, admin] = r.out.split('\t');
      cache.set(full, { at: Date.now(), info: r.code === 0 ? { private: priv === 'true', admin: admin === 'true' } : null });
    });
  }
  return c?.info ?? null;
}

// Is there a GitHub account with this login? null: could not tell (no gh, offline).
export async function githubUserExists(login: string): Promise<boolean | null> {
  if (!isGithubLogin(login)) return false;
  const r = await gh(['api', `users/${login}`, '--jq', '.login'], 10_000);
  if (r.code === 0) return r.out.trim().toLowerCase() === login.toLowerCase();
  return /Not Found|HTTP 404/i.test(r.out) ? false : null;
}

// invited: GitHub sent the invitation; member: they already had access; failed: no admin right, unknown login, no gh.
export async function addCollaborator(full: string, login: string): Promise<'invited' | 'member' | 'failed'> {
  if (!isGithubLogin(login)) return 'failed';
  const r = await gh(['api', '-X', 'PUT', `repos/${full}/collaborators/${login}`, '-f', 'permission=push', '-i', '--silent']);
  const status = Number(r.out.match(/^HTTP\/[\d.]+ (\d{3})/m)?.[1]);
  return r.code === 0 && status === 201 ? 'invited' : r.code === 0 && status === 204 ? 'member' : 'failed';
}

// git asking gh for GitHub credentials over HTTPS (what gh auth setup-git sets globally).
export function ghCredentialHelper(): string {
  const bin = (process.env.PATH ?? '').split(delimiter).filter(Boolean).map((d) => join(d, 'gh')).find((p) => existsSync(p)) ?? 'gh';
  return `!${/\s/.test(bin) ? `'${bin}'` : bin} auth git-credential`;
}

// A repo made on this computer goes to GitHub under the account gh is logged into:
// the repo is created there and becomes origin. The push is the caller's (gh's own
// push takes the user's git protocol, SSH included, which this app may not reach).
export const isRepoName = (s: string) => /^[A-Za-z0-9._-]{1,100}$/.test(s) && s !== '.' && s !== '..';
export async function createGithubRepo(path: string, name: string, visibility: 'private' | 'public'): Promise<{ url: string; full: string }> {
  const fail = (code: string, message: string) => Object.assign(new Error(message), { code });
  if (!isRepoName(name)) throw fail('HM_BAD_NAME', L('Nom de repo invalide : lettres, chiffres, point, tiret et souligné.', 'Invalid repo name: letters, digits, dot, dash and underscore.'));
  const auth = await gh(['auth', 'status', '--hostname', 'github.com'], 10_000);
  if (auth.code === 127) throw fail('HM_GH_MISSING', L('GitHub CLI (gh) n’est pas installé : installe-le (https://cli.github.com), lance gh auth login, puis réessaie.', 'GitHub CLI (gh) is not installed: install it (https://cli.github.com), run gh auth login, then try again.'));
  if (auth.code !== 0) throw fail('HM_GH_AUTH', L('GitHub CLI n’est pas connecté : lance gh auth login dans un terminal, puis réessaie.', 'GitHub CLI is not signed in: run gh auth login in a terminal, then try again.'));
  const r = await gh(['repo', 'create', name, `--${visibility}`, '--source', path, '--remote', 'origin'], 60_000);
  if (r.code !== 0) {
    if (/already exists/i.test(r.out)) throw fail('HM_GH_NAME_TAKEN', L(`Tu as déjà un repo ${name} sur GitHub : choisis un autre nom.`, `You already have a repo ${name} on GitHub: pick another name.`));
    const why = r.out.split('\n').filter(Boolean).slice(-2).join(' ');
    throw fail('HM_GH_FAILED', L(`GitHub a refusé : ${why}`, `GitHub refused: ${why}`));
  }
  const url = r.out.match(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+/)?.[0] ?? '';
  return { url, full: url.replace('https://github.com/', '') };
}

// The join line names the repo, so pasting it is the yes: accept the invitation to that repo only.
export async function acceptRepoInvitation(full: string): Promise<boolean> {
  const r = await gh(['api', 'user/repository_invitations', '--jq', '.[] | [.id, .repository.full_name] | @tsv']);
  if (r.code !== 0) return false;
  const id = r.out.split('\n').map((l) => l.split('\t')).find(([, name]) => name?.toLowerCase() === full.toLowerCase())?.[0];
  if (!id || !/^\d+$/.test(id)) return false;
  return (await gh(['api', '-X', 'PATCH', `user/repository_invitations/${id}`, '--silent'])).code === 0;
}
