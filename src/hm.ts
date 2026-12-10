// rango (or hm, its short name): the command line. Exit codes: 0 ok, 2 invalid usage or
// missing consent, 75 temporary failure (retry), 1 otherwise. Errors go to stderr.
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, cpSync, chmodSync, readlinkSync, symlinkSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash } from 'node:crypto';
import { VERSION } from './shared/version.ts';
import { decodeInvite, encodeInvite } from './shared/invite.ts';
import { looksLikeContract } from './shared/contracts.ts';
import { sanitize, sanitizeMultiline } from './shared/sanitize.ts';
import type { Snapshot } from './shared/types.ts';
import { dataDir, loadCredentials, pausedFile, stateDir, upsertMembership, removeMembership } from './client/local.ts';
import type { Membership } from './client/local.ts';
import { call, fetchPinnedCert, target, hubUrlFor, HmError, breakerOpen, PERMANENT } from './client/transport.ts';
import { bestLanAddress } from './shared/net.ts';
import { addHmBinToPath, ghLoggedIn, ghLogin, ghPath, installGh } from './client/github-login.ts';
import { setAppLang } from './app/lang.ts';
import { buildCard, contractLists, git, normaliseRemote, remoteUrl, repoInfo, resolveDefaultBranch } from './client/git.ts';
import { isPaused, loadWorktree, newSession, resolveCtx } from './client/core.ts';
import type { Ctx } from './client/core.ts';
import { runHook, readStdin, sessionStart } from './client/hooks.ts';
import type { HookEvent } from './client/hooks.ts';
import { runBuilder } from './client/builder.ts';
import { countInstall } from './client/count.ts';
import { installClaudeHooks, installClaudeHooksUser, installClaudeMcp, installCodexMcp, removeClaudeHooks, removeClaudeHooksUser, claudeHooksStatus, hookEntries } from './client/clients.ts';
import type { ClientResult } from './client/clients.ts';
import type { Exposed } from './client/funnel.ts';

const LAUNCHER = process.env.HM_LAUNCHER ?? resolve(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'hm');

class CliError extends Error {
  code: string; exit: number; next?: string;
  constructor(code: string, message: string, opts: { exit?: number; next?: string } = {}) { super(message); this.code = code; this.exit = opts.exit ?? 1; this.next = opts.next; }
}

const { values: opt, positionals: pos } = parseArgs({
  allowPositionals: true,
  strict: false,
  options: {
    dev: { type: 'boolean' }, port: { type: 'string' }, dir: { type: 'string' }, team: { type: 'string' }, advertise: { type: 'string' }, bind: { type: 'string' }, via: { type: 'string' },
    yes: { type: 'boolean' }, 'no-clients': { type: 'boolean' }, 'invite-stdin': { type: 'boolean' }, remote: { type: 'string' }, 'print-config': { type: 'boolean' }, rejoin: { type: 'boolean' },
    ttl: { type: 'string' }, scope: { type: 'string' }, json: { type: 'boolean' }, list: { type: 'boolean' }, select: { type: 'string' }, add: { type: 'string' },
    session: { type: 'string' }, state: { type: 'string' }, agent: { type: 'string' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
    lang: { type: 'string' }, verbose: { type: 'boolean' }, demo: { type: 'boolean' }, 'no-browser': { type: 'boolean' }, serve: { type: 'boolean' }, shortcut: { type: 'boolean' }, foreground: { type: 'boolean' }, restart: { type: 'boolean' }, 'no-app': { type: 'boolean' }, 'no-setup': { type: 'boolean' },
    host: { type: 'string' }, 'remote-control': { type: 'boolean' },
  },
});

// A closed pipe (rango status | head) is a normal end, not a crash.
process.stdout.on('error', (e: any) => { if (e?.code === 'EPIPE') process.exit(0); throw e; });
const out = (s = '') => process.stdout.write(s + '\n');
const err = (s: string) => process.stderr.write(s + '\n');

function ctxHere(requireActive = true): Ctx {
  const r = resolveCtx(process.cwd(), { requireActive });
  if ('error' in r) throw new CliError(r.error.code, r.error.message, { exit: 1, next: r.error.code === 'HM_NOT_TEAM_REPO' ? 'cd into your team clone, or run rango join <invitation> there' : 'rango join <invitation> --yes' });
  return r;
}

function parseTtl(s: string | undefined): number {
  if (!s) return 7200;
  const m = s.match(/^(\d+)\s*([smhd]?)$/);
  if (!m) throw new CliError('HM_BAD_USAGE', `bad --ttl ${s} (examples: 30m, 2h, 24h)`, { exit: 2 });
  return Number(m[1]) * ({ s: 1, m: 60, h: 3600, d: 86400, '': 3600 } as Record<string, number>)[m[2]];
}

async function confirm(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return /^(y|yes|o|oui)$/i.test((await rl.question(question)).trim()); } finally { rl.close(); }
}
// Yes unless they say no (Enter goes on).
async function confirmYes(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return !/^(n|no|non)$/i.test((await rl.question(question)).trim()); } finally { rl.close(); }
}

// The line a teammate pastes: works without Node.js (the script installs it), then
// joins. The script comes from this version's npm package, so it cannot change under them.
const joinScriptUrl = () => `https://cdn.jsdelivr.net/npm/rango-app@${VERSION}/scripts/rango.sh`;
const joinLine = (inv: string) => `curl -fsSL ${joinScriptUrl()} | sh -s -- ${inv}`;

// What rango needs besides Node.js (git, an agent signed in, GitHub CLI), checked
// from a terminal and installed after one question (client/setup.ts).
const cliFr = () => String(opt.lang ?? process.env.LANG ?? '').toLowerCase().startsWith('fr');
const interactive = () => !!process.stdin.isTTY && !!process.stdout.isTTY;
const setupIo = () => ({ fr: cliFr(), ask: confirmYes, out, err });

const HELP = `rango ${VERSION} (or hm, for short): shared team context for coding agents (Claude Code, Codex)

Host:    rango hub [--dev] [--port N] [--team NAME]     start the hub (prints the host's join command)
         rango invite <name> [--ttl 2h] [--via funnel]   one-line join command for a teammate (--via funnel: from anywhere, through Tailscale Funnel)
         rango member list|revoke <name>
Member:  rango join <invitation> [--yes] [--no-clients] [--scope user|local] [--remote origin]
         rango init [--list] [--select 1,3] [--add <pattern>] [--yes]   declare .harness/contracts
         rango brief set <file|-> | rango brief show
         rango status [--json] | rango doctor [--json] | rango whoami
         rango card preview | rango card publish | rango pause | rango resume
         rango setup                                              check git, python3, Claude Code or Codex, GitHub CLI; install what is missing
         rango app [--shortcut|--restart|--no-setup]              the app in its own window (desktop shortcut); checks the tools first
         rango open [--demo] [--port N] [--no-browser]           the app in a browser tab
         rango open --serve [--host NAME] [--remote-control]      on a server: also answer to NAME (behind tailscale serve),
                                                                  and share conversations with the Claude app (Remote Control)
Agents:  rango hook <session-start|user-prompt-submit|stop|session-end>   (called by Claude Code)
         rango mcp                                        (stdio MCP bridge, Claude Code and Codex)
         rango session start                              (Codex fallback: register and print context)

Example: rango join hm1.eyJ1Ijoi… --yes`;

