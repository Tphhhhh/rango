// What rango needs on this computer besides Node.js, checked when the app starts
// from a terminal (rango app, and the end of rango join) or by rango setup, then
// installed after one question:
//   git and python3 (the built-in terminal): the system's package manager, or
//     Apple's developer tools on a Mac;
//   an agent signed in: Claude Code or Codex already there is enough, else Claude
//     Code through Anthropic's official installer (the user's folder, no sudo);
//   GitHub CLI signed in (private repos, adding a teammate to the repo, pull
//     requests): its official release in rango's folder (github-login.ts).
// Node.js is the one thing it cannot install, since it runs on it: scripts/rango.sh does.
import { spawnSync } from 'node:child_process';
import { accessSync, constants, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { agentCommand, findAgent, forgetAgentMisses } from '../app/agents.ts';
import type { AgentName } from '../app/agents.ts';
import { ghLogin, ghPath, installGh } from './github-login.ts';
import { stateDir } from './local.ts';

export type NeedId = 'system' | 'agent' | 'gh';
export type SystemTool = 'git' | 'python3';
export type Need =
  | { id: 'system'; tools: SystemTool[] }
  | { id: 'agent'; agent: AgentName; install: boolean }
  | { id: 'gh'; install: boolean };

export interface Probes {
  has(tool: SystemTool): boolean;
  agent(name: AgentName): string | null;
  signedIn(name: AgentName | 'gh', bin: string): boolean;
  gh(): string | null;
}

export const CLAUDE_INSTALLER = 'https://claude.ai/install.sh';

const isExec = (p: string) => { try { accessSync(p, constants.X_OK); return statSync(p).isFile(); } catch { return false; } };
const onPath = (cmd: string) => (process.env.PATH ?? '').split(delimiter).some((d) => d && isExec(join(d, cmd)));
const quiet = { stdio: 'ignore', timeout: 15_000 } as const;
// Without Apple's developer tools, /usr/bin/git and python3 are stubs that open
// Apple's install window when run: only another copy (Homebrew…) counts then.
const appleTools = () => spawnSync('xcode-select', ['-p'], quiet).status === 0;

export const realProbes: Probes = {
  has(tool) {
    if (process.platform === 'darwin' && !appleTools()) return (process.env.PATH ?? '').split(delimiter).some((d) => d && d !== '/usr/bin' && isExec(join(d, tool)));
    return spawnSync(tool, ['--version'], quiet).status === 0;
  },
  agent: (name) => findAgent(name),
  signedIn(name, bin) {
    if (name === 'gh') return spawnSync(bin, ['auth', 'token', '--hostname', 'github.com'], quiet).status === 0; // local, no network
    const env = { ...process.env, PATH: [dirname(bin), dirname(process.execPath), process.env.PATH ?? ''].join(delimiter) };
    if (name === 'codex') {
      const r = spawnSync(bin, ['login', 'status'], { encoding: 'utf8', timeout: 15_000, env });
      return r.status === 0 || !/not logged in/i.test(`${r.stdout}${r.stderr}`);
    }
    const r = spawnSync(bin, ['auth', 'status', '--json'], { encoding: 'utf8', timeout: 15_000, env });
    try { const j = JSON.parse(r.stdout); if (typeof j?.loggedIn === 'boolean') return j.loggedIn; } catch { /* an older Claude Code, without auth status */ }
    return true; // cannot tell: the app says so at the first message
  },
  gh: () => ghPath(),
};

export function findNeeds(want: NeedId[], p: Probes = realProbes): Need[] {
  const needs: Need[] = [];
  if (want.includes('system')) {
    const tools = (['git', 'python3'] as const).filter((t) => !p.has(t));
    if (tools.length) needs.push({ id: 'system', tools });
  }
  if (want.includes('agent')) {
    const claude = p.agent('claude');
    if (!claude || !p.signedIn('claude', claude)) {
      const codex = p.agent('codex');
      if (!codex || !p.signedIn('codex', codex)) {
        needs.push(claude ? { id: 'agent', agent: 'claude', install: false } : codex ? { id: 'agent', agent: 'codex', install: false } : { id: 'agent', agent: 'claude', install: true });
      }
    }
  }
  if (want.includes('gh')) {
    const gh = p.gh();
    if (!gh || !p.signedIn('gh', gh)) needs.push({ id: 'gh', install: !gh });
  }
  return needs;
}

export function needLabel(n: Need, fr: boolean): string {
  if (n.id === 'system') return fr ? `${n.tools.join(' et ')}, à installer` : `${n.tools.join(' and ')}, to install`;
  if (n.id === 'gh') return n.install
    ? (fr ? 'GitHub CLI, à installer puis à connecter à ton compte GitHub' : 'GitHub CLI, to install and sign in to your GitHub account')
    : (fr ? 'GitHub CLI, à connecter à ton compte GitHub' : 'GitHub CLI, to sign in to your GitHub account');
  if (n.agent === 'codex') return fr ? 'Codex, à connecter à ton compte ChatGPT' : 'Codex, to sign in to your ChatGPT account';
  return n.install
    ? (fr ? 'Claude Code, à installer puis à connecter à ton compte Claude' : 'Claude Code, to install and sign in to your Claude account')
    : (fr ? 'Claude Code, à connecter à ton compte Claude' : 'Claude Code, to sign in to your Claude account');
}

// git and python3 through the system's package manager, in one sudo call (one password).
const MANAGERS: { bin: string; pkg: (t: SystemTool) => string; run: (p: string) => string; shown: (p: string) => string }[] = [
  { bin: 'apt-get', pkg: (t) => t, run: (p) => `apt-get update -qq && apt-get install -y ${p}`, shown: (p) => `apt-get install -y ${p}` },
  { bin: 'dnf', pkg: (t) => t, run: (p) => `dnf install -y ${p}`, shown: (p) => `dnf install -y ${p}` },
  { bin: 'yum', pkg: (t) => t, run: (p) => `yum install -y ${p}`, shown: (p) => `yum install -y ${p}` },
  { bin: 'pacman', pkg: (t) => (t === 'python3' ? 'python' : t), run: (p) => `pacman -S --needed --noconfirm ${p}`, shown: (p) => `pacman -S ${p}` },
  { bin: 'zypper', pkg: (t) => t, run: (p) => `zypper --non-interactive install ${p}`, shown: (p) => `zypper install ${p}` },
  { bin: 'apk', pkg: (t) => t, run: (p) => `apk add ${p}`, shown: (p) => `apk add ${p}` },
];

export function systemInstallCommand(tools: SystemTool[], has: (cmd: string) => boolean, root: boolean): { argv: string[]; shown: string } | null {
  const m = MANAGERS.find((x) => has(x.bin));
  if (!m || (!root && !has('sudo'))) return null;
  const pkgs = tools.map(m.pkg).join(' ');
  return { argv: [...(root ? [] : ['sudo']), 'sh', '-c', m.run(pkgs)], shown: `${root ? '' : 'sudo '}${m.shown(pkgs)}` };
}

// A no from rango app is kept (it does not ask again at every launch); rango setup still offers.
const declinedFile = () => join(stateDir(), 'app', 'setup.json');
function declined(): NeedId[] { try { return JSON.parse(readFileSync(declinedFile(), 'utf8')).declined ?? []; } catch { return []; } }
function saveDeclined(ids: NeedId[]) {
  try { mkdirSync(dirname(declinedFile()), { recursive: true }); writeFileSync(declinedFile(), JSON.stringify({ declined: [...new Set(ids)] })); } catch { /* asked again next time */ }
}
export const rememberDeclined = (ids: NeedId[]) => saveDeclined([...declined(), ...ids]);

export interface SetupIo { fr: boolean; ask(question: string): Promise<boolean>; out(s?: string): void; err(s: string): void }

// Returns true when nothing is missing any more.
export async function setup(want: NeedId[], io: SetupIo, opts: { remember?: boolean; sayReady?: boolean; probes?: Probes } = {}): Promise<boolean> {
  const t = (fr: string, en: string) => (io.fr ? fr : en);
  const probes = opts.probes ?? realProbes;
  let needs = findNeeds(want, probes);
  if (opts.remember) { const no = declined(); needs = needs.filter((n) => !no.includes(n.id)); }
  if (!needs.length) { if (opts.sayReady) io.out(t('✓ Tout est prêt.', '✓ All set.')); return true; }
  io.out(t('Il manque quelques outils sur cet ordinateur.', 'A few tools are missing on this computer.'));
  for (const n of needs) io.out(`  · ${needLabel(n, io.fr)}`);
  if (!(await io.ask(t('Je m’en occupe ? [O/n] ', 'Shall I take care of it? [Y/n] ')))) {
    if (opts.remember) rememberDeclined(needs.map((n) => n.id));
    io.out(t('D’accord, je n’installe rien. Pour le faire plus tard, lance npx rango-app setup.', 'OK, nothing installed. To do it later, run npx rango-app setup.'));
    io.out('');
    return false;
  }
  for (const n of needs) {
    io.out('');
    try { await fix(n, io); } catch (e: any) { io.err(`✗ ${e?.message ?? e}`); }
  }
  const left = findNeeds(needs.map((n) => n.id), probes);
  saveDeclined(declined().filter((id) => left.some((n) => n.id === id)));
  io.out('');
  if (left.length) {
    io.out(t('Il reste à faire', 'Still to do'));
    for (const n of left) io.out(`  · ${needLabel(n, io.fr)}`);
    io.out(t('Relance npx rango-app setup quand tu veux.', 'Run npx rango-app setup again whenever you like.'));
  } else io.out(t('✓ Tout est prêt.', '✓ All set.'));
  io.out('');
  return !left.length;
}

async function fix(n: Need, io: SetupIo) {
  const t = (fr: string, en: string) => (io.fr ? fr : en);
  if (n.id === 'system') return installSystem(n.tools, io);
  if (n.id === 'agent') {
    if (n.install) await installClaude(io);
    return signIn(n.agent, io);
  }
  let gh = ghPath();
  if (!gh) {
    io.out(t('Je télécharge GitHub CLI depuis github.com/cli/cli, rien que dans ton dossier…', 'Downloading GitHub CLI from github.com/cli/cli, into your folder only…'));
    try { gh = await installGh(); } catch (e: any) { throw new Error(t(`GitHub CLI pas installé (${e?.message ?? e}). Installe-le depuis https://cli.github.com, puis lance gh auth login.`, `GitHub CLI not installed (${e?.message ?? e}). Install it from https://cli.github.com, then run gh auth login.`)); }
    io.out(`✓ GitHub CLI · ${gh.replace(homedir(), '~')}`);
  }
  io.out(t('GitHub s’ouvre dans ton navigateur. Entre le code affiché ici, puis autorise GitHub CLI.', 'GitHub opens in your browser. Enter the code shown here, then authorize GitHub CLI.'));
  if (!ghLogin(gh)) throw new Error(t('GitHub pas connecté. Plus tard, lance gh auth login.', 'GitHub not signed in. Later, run gh auth login.'));
  io.out(t('✓ GitHub connecté', '✓ GitHub connected'));
}

async function installSystem(tools: SystemTool[], io: SetupIo) {
  const t = (fr: string, en: string) => (io.fr ? fr : en);
  const what = tools.join(io.fr ? ' et ' : ' and ');
  if (process.platform === 'darwin') {
    io.out(t(`Une fenêtre d’Apple s’ouvre pour installer ses outils de développement, avec ${what}. Clique sur Installer, j’attends la fin…`,
      `An Apple window opens to install its developer tools, which include ${what}. Click Install, I am waiting for it to finish…`));
    spawnSync('xcode-select', ['--install'], quiet);
    const end = Date.now() + 30 * 60_000;
    while (!tools.every((x) => realProbes.has(x)) && Date.now() < end) await new Promise((r) => setTimeout(r, 5000));
    if (!tools.every((x) => realProbes.has(x))) throw new Error(t(`${what} toujours absent. Lance xcode-select --install, puis relance.`, `${what} still missing. Run xcode-select --install, then try again.`));
    io.out(`✓ ${what}`);
    return;
  }
  const c = systemInstallCommand(tools, onPath, process.getuid?.() === 0);
  if (!c) throw new Error(t(`Je ne sais pas installer ${what} ici. Installe-les avec le gestionnaire de paquets de ton système, puis relance.`, `I cannot install ${what} here. Install them with your system's package manager, then try again.`));
  io.out(c.argv[0] === 'sudo'
    ? t(`J’installe ${what} (${c.shown}). Ton mot de passe peut être demandé…`, `Installing ${what} (${c.shown}). Your password may be asked…`)
    : t(`J’installe ${what} (${c.shown})…`, `Installing ${what} (${c.shown})…`));
  const r = spawnSync(c.argv[0], c.argv.slice(1), { stdio: 'inherit' });
  if (r.status !== 0 || !tools.every((x) => realProbes.has(x))) throw new Error(t(`${what} pas installé. Lance ${c.shown}, puis relance.`, `${what} not installed. Run ${c.shown}, then try again.`));
  io.out(`✓ ${what}`);
}

async function installClaude(io: SetupIo) {
  const t = (fr: string, en: string) => (io.fr ? fr : en);
  const byHand = t(`Lance curl -fsSL ${CLAUDE_INSTALLER} | bash, puis relance.`, `Run curl -fsSL ${CLAUDE_INSTALLER} | bash, then try again.`);
  io.out(t('J’installe Claude Code avec l’installeur officiel d’Anthropic, rien que dans ton dossier…', 'Installing Claude Code with Anthropic’s official installer, into your folder only…'));
  const res = await fetch(CLAUDE_INSTALLER, { signal: AbortSignal.timeout(60_000) }).catch(() => null);
  if (!res?.ok) throw new Error(t(`Impossible de joindre ${CLAUDE_INSTALLER}. ${byHand}`, `Could not reach ${CLAUDE_INSTALLER}. ${byHand}`));
  const r = spawnSync('bash', ['-s'], { input: await res.text(), stdio: ['pipe', 'inherit', 'inherit'], timeout: 15 * 60_000 });
  forgetAgentMisses();
  if (r.status !== 0 || !findAgent('claude')) throw new Error(t(`Claude Code pas installé. ${byHand}`, `Claude Code not installed. ${byHand}`));
  io.out(t('✓ Claude Code installé', '✓ Claude Code installed'));
}

function signIn(agent: AgentName, io: SetupIo) {
  const t = (fr: string, en: string) => (io.fr ? fr : en);
  const { cmd, env } = agentCommand(agent, process.env);
  io.out(agent === 'claude'
    ? t('Connexion à Claude Code. Connecte-toi avec ton compte Claude dans le navigateur.', 'Signing in to Claude Code. Sign in with your Claude account in the browser.')
    : t('Connexion à Codex. Connecte-toi avec ton compte ChatGPT dans le navigateur.', 'Signing in to Codex. Sign in with your ChatGPT account in the browser.'));
  spawnSync(cmd, agent === 'claude' ? ['auth', 'login'] : ['login'], { stdio: 'inherit', env });
  if (!realProbes.signedIn(agent, cmd)) throw new Error(agent === 'claude'
    ? t('Claude Code pas connecté. Plus tard, lance claude auth login.', 'Claude Code not signed in. Later, run claude auth login.')
    : t('Codex pas connecté. Plus tard, lance codex login.', 'Codex not signed in. Later, run codex login.'));
  io.out(agent === 'claude' ? t('✓ Claude Code connecté', '✓ Claude Code signed in') : t('✓ Codex connecté', '✓ Codex signed in'));
}