async function main(): Promise<number> {
  const [cmd, sub, ...rest] = pos;
  addHmBinToPath(); // gh installed by a join
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 18)) {
    if (cmd === 'hook') return 0; // never disturb an agent session
    throw new CliError('HM_NODE_TOO_OLD', `rango needs Node.js 22.18 or later (this is ${process.versions.node})`, { next: 'install a current Node.js (https://nodejs.org or nvm install 22), then rerun the same command' });
  }
  if (opt.version) { out(VERSION); return 0; }
  if (!cmd || opt.help && !cmd) { out(HELP); return cmd ? 0 : 2; }
  if (cmd !== 'hook' && cmd !== 'mcp') countInstall();
  switch (cmd) {
    case 'hook': {
      setTimeout(() => process.exit(0), Number(process.env.HM_HOOK_TIMEOUT_MS ?? 1500)).unref();
      const ev = sub as HookEvent;
      if (!['session-start', 'user-prompt-submit', 'stop', 'session-end'].includes(ev)) return 0;
      await runHook(ev);
      return 0;
    }
    case 'hub': return hub();
    case 'join': return joinCmd(sub);
    case 'invite': return invite(sub);
    case 'member': return member(sub, rest[0]);
    case 'init': return init();
    case 'brief': return brief(sub, rest[0]);
    case 'status': return status();
    case 'doctor': return doctor();
    case 'whoami': { const c = ctxHere(false); const w = await call(target(c.m), 'GET', '/v1/whoami'); out(opt.json ? JSON.stringify(w) : `${w.name}${w.isHost ? ' (host)' : ''} · team ${w.team?.name} · hub ${hubUrlFor(c.m)}`); return 0; }
    case 'card': return card(sub);
    case 'preview': return card('preview');
    case 'session': return session(sub);
    case 'mcp': { const { runMcp } = await import('./client/mcp.ts'); await runMcp(); return -1; }
    case 'pause': { const c = ctxHere(); mkdirSync(dirname(pausedFile(c.m)), { recursive: true }); writeFileSync(pausedFile(c.m), new Date().toISOString()); out('sharing paused: no card leaves this laptop until rango resume'); return 0; }
    case 'resume': { const c = ctxHere(); rmSync(pausedFile(c.m), { force: true }); out('sharing resumed'); return 0; }
    case 'uninstall': return uninstall();
    case 'open': return openCmd();
    case 'app': return appCmd();
    case 'setup': return setupCmd();
    default: throw new CliError('HM_BAD_USAGE', `unknown command ${cmd}`, { exit: 2, next: 'rango --help' });
  }
}

// ---------------------------------------------------------------- hub
async function hub(): Promise<number> {
  const { startHub } = await import('./hub/main.ts');
  const h = await startHub({ dev: !!opt.dev, port: opt.port ? Number(opt.port) : undefined, dataDir: opt.dir as string | undefined, teamName: opt.team as string | undefined, advertise: opt.advertise as string | undefined, bind: opt.bind as string | undefined });
  const stop = async () => { await h.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  return -1; // keep running
}

// ---------------------------------------------------------------- join
async function joinCmd(arg: string | undefined): Promise<number> {
  // Messages shared with the app (clone, GitHub CLI install) follow this terminal's language.
  setAppLang(String(opt.lang ?? process.env.LANG ?? '').toLowerCase().startsWith('fr') ? 'fr' : 'en');
  const raw = opt['invite-stdin'] ? (await readStdin(5000)).trim() : arg;
  if (!raw) throw new CliError('HM_BAD_USAGE', 'missing invitation', { exit: 2, next: 'rango join <invitation> (the line the host sent you)' });
  let inv;
  try { inv = decodeInvite(raw); } catch (e: any) { throw new CliError('HM_INVITE_INVALID', e.message.replace(/^HM_INVITE_INVALID: /, ''), { exit: 2, next: 'copy the whole line from the host' }); }
  let info = repoInfo(process.cwd());
  const remoteName = (opt.remote as string) ?? 'origin';
  // git first: the clone needs it (python3 comes along, for the built-in terminal).
  if (interactive()) { const { setup } = await import('./client/setup.ts'); await setup(['system'], setupIo(), { remember: true }); }
  // GitHub, asked for explicitly in a terminal: the team repo comes from there (a
  // private one needs your account) and your work goes back there.
  if (inv.r?.startsWith('github.com/') && process.stdin.isTTY && process.stdout.isTTY && !ghLoggedIn()) await connectGithub(inv.r);
  // Pasted anywhere in a terminal: the invitation names the team repo, so use your
  // clone of it (found under your home folder) or clone it, then join there.
  const here = info ? remoteUrl(info.toplevel, remoteName) : null;
  if (inv.r && (!info || !here || normaliseRemote(here) !== inv.r)) {
    out(`rango: ${inv.r}…`);
    const { projectForRemote } = await import('./app/projects.ts');
    let p;
    try { p = await projectForRemote(inv.r, (l) => out(`rango: ${l}`)); } catch (e: any) { throw new CliError(e.code === 'HM_REPO_NO_ACCESS' ? e.code : 'HM_CLONE_FAILED', e.message, { next: e.next ?? 'gh auth login, then gh auth setup-git, then paste the same line again' }); }
    process.chdir(p.path);
    info = repoInfo(p.path);
    out(`rango: ${p.path.replace(homedir(), '~')}`);
  }
  if (!info) throw new CliError('HM_NOT_GIT_REPO', `${process.cwd()} is not a git repository`, { exit: 2, next: 'cd into your clone of the team repo, then run the same command' });
  const url = remoteUrl(info.toplevel, remoteName);
  if (!url) throw new CliError('HM_NO_ORIGIN', `no remote "${remoteName}" in ${info.toplevel}`, { exit: 2, next: 'git remote add origin <team repo url>, or rango join … --remote <name>' });
  const remote = normaliseRemote(url);
  if (inv.r && inv.r !== remote) throw new CliError('HM_REMOTE_MISMATCH', `this clone points to ${remote}, the invitation is for ${inv.r}`, { exit: 2, next: 'run rango join in your clone of ' + inv.r });

  // Pin the certificate before any credential leaves the laptop.
  const hubUrl = inv.u;
  let certPem: string | undefined;
  if (hubUrl.startsWith('https:')) {
    try { certPem = await fetchPinnedCert(hubUrl, inv.f, 3000); } catch (e) { throw unreachable(e, hubUrl); }
  }
  const t = { hubUrl, fingerprint: inv.f, certPem };
  const nonceFile = join(stateDir(), 'join', createHash('sha256').update(inv.t).digest('hex').slice(0, 16) + '.nonce');
  let nonce: string;
  if (existsSync(nonceFile)) nonce = readFileSync(nonceFile, 'utf8').trim();
  else { nonce = randomBytes(18).toString('base64url'); mkdirSync(dirname(nonceFile), { recursive: true }); writeFileSync(nonceFile, nonce, { mode: 0o600 }); }
  let res: any;
  try { res = await call(t, 'POST', '/v1/join', { invite: inv.t, nonce }, 3000); } catch (e) {
    if (e instanceof HmError && e.transport) throw unreachable(e, hubUrl);
    if (e instanceof HmError) throw new CliError(e.code, e.message, { exit: e.code === 'HM_INVITE_USED' || e.code === 'HM_INVITE_EXPIRED' ? 2 : 1, next: e.code === 'HM_INVITE_USED' ? 'if this was not you, tell the host (rango member revoke)' : 'ask the host for a new invitation (rango invite <name>)' });
    throw e;
  }
  const until = new Date(Date.now() + 15 * 60_000).toTimeString().slice(0, 5);
  const id = `${new URL(hubUrl).host}#${res.team.id}#${res.memberId}`;
  const prev = loadCredentials().memberships.find((m) => m.id === id);
  git(info.toplevel, ['remote', 'set-head', remoteName, '--auto'], { allowFail: true, timeoutMs: 10_000 });
  const defaultBranch = resolveDefaultBranch(info.toplevel, remoteName);
  if (!defaultBranch) throw new CliError('HM_NO_DEFAULT_BRANCH', `cannot resolve the default branch of ${remoteName} (no ${remoteName}/HEAD, main or master)`, { next: `git fetch ${remoteName}, then the same command (safe to rerun until ${until})` });
  const m: Membership = {
    id, hubUrl, fingerprint: inv.f, certPem, teamId: res.team.id, teamName: res.team.name, lang: res.team.lang === 'fr' ? 'fr' : 'en',
    memberId: res.memberId, name: res.name, token: res.token, isHost: !!res.isHost, remote,
    roots: [...new Set([...(prev?.roots ?? []), info.mainRoot])], defaultBranch, generation: (prev?.generation ?? 0) + (opt.rejoin ? 1 : 0), activated: false,
  };
  upsertMembership(m); // token written before configuring anything; still pending: hooks publish nothing yet

  // Consent: show exactly what would leave this laptop.
  const fr = m.lang === 'fr';
  out(`${fr ? 'Rejoint' : 'Joined'} "${m.teamName}" ${fr ? 'en tant que' : 'as'} ${m.name}${m.isHost ? ' (host)' : ''} · hub ${hubUrl}`);
  out('');
  out(previewText({ m, info, worktreeId: '', lang: m.lang } as Ctx));
  out('');
  out(fr ? 'Partagé : ton pseudo GitHub, le titre de chaque session (1re ligne du 1er message, secrets masqués), branche, fichiers modifiés, commits, diffs de contrat masqués · jamais : le reste de tes messages, transcripts, .env'
    : 'Shared: your GitHub login, each session title (first line of its first message, secrets masked), branch, changed files, commits, redacted contract diffs · never: the rest of your messages, transcripts, .env');
  if (!opt.yes) {
    if (!process.stdin.isTTY) {
      err(fr ? 'join demande ton accord : lis le texte ci-dessus (rango card preview), puis relance avec --yes' : 'join needs your consent: read the text above (rango card preview), then rerun with --yes');
      return 2;
    }
    if (!(await confirm(fr ? 'Accepter et activer le partage ? [o/N] ' : 'Accept and turn sharing on? [y/N] '))) { out(fr ? 'Rien n’est partagé. Relance la même commande pour accepter.' : 'Nothing is shared. Rerun the same command to accept.'); return 2; }
  }

  const results: ClientResult[] = [];
  const stable = installStableCopy();
  const launcher = stable.launcher;
  if (opt['print-config']) {
    out(JSON.stringify({ hooks: hookEntries(launcher) }, null, 2));
    out(`MCP: claude mcp add -s user rango -- ${launcher} mcp`);
    out(`MCP: codex mcp add rango -- ${launcher} mcp`);
  } else if (!opt['no-clients']) {
    const scope = opt.scope === 'local' ? 'local' : 'user';
    results.push(scope === 'user' ? installClaudeHooksUser(launcher) : installClaudeHooks(info.toplevel, launcher));
    results.push(installClaudeMcp(info.toplevel, launcher, scope));
    results.push(installCodexMcp(launcher));
  }
  if (stable.detail) results.push({ client: 'rango', ok: true, detail: stable.detail });
  // GUI apps may not inherit the shell PATH: the launcher reads this absolute node path.
  try { mkdirSync(stateDir(), { recursive: true }); writeFileSync(join(stateDir(), 'node'), process.execPath + '\n'); } catch { /* falls back to PATH */ }
  upsertMembership({ ...m, activated: true });
  rmSync(nonceFile, { force: true });
  out('');
  for (const r of results) out(`${r.ok ? '✓' : '✗'} ${r.client}: ${r.detail}`);
  out('');
  out(fr ? 'Partage actif. Redémarre les sessions Claude Code déjà ouvertes dans ce dossier.' : 'Sharing is on. Restart Claude Code sessions already open in this folder.');
  if (m.isHost) out(fr ? 'Ensuite : rango init, commit et push de .harness/contracts, rango brief set <fichier>, rango invite <prénom>' : 'Next: rango init, commit and push .harness/contracts, rango brief set <file>, rango invite <name>');
  // From a terminal: open the app on this repo (it first installs an agent if there is none).
  if (process.stdout.isTTY && !opt['no-app'] && !opt['print-config']) {
    out('');
    out(fr ? 'Ouverture de l’app…' : 'Opening the app…');
    await appCmd();
  }
  return 0;
}

async function connectGithub(repo: string) {
  const fr = String(opt.lang ?? process.env.LANG ?? '').toLowerCase().startsWith('fr');
  out('');
  out(fr ? `GitHub : le repo de l'équipe (${repo}) est sur GitHub. Connecte ton compte pour le récupérer s'il est privé, et pour pousser ton travail.`
    : `GitHub: the team repo (${repo}) is on GitHub. Connect your account to get it if it is private, and to push your work.`);
  // Asked here, with the reason: the app opening at the end does not ask again.
  const { rememberDeclined } = await import('./client/setup.ts');
  if (!(await confirmYes(fr ? 'Se connecter à GitHub maintenant ? [O/n] ' : 'Connect GitHub now? [Y/n] '))) { rememberDeclined(['gh']); out(fr ? 'Plus tard : gh auth login, puis la même ligne.' : 'Later: gh auth login, then the same line.'); return; }
  let gh = ghPath();
  if (!gh) {
    out(fr ? "GitHub CLI (gh) n'est pas installé : je le télécharge depuis github.com/cli/cli, rien que dans ton dossier…" : 'GitHub CLI (gh) is not installed: downloading it from github.com/cli/cli, into your folder only…');
    try { gh = await installGh(); out(`✓ gh · ${gh.replace(homedir(), '~')}`); }
    catch (e: any) { rememberDeclined(['gh']); err(`${fr ? 'gh pas installé' : 'gh not installed'} : ${e?.message ?? e}`); out(fr ? 'Installe-le (https://cli.github.com), lance gh auth login, puis la même ligne.' : 'Install it (https://cli.github.com), run gh auth login, then the same line.'); return; }
  }
  out(fr ? "GitHub s'ouvre dans ton navigateur : entre le code affiché ici, puis autorise GitHub CLI." : 'GitHub opens in your browser: enter the code shown here, then authorize GitHub CLI.');
  const ok = ghLogin(gh);
  if (!ok) rememberDeclined(['gh']);
  out(ok ? (fr ? '✓ GitHub connecté' : '✓ GitHub connected') : (fr ? "GitHub pas connecté : on continue (un repo privé ne pourra pas être récupéré)." : 'GitHub not connected: going on (a private repo cannot be fetched).'));
  out('');
}

// Run through npx, this code lives in npm's cache, which npm may clean: hooks and
// MCP entries must point to a copy that stays. Copy the package (bin + bundled
// dist) to ~/.local/share/rango/app/<version> and link ~/.local/bin/rango and hm.
function installStableCopy(): { launcher: string; detail?: string } {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const fromCache = root.includes(`${sep}_npx${sep}`) || process.env.HM_FORCE_STABLE_COPY === '1';
  if (!fromCache || !existsSync(join(root, 'dist', 'hm.js'))) return { launcher: LAUNCHER };
  const appDir = process.env.HM_APP_DIR ?? join(dataDir(), 'app', VERSION);
  rmSync(appDir, { recursive: true, force: true });
  mkdirSync(appDir, { recursive: true });
  for (const part of ['bin', 'dist', 'package.json']) cpSync(join(root, part), join(appDir, part), { recursive: true });
  const launcher = join(appDir, 'bin', 'hm');
  chmodSync(launcher, 0o755);
  const linked: string[] = [];
  const binDir = join(homedir(), '.local', 'bin');
  for (const name of ['rango', 'hm']) {
    try {
      const link = join(binDir, name);
      mkdirSync(binDir, { recursive: true });
      let ours = !existsSync(link);
      try { ours ||= /rango|harness-multi/.test(readlinkSync(link)); } catch { /* not a symlink: leave it alone */ }
      if (ours) { rmSync(link, { force: true }); symlinkSync(launcher, link); linked.push(link); }
    } catch { /* the full path still works */ }
  }
  const onPath = (process.env.PATH ?? '').split(':').includes(binDir);
  return { launcher, detail: `installed in ${appDir}${linked.length ? `; commands: ${linked.join(', ')}${onPath ? '' : ' (add ~/.local/bin to your PATH)'}` : ''}` };
}

function unreachable(e: unknown, hubUrl: string): CliError {
  if (e instanceof HmError && e.code === 'HM_CERT_CHANGED') return new CliError('HM_CERT_CHANGED', e.message + '. If the host reinstalled the hub, ask for a new invitation.', { next: 'host: compare with the fingerprint printed when the hub started' });
  const u = new URL(hubUrl);
  const msg = (e as any)?.message ?? String(e);
  return new CliError('HM_HUB_UNREACHABLE', `cannot reach the hub at ${u.hostname}:${u.port} (${msg}). Invitation not used: rerun the same command.`, { exit: 75, next: 'host: check the hub is running; from another network, make the invitation with rango invite <name> --via funnel' });
}

function previewText(ctx: Ctx): string {
  const fr = ctx.lang === 'fr';
  try {
    const b = buildCard({ cwd: ctx.info.toplevel, sessionId: 'preview', worktreeId: 'preview', obs: 0, defaultBranch: ctx.m.defaultBranch, lang: ctx.lang });
    const c = b.card;
    const lines = [
      fr ? 'Fiche telle qu’elle partirait maintenant :' : 'Card as it would be sent now:',
      `  ${fr ? 'branche' : 'branch'} ${c.branch} · ${c.title}`,
      `  ${fr ? 'fichiers' : 'files'} (${c.filesChanged.length + c.filesMore}): ${c.filesChanged.slice(0, 8).join(', ')}${c.filesChanged.length > 8 ? ' …' : ''}`,
      b.matcher.declared ? `  ${fr ? 'contrats modifiés' : 'contracts changed'}: ${c.contracts.length ? c.contracts.map((k) => `${k.path} (+${k.plus} −${k.minus})`).join(', ') : fr ? 'aucun' : 'none'}` : `  ${fr ? 'aucun contrat déclaré (.harness/contracts) : rango init' : 'no contracts declared (.harness/contracts): rango init'}`,
    ];
    if (b.hits.length) lines.push(`  ${fr ? 'masqué' : 'redacted'}: ${b.hits.map((h) => `${h.path} (${h.rule} ×${h.count})`).join(', ')}`);
    if (!c.complete) lines.push(`  ${fr ? 'incomplète' : 'incomplete'}: ${c.incompleteReason}`);
    return lines.join('\n');
  } catch (e: any) {
    return `${fr ? 'aperçu impossible' : 'preview failed'}: ${e?.message ?? e}`;
  }
}

// ---------------------------------------------------------------- host commands
async function invite(name: string | undefined): Promise<number> {
  if (!name) throw new CliError('HM_BAD_USAGE', 'missing name', { exit: 2, next: 'rango invite ines' });
  const via = opt.via as string | undefined;
  if (via !== undefined && via !== 'funnel') throw new CliError('HM_BAD_USAGE', `unknown --via ${via} (only: funnel)`, { exit: 2, next: `rango invite ${name} --via funnel` });
  const c = ctxHere(false);
  const fr = c.lang === 'fr';
  // From anywhere: the invitation carries the hub's Tailscale Funnel address instead of its Wi-Fi one.
  let exposed: Exposed | null = null;
  if (via === 'funnel') {
    const { exposeHub, FunnelError } = await import('./client/funnel.ts');
    const tty = !!process.stdout.isTTY;
    try {
      exposed = await exposeHub({
        hubUrl: c.m.hubUrl, fingerprint: c.m.fingerprint, waitMs: tty ? 300_000 : 20_000,
        onEnableUrl: (u) => { if (tty) out(fr ? `Tailscale : active Funnel pour ton tailnet (une seule fois) : ${u}\n  j’attends que ce soit fait…` : `Tailscale: turn Funnel on for your tailnet (once): ${u}\n  waiting for it…`); },
      });
    } catch (e) {
      if (e instanceof FunnelError) throw new CliError(e.code, e.message, { next: e.next });
      throw e;
    }
  }
  const r = await call(target(c.m), 'POST', '/v1/invites', { name: sanitize(name, 40), ttlSec: parseTtl(opt.ttl as string | undefined) });
  // Same Wi-Fi: the hub this computer runs, at this computer's address today (the
  // membership keeps the one of the day the team was made).
  const ip = hubUrlFor(c.m) !== c.m.hubUrl ? bestLanAddress() : undefined;
  const lanUrl = ip ? `https://${ip}:${new URL(c.m.hubUrl).port || 443}` : c.m.hubUrl;
  const line = encodeInvite({ u: exposed?.url ?? lanUrl, f: c.m.fingerprint, t: r.invite, n: name, r: c.m.remote });
  const h = Math.round(r.expiresInSec / 3600 * 10) / 10;
  out(fr ? `Invitation pour ${name}, usage unique, valable ${h} h. À coller dans un terminal (Mac, Linux, WSL). Ce qui manque s'installe, Node.js et Claude Code compris, et GitHub est demandé.` : `Invitation for ${name}, single use, valid ${h} h. Paste in a terminal (Mac, Linux, WSL). What is missing gets installed, Node.js and Claude Code included, and GitHub is asked for.`);
  out('');
  out(joinLine(line));
  out('');
  out(fr ? `Node.js déjà installé, ça marche aussi : npx rango-app@latest join ${line}` : `With Node.js already installed, this works too: npx rango-app@latest join ${line}`);
  if (exposed) {
    out('');
    out(fr ? `À distance, via Tailscale Funnel : ${exposed.url}. Le hub est joignable depuis Internet, protégé par l’invitation et son certificat. Pour couper : ${exposed.offCommand}`
      : `From anywhere, through Tailscale Funnel: ${exposed.url}. The hub is reachable from the Internet, guarded by the invitation and its certificate. To turn it off: ${exposed.offCommand}`);
    if (!exposed.verified) out(fr ? `HM_FUNNEL_UNVERIFIED ${exposed.url} ne répond pas encore depuis ce PC : la première fois, l’adresse peut mettre quelques minutes à exister. Si la ligne affiche HM_HUB_UNREACHABLE, il suffit de la relancer un peu plus tard.`
      : `HM_FUNNEL_UNVERIFIED ${exposed.url} does not answer from this computer yet: the first time, the address can take a few minutes to exist. If the line prints HM_HUB_UNREACHABLE, just run it again a bit later.`);
  }
  return 0;
}

async function member(sub: string | undefined, name: string | undefined): Promise<number> {
  const c = ctxHere(false);
  if (sub === 'invite') return invite(name);
  if (sub === 'list' || !sub) {
    const r = await call(target(c.m), 'GET', '/v1/members');
    if (opt.json) { out(JSON.stringify(r)); return 0; }
    for (const x of r.members) out(`${x.name}${x.is_host ? ' (host)' : ''}${x.revoked ? ' · revoked' : ''} · since ${x.created_at}`);
    for (const p of r.pendingInvites) out(`${p.name} · invitation pending until ${p.expires_at}`);
    return 0;
  }
  if (sub === 'revoke') {
    if (!name) throw new CliError('HM_BAD_USAGE', 'missing name', { exit: 2, next: 'rango member revoke ines --yes' });
    if (!opt.yes) {
      if (!process.stdin.isTTY) { err(`rango member revoke needs confirmation: rerun with --yes`); return 2; }
      if (!(await confirm(`Revoke ${name}? Their cards stay visible, marked revoked. [y/N] `))) return 2;
    }
    const r = await call(target(c.m), 'POST', `/v1/members/${encodeURIComponent(name)}/revoke`, {});
    out(r.revoked ? `${name} revoked` : `no such member: ${name}`);
    return r.revoked ? 0 : 1;
  }
  throw new CliError('HM_BAD_USAGE', `unknown: rango member ${sub}`, { exit: 2, next: 'rango member list|invite|revoke' });
}

// ---------------------------------------------------------------- init
async function init(): Promise<number> {
  const info = repoInfo(process.cwd());
  if (!info) throw new CliError('HM_NOT_GIT_REPO', `${process.cwd()} is not a git repository`, { exit: 2 });
  const file = join(info.toplevel, '.harness', 'contracts');
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const tracked = (git(info.toplevel, ['ls-files', '-z']) ?? '').split('\0').filter(Boolean);
  const candidates = tracked.filter(looksLikeContract).slice(0, 50);
  if (opt.list) {
    if (opt.json) out(JSON.stringify({ candidates, declared: existing.split('\n').filter((l) => l.trim() && !l.startsWith('#')) }));
    else candidates.forEach((p, i) => out(`${i + 1}. ${p}`));
    return 0;
  }
  let chosen: string[] = [];
  if (opt.add) chosen.push(String(opt.add));
  if (opt.select) {
    for (const n of String(opt.select).split(',').map((x) => Number(x.trim()))) {
      if (!candidates[n - 1]) throw new CliError('HM_BAD_USAGE', `no candidate number ${n}`, { exit: 2, next: 'rango init --list' });
      chosen.push(candidates[n - 1]);
    }
  }
  if (!chosen.length) {
    out(candidates.length ? 'Contract candidates (paths that are a boundary between teammates):' : 'No candidate found (schemas, openapi, proto, shared types). Add your own: rango init --add <pattern>');
    candidates.forEach((p, i) => out(`  ${i + 1}. ${p}`));
    if (!process.stdin.isTTY) { out(`Non-interactive: rango init --select 1,2 --yes   or   rango init --add 'model/schema.json' --yes`); return 2; }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ans = (await rl.question('Numbers to declare (e.g. 1,3), or a pattern: ')).trim();
    rl.close();
    if (!ans) return 2;
    if (/^[\d,\s]+$/.test(ans)) for (const n of ans.split(',').map((x) => Number(x.trim()))) { if (candidates[n - 1]) chosen.push(candidates[n - 1]); }
    else chosen.push(ans);
  }
  const lines = existing.split('\n').map((l) => l.trim()).filter(Boolean);
  const merged = [...new Set([...(lines.length ? lines : ['# rango contracts: .gitignore syntax, one pattern per line']), ...chosen])];
  if (!opt.yes && process.stdin.isTTY && !(await confirm(`Write ${file} with:\n${merged.join('\n')}\n[y/N] `))) return 2;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, merged.join('\n') + '\n');
  out(`wrote ${file}`);
  out('Teammates see it only once pushed:');
  out(`  git add .harness/contracts && git commit -m "harness: declare contracts" && git push`);
  return 0;
}

// ---------------------------------------------------------------- brief
async function brief(sub: string | undefined, file: string | undefined): Promise<number> {
  const c = ctxHere(false);
  if (sub === 'set') {
    if (!file) throw new CliError('HM_BAD_USAGE', 'missing file', { exit: 2, next: 'rango brief set BRIEF.md   (or - for stdin)' });
    const text = file === '-' ? await readStdin(10_000) : readFileSync(file, 'utf8');
    const r = await call(target(c.m), 'PUT', '/v1/brief', { text });
    out(`brief v${r.version} published`);
    return 0;
  }
  const r = await call(target(c.m), 'GET', '/v1/brief');
  if (!r.brief) { out('no brief yet: rango brief set <file>'); return 0; }
  out(`brief v${r.brief.version} by ${sanitize(r.brief.author, 40)} (${r.brief.at})`);
  out(sanitizeMultiline(r.brief.text));
  return 0;
}

// ---------------------------------------------------------------- status / doctor
async function status(): Promise<number> {
  const c = ctxHere(false);
  const wt = loadWorktree(c.worktreeId);
  let snap: Snapshot | null = null;
  let problem: HmError | null = null;
  try { snap = await call<Snapshot>(target(c.m), 'GET', '/v1/snapshot', undefined, 3000); } catch (e) { problem = e instanceof HmError ? e : new HmError('HM_INTERNAL', String(e)); }
  if (opt.json) { out(JSON.stringify({ membership: { name: c.m.name, team: c.m.teamName, hub: c.m.hubUrl, activated: c.m.activated, paused: isPaused(c.m) }, worktree: { id: c.worktreeId, ...wt }, snapshot: snap, error: problem && { code: problem.code, message: problem.message } })); return problem ? 75 : 0; }
  out(`${c.m.name} · team ${c.m.teamName} · hub ${hubUrlFor(c.m)}${c.m.activated ? '' : ' · PENDING CONSENT (rango join … --yes)'}${isPaused(c.m) ? ' · SHARING PAUSED (rango resume)' : ''}`);
  if (wt.builder) out(`last card: ${wt.builder.ok ? `published, observation ${wt.builder.obs}` : `NOT published (${wt.builder.error})`} at ${wt.builder.at}${wt.builder.incomplete ? ` · incomplete: ${wt.builder.incomplete}` : ''}${wt.builder.redactionFailed ? ' · contract diff withheld: redaction failed · rango card preview' : ''}`);
  if (!snap) { err(`rango: ${problem!.code} ${problem!.message} · rango doctor`); return 75; }
  const cur = snap.contracts.filter((x) => x.state === 'current' || x.state === 'on-default');
  out('');
  out(cur.length ? 'Contract lines:' : 'No contract line changed.');
  for (const l of cur) out(`  [${l.ref}] ${sanitize(l.member, 40)}/${sanitize(l.branch, 120)}: ${sanitize(l.path, 300)} ${l.status} (+${l.plus} −${l.minus}) · ${l.state === 'current' ? `since ${new Date(l.firstSeen).toTimeString().slice(0, 5)}` : 'on default branch'}${l.worktreeId === c.worktreeId ? ' · yours' : ''}`);
  out('');
  const sessions = snap.sessions.filter((s) => s.state !== 'ended');
  out(sessions.length ? 'Sessions:' : 'No active session.');
  for (const s of sessions) out(`  ${s.ref} · ${sanitize(s.name, 60)} · ${s.state} · ${sanitize(s.title, 80)}`);
  out('');
  out(snap.brief ? `Brief v${snap.brief.version} by ${sanitize(snap.brief.author, 40)}` : 'No brief yet (rango brief set <file>).');
  const lists = contractLists(c.info.toplevel, c.m.defaultBranch);
  if (!lists.matcher.declared) out('No contracts declared: rango init');
  return 0;
}

async function doctor(): Promise<number> {
  const checks: { name: string; ok: boolean; detail: string }[] = [];
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });
  const [maj, min] = process.versions.node.split('.').map(Number);
  add('node', maj > 22 || (maj === 22 && min >= 18), `${process.execPath} v${process.versions.node}`);
  const r = resolveCtx(process.cwd(), { requireActive: false });
  if ('error' in r) {
    add('team repo', false, `${r.error.code}: ${r.error.message}`);
  } else {
    const c = r;
    add('membership', c.m.activated, `${c.m.name} in "${c.m.teamName}"${c.m.activated ? '' : ' (pending consent: rango join … --yes)'}`);
    add('clone enrolled', true, c.m.roots.join(', '));
    add('default branch', !!c.m.defaultBranch, `${c.m.defaultBranch}`);
    try {
      const h = await call(target({ ...c.m, token: '' } as Membership), 'GET', '/v1/health', undefined, 3000);
      add('hub', true, `${hubUrlFor(c.m)} · v${h.version} · epoch ${h.epoch}${c.m.fingerprint ? ' · certificate pinned' : ' · dev (plain HTTP on 127.0.0.1)'}`);
      try { const w = await call(target(c.m), 'GET', '/v1/whoami', undefined, 3000); add('token', true, `${w.name}${w.isHost ? ' (host)' : ''}`); } catch (e: any) { add('token', false, `${e.code}: ${e.message}`); }
    } catch (e: any) { add('hub', false, `${e.code}: ${e.message}`); }
    add('circuit breaker', !breakerOpen(c.m), breakerOpen(c.m) ? 'open: hub calls paused for up to 5 min after a failure' : 'closed');
    const hooked = claudeHooksStatus(c.info.toplevel).filter((ev) => ['SessionStart', 'UserPromptSubmit', 'Stop'].includes(ev));
    add('claude hooks', hooked.length === 3, hooked.length === 3 ? 'SessionStart, UserPromptSubmit, Stop registered' : `missing: ${['SessionStart', 'UserPromptSubmit', 'Stop'].filter((x) => !hooked.includes(x)).join(', ')} (rango join again)`);
    const wt = loadWorktree(c.worktreeId);
    const seen = Object.entries(wt.lastHookAt ?? {}).map(([k, v]) => `${k} ${v}`).join(', ');
    add('last hooks received', !!seen, seen || 'none yet in this worktree (start a Claude Code session here)');
    add('last card', !!wt.builder?.ok, wt.builder ? (wt.builder.ok ? `observation ${wt.builder.obs} at ${wt.builder.at}` : `${wt.builder.error}`) : 'none yet');
    add('sharing', !isPaused(c.m), isPaused(c.m) ? 'paused (rango resume)' : 'on');
  }
  const logFile = join(stateDir(), 'hooks.log');
  const lastErrors = existsSync(logFile) ? readFileSync(logFile, 'utf8').trim().split('\n').slice(-3) : [];
  if (opt.json) { out(JSON.stringify({ checks, lastErrors })); return checks.every((x) => x.ok) ? 0 : 1; }
  for (const x of checks) out(`${x.ok ? '✓' : '✗'} ${x.name.padEnd(20)} ${x.detail}`);
  if (lastErrors.length) { out(''); out(`last errors (${logFile}):`); for (const l of lastErrors) out('  ' + sanitize(l, 300)); }
  return checks.every((x) => x.ok) ? 0 : 1;
}

// ---------------------------------------------------------------- cards and sessions
async function card(sub: string | undefined): Promise<number> {
  if (sub === 'build') {
    setTimeout(() => process.exit(1), 5000).unref();
    const sessionId = (opt.session as string) ?? `cli-${process.ppid}`;
    const o = await runBuilder({ cwd: process.cwd(), sessionId, state: opt.state === 'waiting' || opt.state === 'ended' ? opt.state : undefined, agent: (opt.agent as string) ?? 'claude' });
    if (opt.verbose) out(JSON.stringify(o));
    return 0;
  }
  if (sub === 'preview') {
    const c = ctxHere(false);
    out(previewText(c));
    const b = buildCard({ cwd: c.info.toplevel, sessionId: 'preview', worktreeId: c.worktreeId, obs: 0, defaultBranch: c.m.defaultBranch, lang: c.lang });
    for (const k of b.card.contracts) { out(''); out(`--- ${k.path} (${k.status}, +${k.plus} −${k.minus}${k.truncated ? ', diff truncated at 3 KB' : ''})`); out(k.diff ?? '(diff withheld)'); }
    return 0;
  }
  if (sub === 'publish') {
    const c = ctxHere();
    const sessionId = (opt.session as string) ?? process.env.HM_SESSION_ID ?? `cli-${process.ppid}`;
    const o = await runBuilder({ cwd: c.info.toplevel, sessionId, agent: (opt.agent as string) ?? 'codex', force: true });
    if (o.error) {
      const temporary = o.error.transport || !PERMANENT.has(o.error.code);
      out(c.lang === 'fr' ? 'fiche non publiée (hub injoignable). Aucune action nécessaire : continue ta tâche ; ne modifie ni le bac à sable ni la config.' : 'card not published (hub unreachable). No action needed: continue your task; do not change the sandbox or the config.');
      err(`rango: ${o.error.code} ${o.error.message}`);
      return temporary ? 75 : 1;
    }
    out(o.published ? `card published (observation ${o.obs}, ${o.contracts} contract path(s))` : `card not published: ${o.skipped}`);
    return 0;
  }
  throw new CliError('HM_BAD_USAGE', `unknown: rango card ${sub ?? ''}`, { exit: 2, next: 'rango card preview|publish' });
}

async function session(sub: string | undefined): Promise<number> {
  if (sub !== 'start') throw new CliError('HM_BAD_USAGE', `unknown: rango session ${sub ?? ''}`, { exit: 2, next: 'rango session start' });
  const c = ctxHere();
  const sessionId = (opt.session as string) ?? process.env.HM_SESSION_ID ?? `cli-${process.ppid}`;
  const o = await sessionStart(c, newSession(c, sessionId, (opt.agent as string) ?? 'codex'), false, (opt.agent as string) ?? 'codex', false);
  if (o.text) out(o.text);
  if (o.systemMessage) err(o.systemMessage);
  return o.ok ? 0 : 75;
}

async function openCmd(): Promise<number> {
  // On a server: the private name it is reached by, and the Claude app bridge (see app/remote.ts).
  if (typeof opt.host === 'string') process.env.HM_UI_HOSTS = opt.host;
  if (opt['remote-control']) process.env.HM_REMOTE_CONTROL = '1';
  const { startUi, openBrowser, startDemoHub } = await import('./client/open.ts');
  if (opt.serve) {
    // Background server behind `rango app`: stable secrets, address recorded for the next launch.
    const ui = await startUi({ persistent: true }, opt.port ? Number(opt.port) : 7490);
    writeFileSync(join(stateDir(), 'app', 'server.json'), JSON.stringify({ pid: process.pid, port: ui.port, url: ui.url, urls: ui.urls }), { mode: 0o600 });
    // The link with its key stays in server.json (readable by this user only), not in logs.
    for (const u of ui.urls) out(`rango: ${u.replace(/\?t=.*/, '')} (link with its key: ${join(stateDir(), 'app', 'server.json')})`);
    const stop = async () => { await ui.close(); process.exit(0); };
    process.on('SIGINT', stop); process.on('SIGTERM', stop);
    return -1;
  }
  const demo = opt.demo ? await startDemoHub() : null;
  const ui = await startUi(demo ? { demo: { target: demo.target } } : {}, opt.port ? Number(opt.port) : 7490);
  out(`rango: ${ui.url}`);
  out('(local only, 127.0.0.1; Ctrl+C to stop)');
  if (!opt['no-browser']) openBrowser(ui.url);
  const stop = async () => { await ui.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  return -1;
}

// The app in its own window: a dedicated Chrome/Edge app window (installable, own
// taskbar icon) on the local server, started in the background when needed.
// A server already running for this user. One from another version is stopped
// (its page and routes would not match this install) and replaced.
async function runningAppServer(restart = false): Promise<{ url: string; port: number } | null> {
  let s: { pid: number; port: number; url: string };
  try { s = JSON.parse(readFileSync(join(stateDir(), 'app', 'server.json'), 'utf8')); process.kill(s.pid, 0); } catch { return null; }
  let info: { version?: string; busy?: number } = {};
  try {
    const r = await fetch(`http://127.0.0.1:${s.port}/version.json`, { signal: AbortSignal.timeout(1500) });
    if (r.ok) info = await r.json();
  } catch { /* not answering */ }
  if (info.version === VERSION && !restart) return s;
  // An older server with an agent mid-turn: keep it rather than cut the turn off.
  if (info.version && info.busy && !restart) {
    out(`rango: the app server from version ${info.version} has ${info.busy} session(s) working; it keeps running. Run rango app --restart once they are done to start ${VERSION}.`);
    return s;
  }
  try { process.kill(s.pid, 'SIGTERM'); } catch { /* already gone */ }
  for (let i = 0; i < 25; i++) { try { process.kill(s.pid, 0); await new Promise((r) => setTimeout(r, 100)); } catch { break; } }
  if (info.version) out(`rango: stopped the app server from version ${info.version}, starting ${VERSION}`);
  return null;
}

async function appCmd(): Promise<number> {
  mkdirSync(join(stateDir(), 'app'), { recursive: true });
  writeFileSync(join(stateDir(), 'node'), process.execPath + '\n');
  if (opt.shortcut) { out(createShortcut()); return 0; }
  // From a terminal (npx rango-app app): install what is missing before the window opens.
  // Not from the desktop shortcut (--foreground), where nobody can answer.
  if (!opt.foreground && !opt['no-setup'] && interactive()) {
    const { setup } = await import('./client/setup.ts');
    await setup(['system', 'agent', 'gh'], setupIo(), { remember: true });
  }
  let srv = await runningAppServer(!!opt.restart);
  if (!srv && opt.foreground) {
    // Shortcut launch: keep this process as the server (its console stays minimized).
    const { startUi } = await import('./client/open.ts');
    const ui = await startUi({ persistent: true }, 7490);
    writeFileSync(join(stateDir(), 'app', 'server.json'), JSON.stringify({ pid: process.pid, port: ui.port, url: ui.url }), { mode: 0o600 });
    if (!opt['no-browser']) void openAppWindow(ui.url);
    out(`rango: ${ui.url}`);
    return -1;
  }
  if (!srv) {
    const { spawn } = await import('node:child_process');
    const { openSync } = await import('node:fs');
    const logFd = openSync(join(stateDir(), 'app', 'server.log'), 'a', 0o600);
    spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), 'open', '--serve'], { detached: true, stdio: ['ignore', logFd, logFd], env: process.env }).unref();
    for (let i = 0; i < 50 && !srv; i++) { await new Promise((r) => setTimeout(r, 200)); srv = await runningAppServer(); }
    if (!srv) throw new CliError('HM_APP_START', `the app server did not start (log: ${join(stateDir(), 'app', 'server.log')})`);
  }
  out(`rango: ${srv.url}`);
  if (!opt['no-browser']) await openAppWindow(srv.url);
  return 0;
}

// rango setup: in a terminal, the same check and install as rango app, even after a
// no; elsewhere (a script), only the list of what is missing, exit 1 if anything is.
async function setupCmd(): Promise<number> {
  const { setup, findNeeds, needLabel } = await import('./client/setup.ts');
  if (interactive()) return (await setup(['system', 'agent', 'gh'], setupIo(), { sayReady: true })) ? 0 : 1;
  const needs = findNeeds(['system', 'agent', 'gh']);
  for (const n of needs) out(`✗ ${needLabel(n, cliFr())}`);
  if (!needs.length) out(cliFr() ? '✓ Tout est prêt.' : '✓ All set.');
  return needs.length ? 1 : 0;
}

function isWsl() { try { return readFileSync('/proc/sys/kernel/osrelease', 'utf8').toLowerCase().includes('microsoft'); } catch { return false; } }

// Resolves once the browser took the request. From the Windows shortcut, exiting
// right after starting chrome.exe (it hands the window to the running Chrome and
// quits) could cut it off first, and no window came: wait for it, 8 s at most.
async function openAppWindow(url: string): Promise<void> {
  const { appWindowArgs } = await import('./app/pwa.ts');
  const w = appWindowArgs(url);
  if (!w) return void (await import('./client/open.ts')).openBrowser(url);
  const { spawn } = await import('node:child_process');
  const p = spawn(w.exe, w.args, { detached: true, stdio: 'ignore', cwd: isWsl() ? '/mnt/c' : undefined });
  await new Promise<void>((done) => {
    const t = setTimeout(done, 8000);
    p.once('exit', () => { clearTimeout(t); done(); });
    p.once('error', () => { clearTimeout(t); done(); });
  });
  p.unref();
}

function createShortcut(): string {
  if (isWsl()) {
    // UTF-8 both ways: Windows user folders often contain accents (C:\Users\Théophile).
    const ps = (cmd: string) => execFileSyncCompat('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::InputEncoding = [Text.Encoding]::UTF8; ${cmd}`]).trim();
    const local = ps('[Environment]::GetFolderPath("LocalApplicationData")');
    const localWsl = execFileSyncCompat('wslpath', ['-u', local]).trim();
    mkdirSync(join(localWsl, 'rango'), { recursive: true });
    const here = dirname(fileURLToPath(import.meta.url));
    const ico = [join(here, 'ui', 'icon.ico'), join(here, '..', 'src', 'ui', 'icon.ico')].find((p) => existsSync(p));
    if (ico) cpSync(ico, join(localWsl, 'rango', 'icon.ico'));
    const distro = process.env.WSL_DISTRO_NAME ?? 'Ubuntu';
    const args = `-d ${distro} -e ${LAUNCHER} app --foreground`.replace(/"/g, '');
    // Built with Join-Path so no backslash has to survive JS and PowerShell quoting.
    const script = ['Desktop', 'Programs'].map((f) => `Remove-Item -ErrorAction SilentlyContinue (Join-Path ([Environment]::GetFolderPath("${f}")) "harness-multi.lnk"); $p = Join-Path ([Environment]::GetFolderPath("${f}")) "rango.lnk"; $s = (New-Object -ComObject WScript.Shell).CreateShortcut($p); $s.TargetPath = (Join-Path $env:WINDIR "System32" | Join-Path -ChildPath "wsl.exe"); $s.Arguments = "${args}"; $s.IconLocation = (Join-Path ([Environment]::GetFolderPath("LocalApplicationData")) "rango" | Join-Path -ChildPath "icon.ico"); $s.WindowStyle = 7; $s.Description = "rango"; $s.Save()`).join('; ');
    ps(script);
    return 'shortcut created on the Windows desktop and in the Start menu (rango)';
  }
  if (process.platform === 'linux') {
    const dir = join(homedir(), '.local', 'share', 'applications');
    mkdirSync(dir, { recursive: true });
    const here = dirname(fileURLToPath(import.meta.url));
    const icon = [join(here, 'ui', 'icon-512.png'), join(here, '..', 'src', 'ui', 'icon-512.png')].find((p) => existsSync(p)) ?? '';
    rmSync(join(dir, 'harness-multi.desktop'), { force: true }); // rango's name before
    writeFileSync(join(dir, 'rango.desktop'), `[Desktop Entry]\nType=Application\nName=rango\nExec=${LAUNCHER} app\nIcon=${icon}\nTerminal=false\nCategories=Development;\n`);
    return `launcher created: ${join(dir, 'rango.desktop')}`;
  }
  return 'macOS: open the app, then in Chrome use "Install rango" (address bar) to add it to the Dock';
}
function execFileSyncCompat(cmd: string, args: string[]) { return require_('node:child_process').execFileSync(cmd, args, { encoding: 'utf8', timeout: 30000 }) as string; }
const require_ = createRequire(import.meta.url);

async function uninstall(): Promise<number> {
  const c = ctxHere(false);
  if (!opt.yes) {
    if (!process.stdin.isTTY) { err('rango uninstall needs confirmation: rerun with --yes'); return 2; }
    if (!(await confirm(`Remove rango from ${c.info.toplevel} (hooks, MCP, membership)? [y/N] `))) return 2;
  }
  removeClaudeHooks(c.info.toplevel);
  const { execFileSync } = await import('node:child_process');
  for (const name of ['rango', 'harness-multi']) {
    try { execFileSync('claude', ['mcp', 'remove', '-s', 'local', name], { cwd: c.info.toplevel, stdio: 'ignore', timeout: 15000 }); } catch { /* not registered */ }
  }
  removeMembership(c.m.id);
  if (loadCredentials().memberships.length === 0) {
    // Last enrolled clone: user-level entries go too.
    removeClaudeHooksUser();
    for (const name of ['rango', 'harness-multi']) {
      try { execFileSync('claude', ['mcp', 'remove', '-s', 'user', name], { stdio: 'ignore', timeout: 15000 }); } catch { /* not registered */ }
      try { execFileSync('codex', ['mcp', 'remove', name], { stdio: 'ignore', timeout: 15000 }); } catch { /* not registered */ }
    }
    out('removed (hooks, MCP entries, membership).');
  } else out('removed for this clone; user-level hooks stay for your other enrolled clones.');
  return 0;
}

main().then((code) => { if (code >= 0) process.exitCode = code; }).catch((e) => {
  if (e instanceof CliError) {
    err(`rango: ${e.code} ${e.message}`);
    if (e.next) err(`  next: ${e.next}`);
    process.exitCode = e.exit;
  } else if (e instanceof HmError) {
    err(`rango: ${e.code} ${e.message}${e.requestId ? ` (request_id ${e.requestId})` : ''}`);
    process.exitCode = e.transport ? 75 : e.code === 'HM_BAD_USAGE' ? 2 : 1;
  } else if (typeof e?.code === 'string' && e.code.startsWith('HM_')) {
    // Coded errors thrown below the CLI (e.g. HM_PORT_IN_USE from the hub) are not internal failures.
    err(`rango: ${String(e.message).startsWith(e.code) ? e.message : `${e.code} ${e.message}`}`);
    process.exitCode = 1;
  } else {
    const trace = join(stateDir(), 'last-error.txt');
    try { mkdirSync(stateDir(), { recursive: true }); writeFileSync(trace, String(e?.stack ?? e), { mode: 0o600 }); } catch { /* ignore */ }
    err(`rango: HM_INTERNAL ${e?.message ?? e} · trace ${trace}${opt.verbose ? '\n' + e?.stack : ''}`);
    process.exitCode = 1;
  }
});
