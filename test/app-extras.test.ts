import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { contextFrom, localOutput } from '../src/app/runner.ts';
import { slashCommandsFrom } from '../src/app/commands.ts';
import { asidePrompt } from '../src/app/btw.ts';
import { usageFrom } from '../src/app/usage.ts';
import { createTerm, getTerm, closeTerm } from '../src/app/terminal.ts';
import { gitView, gitAction, folderChanges, workspaceLabel } from '../src/app/projects.ts';

test('context breakdown from get_context_usage, like Claude Code Desktop shows it', () => {
  // Shape answered by Claude Code 2.1 (trimmed).
  const c = contextFrom({ model: 'claude-opus-5-5', totalTokens: 625400, maxTokens: 1000000, percentage: 63, categories: [
    { id: 'system_prompt', name: 'System prompt', tokens: 4500, kind: 'used' },
    { id: 'messages', name: 'Messages', tokens: 578500, kind: 'used' },
    { id: 'autocompact_buffer', name: 'Autocompact buffer', tokens: 33000, kind: 'buffer' },
    { id: 'free_space', name: 'Free space', tokens: 341600, kind: 'free' },
    { name: 'broken' },
  ] });
  assert.equal(c.model, 'claude-opus-5-5');
  assert.equal(c.used, 625400);
  assert.equal(c.limit, 1000000);
  assert.equal(c.pct, 63);
  assert.equal(c.free, 341600);
  assert.equal(c.buffer, 33000);
  assert.deepEqual(c.categories.map((x) => [x.name, x.pct]), [['System prompt', 0.5], ['Messages', 57.9], ['Autocompact buffer', 3.3], ['Free space', 34.2]]);
  assert.deepEqual(contextFrom(null).categories, [], 'an unexpected answer gives an empty breakdown');
});

test('local command output: tags and terminal colors off, stderr apart', () => {
  assert.deepEqual(localOutput('<local-command-stdout>Compacted </local-command-stdout>'), { out: 'Compacted', err: '' });
  assert.deepEqual(localOutput([{ type: 'text', text: '<local-command-stdout>\x1b[1mCost\x1b[22m: $0.12</local-command-stdout><local-command-stderr>oops</local-command-stderr>' }]), { out: 'Cost: $0.12', err: 'oops' });
  assert.equal(localOutput('This session is being continued from a previous conversation'), null, 'the compaction summary is not output');
});

test('"/" menu: commands from initialize, terminal-only and retired ones left out', () => {
  const list = slashCommandsFrom([
    { name: 'review', description: 'Review the diff', argumentHint: '' },
    { name: 'humanizer:humanizer', description: '(humanizer) Rewrite text' },
    { name: 'code-review', description: 'Review', argumentHint: '[low|high]' },
    { name: 'color', description: 'Set the prompt bar color' },
    { name: '__remote-workflow', description: 'internal' },
    { name: 'extra-usage', description: 'Renamed to /usage-credits' },
    { name: 'agents', description: '(removed) Ask Claude to create subagents' },
    { name: 'review', description: 'duplicate' },
    { name: 'bad name', description: 'x' },
    null,
  ]);
  assert.deepEqual(list, [
    { name: 'review', description: 'Review the diff' },
    { name: 'humanizer:humanizer', description: '(humanizer) Rewrite text' },
    { name: 'code-review', description: 'Review', hint: '[low|high]' },
  ]);
  assert.deepEqual(slashCommandsFrom(undefined), []);
});

test('/btw: earlier questions of the aside go with a follow-up', () => {
  assert.equal(asidePrompt('why?'), 'why?');
  const p = asidePrompt('and then?', [{ q: 'what is X?', a: 'X is a cache.' }, { q: 'unanswered', a: '' }]);
  assert.match(p, /Q: what is X\?\nA: X is a cache\./);
  assert.doesNotMatch(p, /unanswered/);
  assert.match(p, /New side question: and then\?$/);
});

test('terminal: a real pseudo-terminal through the python helper, resizable', async () => {
  const prev = process.env.SHELL;
  process.env.SHELL = '/bin/sh';
  const meta = createTerm('shell', tmpdir(), 80, 24);
  const t = getTerm(meta.id)!;
  let out = '';
  t.listeners.add((d) => { if (d) out += d.toString(); });
  t.write('stty size; echo hm-$((40+2))\n');
  await new Promise((r) => setTimeout(r, 700));
  t.resize(120, 40);
  await new Promise((r) => setTimeout(r, 200));
  t.write('stty size\n');
  await new Promise((r) => setTimeout(r, 700));
  closeTerm(meta.id);
  process.env.SHELL = prev;
  assert.match(out, /24 80/, 'initial size applied');
  assert.match(out, /hm-42/, 'commands run in a real shell');
  assert.match(out, /40 120/, 'resize reaches the terminal');
});

test('git view: ahead/behind against GitHub-like origin, latest pushes, pull', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-git-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Ines', GIT_AUTHOR_EMAIL: 'i@example.invalid', GIT_COMMITTER_NAME: 'Ines', GIT_COMMITTER_EMAIL: 'i@example.invalid' };
  const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, env, stdio: 'pipe' });
  try {
    g(root, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
    g(root, 'clone', '-q', join(root, 'origin.git'), 'a');
    const a = join(root, 'a');
    writeFileSync(join(a, 'f.txt'), '1'); g(a, 'add', '.'); g(a, 'commit', '-qm', 'first'); g(a, 'push', '-q', 'origin', 'HEAD:main');
    g(root, 'clone', '-q', join(root, 'origin.git'), 'b');
    const b = join(root, 'b');
    writeFileSync(join(a, 'f.txt'), '2'); g(a, 'commit', '-qam', 'second from Ines'); g(a, 'push', '-q');
    const v = await gitView(b, { fetch: true });
    assert.equal(v.branch, 'main');
    assert.equal(v.behind, 1);
    assert.equal(v.ahead, 0);
    assert.equal(v.latest[0].author, 'Ines');
    assert.equal(v.log[0].subject, 'second from Ines');
    assert.equal(v.incoming, 1);
    const r = await gitAction(b, 'pull');
    assert.equal(r.ok, true, r.message);
    assert.equal((await gitView(b)).behind, 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('Pull brings the new commits of main, Push publishes the branch; conflicts leave nothing half-done', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-git-'));
  const id = { GIT_AUTHOR_NAME: 'Ines', GIT_AUTHOR_EMAIL: 'i@example.invalid', GIT_COMMITTER_NAME: 'Ines', GIT_COMMITTER_EMAIL: 'i@example.invalid' };
  const prev = Object.fromEntries(Object.keys(id).map((k) => [k, process.env[k]]));
  Object.assign(process.env, id);
  const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe' }).toString().trim();
  try {
    g(root, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
    g(root, 'clone', '-q', join(root, 'origin.git'), 'a');
    const a = join(root, 'a');
    writeFileSync(join(a, 'f.txt'), '1\n'); writeFileSync(join(a, 'g.txt'), 'x\n'); g(a, 'add', '.'); g(a, 'commit', '-qm', 'first'); g(a, 'push', '-q', 'origin', 'HEAD:main');
    g(root, 'clone', '-q', join(root, 'origin.git'), 'b');
    const b = join(root, 'b');
    g(b, 'switch', '-q', '-c', 'feat');

    // A branch with nothing of its own is not published.
    assert.equal((await gitAction(b, 'pull')).message, 'Déjà à jour.');
    assert.equal((await gitAction(b, 'push')).message, 'Rien à pousser.');
    assert.equal((await gitView(b)).upstream, null);

    writeFileSync(join(a, 'g.txt'), 'y\n'); g(a, 'commit', '-qam', 'main moved'); g(a, 'push', '-q');
    g(b, 'fetch', '-q'); // the view fetches at most every 30 s, and the pull above just did
    assert.equal((await gitAction(b, 'push')).message, 'Rien à pousser.', 'behind main with nothing of its own: still not published');
    writeFileSync(join(b, 'f.txt'), '1\nfeat\n'); g(b, 'commit', '-qam', 'feat work');
    let v = await gitView(b);
    assert.equal(v.behindDefault, 1);
    assert.equal(v.aheadDefault, 1);
    assert.equal(v.incoming, 1);
    assert.equal(v.pr, null);

    const r = await gitAction(b, 'pull');
    assert.equal(r.ok, true, r.message);
    assert.equal(r.message, 'Pull : 1 commit de main récupéré.');
    v = await gitView(b);
    assert.equal(v.behindDefault, 0);
    assert.equal(v.incoming, 0);
    assert.equal(v.upstream, null, 'Pull pushes nothing');
    const p = await gitAction(b, 'push');
    assert.equal(p.message, 'Branche publiée sur GitHub.');
    v = await gitView(b);
    assert.equal(v.upstream, 'origin/feat');
    assert.equal(v.ahead, 0);

    // Same line changed on both sides: the merge is aborted, the branch is as before.
    writeFileSync(join(a, 'g.txt'), 'main\n'); g(a, 'commit', '-qam', 'main g'); g(a, 'push', '-q');
    writeFileSync(join(b, 'g.txt'), 'feat\n'); g(b, 'commit', '-qam', 'feat g');
    const before = g(b, 'rev-parse', 'HEAD');
    const c = await gitAction(b, 'pull');
    assert.equal(c.ok, false);
    assert.match(c.message, /Conflits avec origin\/main/);
    assert.equal(g(b, 'rev-parse', 'HEAD'), before);
    assert.equal(g(b, 'status', '--porcelain'), '');

    // PR + merge refuses before touching GitHub: uncommitted files, or on main.
    writeFileSync(join(b, 'wip.txt'), 'wip');
    assert.match((await gitAction(b, 'merge')).message, /1 fichier non commité ne serait pas dans la PR/);
    assert.match((await gitAction(a, 'merge')).message, /Tu es sur main/);
  } finally {
    for (const [k, val] of Object.entries(prev)) { if (val === undefined) delete process.env[k]; else process.env[k] = val; }
    rmSync(root, { recursive: true, force: true });
  }
});

// gh stand-in, first on PATH: `pr view <branch>` answers from prs; anything else fails.
function fakeGhBin(root: string, prs: Record<string, object> = {}) {
  const bin = join(root, 'bin'); mkdirSync(bin);
  const cases = Object.entries(prs).map(([b, pr]) => `  "pr view ${b} "*) echo '${JSON.stringify(pr)}'; exit 0;;\n`).join('');
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\ncase "$* " in\n${cases}esac\necho "fake gh: no pull requests found ($*)" >&2\nexit 1\n`, { mode: 0o755 });
  return bin;
}
function gitSandbox(prs?: Record<string, object>) {
  const root = mkdtempSync(join(tmpdir(), 'hm-git-'));
  const id = { GIT_AUTHOR_NAME: 'Ines', GIT_AUTHOR_EMAIL: 'i@example.invalid', GIT_COMMITTER_NAME: 'Ines', GIT_COMMITTER_EMAIL: 'i@example.invalid' };
  const prev = Object.fromEntries([...Object.keys(id), 'PATH'].map((k) => [k, process.env[k]]));
  Object.assign(process.env, id);
  const bin = fakeGhBin(root, prs);
  process.env.PATH = `${bin}:${process.env.PATH}`;
  const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe' }).toString().trim();
  g(root, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  const clone = (name: string) => { g(root, 'clone', '-q', join(root, 'origin.git'), name); return join(root, name); };
  const done = () => {
    for (const [k, val] of Object.entries(prev)) { if (val === undefined) delete process.env[k]; else process.env[k] = val; }
    rmSync(root, { recursive: true, force: true });
  };
  return { root, bin, g, clone, done };
}

test('Push counts only the branch’s own commits; once squash-merged, Pull is refused and Start again from main carries the uncommitted files', async () => {
  const { g, clone, done } = gitSandbox();
  try {
    const a = clone('a');
    writeFileSync(join(a, 'f.txt'), '1\n'); writeFileSync(join(a, 'g.txt'), 'x\n'); g(a, 'add', '.'); g(a, 'commit', '-qm', 'first'); g(a, 'push', '-q', 'origin', 'HEAD:main');
    const b = clone('b');
    g(b, 'switch', '-q', '-c', 'feat');
    writeFileSync(join(b, 'f.txt'), '1\nfeat\n'); g(b, 'commit', '-qam', 'feat work'); g(b, 'push', '-q', '-u', 'origin', 'feat');

    // main moved; Pull merges it in: the merge commit is to push, main's own commit is not counted.
    writeFileSync(join(a, 'g.txt'), 'y\n'); g(a, 'commit', '-qam', 'main moved'); g(a, 'push', '-q');
    assert.equal((await gitAction(b, 'pull')).message, 'Pull : 1 commit de main récupéré.');
    assert.equal(g(b, 'rev-list', '--count', '@{u}..HEAD'), '2');
    let v = await gitView(b);
    assert.equal(v.ahead, 1);
    assert.equal(v.merged, null);
    assert.equal((await gitAction(b, 'push')).message, '1 commit poussé sur GitHub.');

    // Squash-merged on GitHub (what PR + merge does). No gh answer needed: git sees it.
    g(a, 'fetch', '-q'); g(a, 'merge', '-q', '--squash', 'origin/feat'); g(a, 'commit', '-qm', 'feat (#1)'); g(a, 'push', '-q');
    g(b, 'fetch', '-q');
    v = await gitView(b);
    assert.deepEqual(v.merged, { pr: null });
    assert.ok(v.aheadDefault > 0, 'not an ancestor of main: only the content says it is merged');

    // A commit after the merge is new work: the usual buttons again.
    writeFileSync(join(b, 'h.txt'), 'later\n'); g(b, 'add', '.'); g(b, 'commit', '-qm', 'after the merge');
    assert.equal((await gitView(b)).merged, null);
    g(b, 'reset', '-q', '--hard', 'HEAD~1');

    // Pull and PR + merge refuse: merging main there would only make commits to push.
    const before = g(b, 'rev-parse', 'HEAD');
    const p = await gitAction(b, 'pull');
    assert.equal(p.ok, false);
    assert.match(p.message, /déjà dans main : repars de main/);
    assert.match((await gitAction(b, 'merge')).message, /déjà dans main/);
    assert.equal(g(b, 'rev-parse', 'HEAD'), before);

    // An uncommitted file main also changed since: git refuses, nothing moves.
    writeFileSync(join(a, 'g.txt'), 'z\n'); g(a, 'commit', '-qam', 'main again'); g(a, 'push', '-q');
    writeFileSync(join(b, 'g.txt'), 'mine\n');
    const refused = await gitAction(b, 'restart');
    assert.equal(refused.ok, false);
    assert.match(refused.message, /ont aussi changé sur main/);
    assert.equal(g(b, 'branch', '--show-current'), 'feat');
    g(b, 'checkout', '--', 'g.txt');

    // Otherwise a new branch from main, the new and modified files along, the old branch kept.
    writeFileSync(join(b, 'wip.txt'), 'wip\n'); writeFileSync(join(b, 'f.txt'), '1\nfeat\nmore\n');
    const r = await gitAction(b, 'restart');
    assert.equal(r.ok, true, r.message);
    assert.equal(r.message, 'Nouvelle branche feat-2, partie de main, avec tes 2 fichiers non commités.');
    assert.equal(r.branch, 'feat-2');
    assert.equal(g(b, 'branch', '--show-current'), 'feat-2');
    assert.equal(g(b, 'rev-parse', 'HEAD'), g(b, 'rev-parse', 'origin/main'));
    assert.equal(g(b, 'status', '--porcelain'), 'M f.txt\n?? wip.txt');
    assert.equal(g(b, 'rev-parse', 'feat'), before, 'the old branch is kept as it was');
    v = await gitView(b);
    assert.equal(v.merged, null);
    assert.equal(v.upstream, null, 'not tracking main: the first Push publishes feat-2');
  } finally { done(); }
});

test('merged with a merge commit: without its PR, Pull fast-forwards and nothing is left to push; with its PR merged, the session follows the new branch', async () => {
  const { root, bin, g, clone, done } = gitSandbox({ feat2: { number: 7, url: 'https://github.com/o/r/pull/7', state: 'MERGED' } });
  symlinkSync(join(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prevState = process.env.HM_STATE_DIR;
  process.env.HM_STATE_DIR = join(root, 'state');
  try {
    const a = clone('a');
    writeFileSync(join(a, 'f.txt'), '1\n'); g(a, 'add', '.'); g(a, 'commit', '-qm', 'first'); g(a, 'push', '-q', 'origin', 'HEAD:main');
    const b = clone('b'), c = clone('c');
    g(b, 'switch', '-q', '-c', 'feat2'); writeFileSync(join(b, 'x.txt'), 'x\n'); g(b, 'add', '.'); g(b, 'commit', '-qm', 'x'); g(b, 'push', '-q', '-u', 'origin', 'feat2');
    g(c, 'switch', '-q', '-c', 'feat3'); writeFileSync(join(c, 'y.txt'), 'y\n'); g(c, 'add', '.'); g(c, 'commit', '-qm', 'y'); g(c, 'push', '-q', '-u', 'origin', 'feat3');
    g(a, 'fetch', '-q'); g(a, 'merge', '-q', '--no-ff', '--no-edit', 'origin/feat2'); g(a, 'merge', '-q', '--no-ff', '--no-edit', 'origin/feat3'); g(a, 'push', '-q');

    // feat3, no PR known: its tip is in main, like a new branch. Pull fast-forwards to main.
    let v = await gitView(c, { fetch: true });
    assert.equal(v.merged, null);
    assert.equal(v.aheadDefault, 0);
    assert.equal((await gitAction(c, 'pull')).ok, true);
    assert.equal(g(c, 'rev-list', '--count', '@{u}..HEAD'), '3', 'the old counter: two merge commits and feat2’s commit');
    assert.equal((await gitView(c)).ahead, 0, 'main’s merge commits are not the branch’s to push');
    assert.match((await gitAction(c, 'push')).message, /Branche mise à jour sur GitHub \(rien de neuf/);

    // feat2: gh says its PR is merged.
    v = await gitView(b, { fetch: true });
    assert.deepEqual(v.merged, { pr: 7 });
    assert.equal(v.pr?.state, 'MERGED');
    assert.match((await gitAction(b, 'pull')).message, /déjà dans main/);

    // Start again from main: the session working in that folder follows the new branch.
    const { openProject } = await import('../src/app/projects.ts');
    const { createSession, followBranch } = await import('../src/app/runner.ts');
    const proj = await openProject(b);
    const s = createSession(proj.id, 'claude', false);
    assert.equal(s.meta.branch, 'feat2');
    const r = await gitAction(proj.path, 'restart');
    assert.equal(r.message, 'Nouvelle branche feat2-2, partie de main.');
    followBranch(proj.path, r.branch!);
    assert.equal(s.meta.branch, 'feat2-2');
    assert.match((s.items.at(-1) as any).text, /feat2 était déjà fusionnée : la suite se fait sur la nouvelle branche feat2-2/);
    assert.equal((await gitView(b)).merged, null);
  } finally {
    if (prevState === undefined) delete process.env.HM_STATE_DIR; else process.env.HM_STATE_DIR = prevState;
    done();
  }
});

test('Changes: what is not committed yet, and what the branch brings that main does not have', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-chg-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Ines', GIT_AUTHOR_EMAIL: 'i@example.invalid', GIT_COMMITTER_NAME: 'Ines', GIT_COMMITTER_EMAIL: 'i@example.invalid' };
  const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, env, stdio: 'pipe' });
  try {
    g(root, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
    g(root, 'clone', '-q', join(root, 'origin.git'), 'b');
    const b = join(root, 'b');
    writeFileSync(join(b, 'f.txt'), '1\n'); g(b, 'add', '.'); g(b, 'commit', '-qm', 'first'); g(b, 'push', '-q', 'origin', 'HEAD:main');
    let c = folderChanges(b);
    assert.deepEqual([c.files.length, c.branch], [0, null], 'nothing on main');

    g(b, 'switch', '-q', '-c', 'feat');
    writeFileSync(join(b, 'f.txt'), '1\n2\n'); writeFileSync(join(b, 'new.txt'), 'n\n'); g(b, 'add', '.'); g(b, 'commit', '-qm', 'feat work');
    c = folderChanges(b);
    assert.equal(c.files.length, 0, 'committed: nothing left uncommitted');
    assert.equal(c.branch?.base, 'main');
    assert.equal(c.branch?.commits, 1);
    assert.deepEqual(c.branch?.files.map((f) => [f.path, f.status, f.plus]), [['f.txt', 'M', 1], ['new.txt', 'A', 1]]);
    assert.match(c.branch!.diff, /\+2/);

    writeFileSync(join(b, 'f.txt'), '1\n2\n3\n'); writeFileSync(join(b, 'wip.txt'), 'w\n');
    c = folderChanges(b);
    assert.deepEqual(c.files.map((f) => [f.path, f.status]), [['f.txt', 'M'], ['wip.txt', 'A']]);
    assert.match(c.diff, /\+3/);
    assert.match(c.diff, /\+\+\+ b\/wip\.txt/);
    assert.equal(c.branch?.files.length, 2, 'the branch part leaves uncommitted work out');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('repo discovery: finds git repos under home, newest first, skips dot and dependency folders; a link reuses the local copy', async () => {
  const { discoverRepos, openProject } = await import('../src/app/projects.ts');
  const home = mkdtempSync(join(tmpdir(), 'hm-home-'));
  const prev = { home: process.env.HOME, state: process.env.HM_STATE_DIR };
  process.env.HOME = home; process.env.HM_STATE_DIR = join(home, '.state');
  try {
    const mk = (rel: string, remote?: string) => {
      const d = join(home, rel);
      execFileSync('git', ['init', '-q', d]);
      if (remote) execFileSync('git', ['-C', d, 'remote', 'add', 'origin', remote]);
      return d;
    };
    mk('code/alpha', 'git@github.com:ines/alpha.git');
    await new Promise((r) => setTimeout(r, 20));
    const beta = mk('code/team/beta');
    mk('.hidden/gamma');
    mk('code/alpha2/node_modules/dep');
    const repos = discoverRepos(true);
    const names = repos.map((r) => r.name);
    assert.ok(names.includes('alpha') && names.includes('beta'), names.join(','));
    assert.ok(!names.includes('gamma') && !names.includes('dep'), 'dot and dependency folders skipped');
    assert.equal(repos[0].path, beta, 'newest activity first');
    assert.equal(repos.find((r) => r.name === 'alpha')!.remote, 'github.com/ines/alpha');
    const p = await openProject('https://github.com/ines/alpha');
    assert.equal(p.path, join(home, 'code/alpha'), 'the existing clone is opened, not cloned again');
  } finally {
    process.env.HOME = prev.home;
    if (prev.state === undefined) delete process.env.HM_STATE_DIR; else process.env.HM_STATE_DIR = prev.state;
    rmSync(home, { recursive: true, force: true });
  }
});

test('installed app: Chromium web app ids are derived like Chrome does', async () => {
  const { webAppId, appIdForPort } = await import('../src/app/pwa.ts');
  // Ids of apps Chrome preinstalls, checked against a real profile.
  assert.equal(webAppId('https://www.youtube.com/?feature=ytca'), 'agimnkijcaahngcdmfeangaknmldooml');
  assert.equal(webAppId('https://mail.google.com/mail/?usp=installed_webapp'), 'fmgjjmmmlfnkbppncabfkddbjimcfncm');
  assert.equal(webAppId('https://drive.google.com/?lfhs=2'), 'aghbiahbpaijignceidepookljebhfak');
  assert.equal(appIdForPort(7490), webAppId('http://127.0.0.1:7490/'));
});

test('git graph: main as trunk, branches at their fork commit, behind-GitHub copies and empty worktrees handled', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-graph-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' };
  const g = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { env, encoding: 'utf8' });
  const commit = (cwd: string, f: string) => { writeFileSync(join(cwd, f), f); g(cwd, 'add', '.'); g(cwd, 'commit', '-qm', f); };
  try {
    const origin = join(root, 'o.git'), a = join(root, 'a'), b = join(root, 'b');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    execFileSync('git', ['clone', '-q', origin, a], { env });
    for (const f of ['1', '2', '3']) commit(a, f);
    g(a, 'branch', 'feat'); // a local copy that will fall behind GitHub
    commit(a, '4');
    g(a, 'push', '-q', 'origin', 'main');
    execFileSync('git', ['clone', '-q', origin, b], { env });
    g(b, 'checkout', '-q', '-b', 'feat', g(a, 'rev-parse', 'feat').trim());
    commit(b, 'f1'); commit(b, 'f2');
    g(b, 'push', '-q', 'origin', 'feat');
    g(a, 'fetch', '-q', 'origin');
    g(a, 'worktree', 'add', '-q', '-b', 'hm/empty', join(a, '.hm', 'worktrees', 'empty'));
    g(a, 'worktree', 'add', '-q', '-b', 'hm/busy', join(a, '.hm', 'worktrees', 'busy'));
    writeFileSync(join(a, '.hm', 'worktrees', 'busy', 'wip.txt'), 'x');
    const { graph } = await gitView(a);
    assert.deepEqual(graph.trunk.map((t) => t.subject), ['1', '2', '3', '4']);
    const by = Object.fromEntries(graph.branches.map((x) => [x.name, x]));
    assert.deepEqual([by['hm/empty']?.worktree, by['hm/empty']?.ahead, by['hm/empty']?.dirty], [true, 0, 0], 'an empty worktree still shows, from every session');
    assert.equal(by['hm/busy'].dirty, 1);
    assert.equal(by['hm/busy'].worktree, true);
    assert.deepEqual([by.feat.ahead, by.feat.behind, by.feat.fork, by.feat.pushed, by.feat.subject], [2, 1, 2, true, 'f2'], 'what GitHub has, forked at commit 3');
    assert.ok(graph.branches.indexOf(by['hm/busy']) < graph.branches.indexOf(by.feat), 'latest fork on top: lines never cross');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('git graph: a branch squash-merged on GitHub leaves the list, local copy or not; one with work since stays', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-graph-sq-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' };
  const g = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { env, encoding: 'utf8' });
  const commit = (cwd: string, f: string) => { writeFileSync(join(cwd, f), f); g(cwd, 'add', '.'); g(cwd, 'commit', '-qm', f); };
  try {
    const origin = join(root, 'o.git'), a = join(root, 'a');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    execFileSync('git', ['clone', '-q', origin, a], { env });
    commit(a, '1');
    g(a, 'push', '-q', 'origin', 'main');
    for (const b of ['hm/done', 'hm/more']) {
      g(a, 'checkout', '-q', '-b', b, 'main');
      commit(a, `${b.slice(3)}-1`); commit(a, `${b.slice(3)}-2`);
      g(a, 'push', '-q', 'origin', b);
    }
    // GitHub's "Squash and merge" of both, then hm/more gets a commit of its own.
    g(a, 'checkout', '-q', 'main');
    for (const b of ['hm/done', 'hm/more']) { g(a, 'merge', '-q', '--squash', b); g(a, 'commit', '-qm', `${b} (#1)`); }
    g(a, 'push', '-q', 'origin', 'main');
    g(a, 'checkout', '-q', 'hm/more'); commit(a, 'more-3'); g(a, 'checkout', '-q', 'main');
    const names = async () => (await gitView(a)).graph.branches.map((x) => x.name).sort();
    assert.deepEqual(await names(), ['hm/more'], 'merged: gone, though its commits are not main ancestors');
    g(a, 'branch', '-D', 'hm/done'); // what deleting the session does: GitHub keeps its copy
    assert.deepEqual(await names(), ['hm/more']);
    g(a, 'worktree', 'add', '-q', join(a, '.hm', 'worktrees', 'done'), 'origin/hm/done', '-b', 'hm/done');
    assert.deepEqual(await names(), ['hm/done', 'hm/more'], 'a worktree of this folder always shows');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('clone of a private repo: signed in without access says to ask the owner; signed out says to log in; never a prompt', async () => {
  const { openProject } = await import('../src/app/projects.ts');
  const dir = mkdtempSync(join(tmpdir(), 'hm-clone-'));
  const bin = join(dir, 'bin');
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  execFileSync('mkdir', ['-p', bin]);
  // GitHub's answers to an account without access: "not found", from gh and from git.
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nfor a in "$@"; do [ "$a" = clone ] && { echo "remote: Repository not found." >&2; echo "fatal: repository 'https://github.com/owner/secret.git/' not found" >&2; exit 128; }; done\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  const fakeGh = (login: string) => writeFileSync(join(bin, 'gh'), `#!/bin/sh\nif [ "$1" = api ]; then ${login ? `echo ${login}; exit 0` : 'echo "gh auth login" >&2; exit 4'}; fi\necho "GraphQL: Could not resolve to a Repository with the name 'owner/secret'." >&2; exit 1\n`, { mode: 0o755 });
  const prev = { path: process.env.PATH, ws: process.env.HM_WORKSPACE, state: process.env.HM_STATE_DIR };
  process.env.PATH = `${bin}:${prev.path}`; process.env.HM_WORKSPACE = join(dir, 'ws'); process.env.HM_STATE_DIR = join(dir, 'state');
  try {
    fakeGh('teammate');
    await assert.rejects(openProject('owner/secret'), (e: any) => {
      assert.equal(e.code, 'HM_REPO_NO_ACCESS');
      assert.match(e.message, /teammate n’a pas accès à owner\/secret/);
      assert.match(e.message, /https:\/\/github\.com\/owner\/secret\/settings\/access/);
      assert.match(e.next, /ask owner to add teammate to owner\/secret, then paste/);
      return true;
    });
    fakeGh('');
    await assert.rejects(openProject('owner/secret'), (e: any) => {
      assert.equal(e.code, 'HM_CLONE_FAILED');
      assert.match(e.message, /pas connecté à GitHub/);
      return true;
    });
  } finally {
    process.env.PATH = prev.path;
    for (const [k, v] of [['HM_WORKSPACE', prev.ws], ['HM_STATE_DIR', prev.state]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('private repo: Invite adds the GitHub account; the join accepts that invitation and clones', async () => {
  const { addCollaborator } = await import('../src/app/repo-access.ts');
  const { openProject } = await import('../src/app/projects.ts');
  const dir = mkdtempSync(join(tmpdir(), 'hm-invite-'));
  const bin = join(dir, 'bin');
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  execFileSync('mkdir', ['-p', bin]);
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nfor a in "$@"; do [ "$a" = clone ] && { echo "remote: Repository not found." >&2; exit 128; }; done\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  // GitHub as gh shows it: 201 when an invitation is sent, 204 when already a collaborator.
  writeFileSync(join(bin, 'gh'), `#!/bin/sh
case "$*" in
  *"collaborators/newbie"*) echo "HTTP/2.0 201 Created"; exit 0;;
  *"collaborators/already"*) echo "HTTP/2.0 204 No Content"; exit 0;;
  *"collaborators/"*) echo "HTTP/2.0 404 Not Found"; echo "gh: Not Found (HTTP 404)" >&2; exit 1;;
  "api user/repository_invitations --jq"*) printf '7\\tother/repo\\n42\\tOwner/Secret\\n'; exit 0;;
  "api -X PATCH user/repository_invitations/42 --silent") touch "${dir}/accepted"; exit 0;;
  "repo clone owner/secret "*) [ -f "${dir}/accepted" ] || { echo "GraphQL: Could not resolve to a Repository" >&2; exit 1; }; "${realGit}" init -q "$4" && "${realGit}" -C "$4" remote add origin https://github.com/owner/secret.git; exit 0;;
esac
exit 1
`, { mode: 0o755 });
  const prev = { path: process.env.PATH, ws: process.env.HM_WORKSPACE, state: process.env.HM_STATE_DIR };
  process.env.PATH = `${bin}:${prev.path}`; process.env.HM_WORKSPACE = join(dir, 'ws'); process.env.HM_STATE_DIR = join(dir, 'state');
  try {
    assert.equal(await addCollaborator('owner/secret', 'newbie'), 'invited');
    assert.equal(await addCollaborator('owner/secret', 'already'), 'member');
    assert.equal(await addCollaborator('owner/secret', 'ghost'), 'failed');
    assert.equal(await addCollaborator('owner/secret', 'Inès D'), 'failed', 'not a GitHub username: gh is not called');
    const notes: string[] = [];
    const p = await openProject('owner/secret', (l) => notes.push(l));
    assert.equal(p.remote, 'github.com/owner/secret');
    assert.deepEqual(notes, ['invitation GitHub à owner/secret acceptée']);
  } finally {
    process.env.PATH = prev.path;
    for (const [k, v] of [['HM_WORKSPACE', prev.ws], ['HM_STATE_DIR', prev.state]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('new repo from the page: folder with git and a first commit, then published on GitHub with gh', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-newrepo-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(join(import.meta.dirname, 'fixtures', 'fake-gh.mjs'), join(bin, 'gh'));
  const hub = join(root, 'github');
  // GitHub stand-in: both addresses gh may give land in the local bare repos; SSH can be cut.
  const gitconfig = join(root, 'gitconfig');
  const setSsh = (ok: boolean) => writeFileSync(gitconfig, `[user]\n\tname = Test\n\temail = test@example.invalid\n[url "${ok ? hub : join(root, 'no-ssh')}/"]\n\tinsteadOf = git@github.com:tester/\n[url "${hub}/"]\n\tinsteadOf = https://github.com/tester/\n`);
  setSsh(true);
  const prev = { path: process.env.PATH, ws: process.env.HM_WORKSPACE, st: process.env.HM_STATE_DIR, gh: process.env.FAKE_GH_DIR, gc: process.env.GIT_CONFIG_GLOBAL };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.HM_WORKSPACE = join(root, 'ws'); process.env.HM_STATE_DIR = join(root, 'state'); process.env.FAKE_GH_DIR = hub; process.env.GIT_CONFIG_GLOBAL = gitconfig;
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
  try {
    const { createLocalRepo, publishProject, listProjects } = await import('../src/app/projects.ts');
    await assert.rejects(createLocalRepo('../escape'), { code: 'HM_BAD_NAME' });
    const made = await createLocalRepo('  mon projet  ');
    assert.equal(made.project.name, 'mon-projet', 'spaces become dashes');
    assert.equal(made.project.path, join(root, 'ws', 'mon-projet'));
    assert.equal(made.project.remote, null);
    assert.equal(made.note, undefined);
    assert.equal(git(made.project.path, 'log', '--format=%s'), 'Initial commit');
    assert.equal(git(made.project.path, 'branch', '--show-current'), 'main');
    assert.ok(listProjects().some((p) => p.id === made.project.id), 'opened as a project');
    await assert.rejects(createLocalRepo('mon-projet'), { code: 'HM_REPO_EXISTS' });

    await assert.rejects(publishProject(made.project.id, { name: 'taken' }), { code: 'HM_GH_NAME_TAKEN' });
    const pub = await publishProject(made.project.id, { visibility: 'private' });
    assert.equal(pub.url, 'https://github.com/tester/mon-projet');
    assert.equal(pub.project.remote, 'github.com/tester/mon-projet');
    assert.equal(git(join(hub, 'mon-projet.git'), 'log', '--format=%s', 'main'), 'Initial commit', 'the branch was pushed');
    assert.equal(git(made.project.path, 'config', 'remote.origin.url'), 'git@github.com:tester/mon-projet.git', 'SSH works: the user’s protocol is kept');
    const again = await publishProject(made.project.id);
    assert.equal(again.url, 'https://github.com/tester/mon-projet', 'already published: nothing to do, no error');

    // SSH key behind a passphrase the app cannot unlock: the push goes through HTTPS with gh.
    setSsh(false);
    const second = await createLocalRepo('deux');
    const pub2 = await publishProject(second.project.id);
    assert.equal(git(join(hub, 'deux.git'), 'log', '--format=%s', 'main'), 'Initial commit');
    assert.equal(git(second.project.path, 'config', 'remote.origin.url'), 'https://github.com/tester/deux.git');
    assert.match(git(second.project.path, 'config', '--local', '--get-all', 'credential.https://github.com.helper'), /^\n?!.*gh auth git-credential$/m, 'gh gives git its credentials, for this repo only');
    assert.equal(pub2.project.remote, 'github.com/tester/deux');

    // A publish cut short by an older version: GitHub repo made, origin set, nothing pushed. Publish picks it up.
    setSsh(true);
    const third = await createLocalRepo('trois');
    execFileSync('git', ['init', '-q', '--bare', join(hub, 'trois.git')]);
    git(third.project.path, 'remote', 'add', 'origin', 'git@github.com:tester/trois.git');
    const pub3 = await publishProject(third.project.id);
    assert.equal(pub3.url, 'https://github.com/tester/trois');
    assert.equal(git(join(hub, 'trois.git'), 'log', '--format=%s', 'main'), 'Initial commit');

    // origin elsewhere than GitHub: left alone.
    const fourth = await createLocalRepo('quatre');
    git(fourth.project.path, 'remote', 'add', 'origin', 'https://gitlab.com/x/quatre.git');
    await assert.rejects(publishProject(fourth.project.id), { code: 'HM_HAS_ORIGIN' });

    // No gh at all: a PATH with git only, so the real gh can never be reached from a test.
    const gitOnly = join(root, 'git-only'); mkdirSync(gitOnly);
    symlinkSync(execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim(), join(gitOnly, 'git'));
    process.env.PATH = gitOnly;
    const other = await createLocalRepo('sans-gh');
    await assert.rejects(publishProject(other.project.id), { code: 'HM_GH_MISSING' });
  } finally {
    process.env.PATH = prev.path; process.env.HM_WORKSPACE = prev.ws; process.env.HM_STATE_DIR = prev.st; process.env.FAKE_GH_DIR = prev.gh;
    if (prev.gc === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = prev.gc;
    rmSync(root, { recursive: true, force: true });
  }
});

test('inviting on a private repo: the GitHub login is checked before any line is made', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-ghuser-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(join(import.meta.dirname, 'fixtures', 'fake-gh.mjs'), join(bin, 'gh'));
  const prev = process.env.PATH;
  process.env.PATH = `${bin}:${process.env.PATH}`;
  try {
    const { githubUserExists } = await import('../src/app/repo-access.ts');
    assert.equal(await githubUserExists('petit alex'), false, 'a first name with a space is no login');
    assert.equal(await githubUserExists('ghost'), false, 'GitHub answers 404');
    assert.equal(await githubUserExists('octocat'), true);
    const gitOnly = join(root, 'git-only'); mkdirSync(gitOnly);
    process.env.PATH = gitOnly;
    assert.equal(await githubUserExists('octocat'), null, 'no gh: cannot tell, the invitation is not blocked');
  } finally { process.env.PATH = prev; rmSync(root, { recursive: true, force: true }); }
});

test('hubs follow app updates: the process on a hub port is found, and only a hub of that port is stopped', async () => {
  const { listenerPid, isHubProcess } = await import('../src/app/teams.ts');
  const { older } = await import('../src/client/transport.ts');
  assert.equal(older('0.3.14', '0.3.17'), true);
  assert.equal(older('0.3.17', '0.3.17'), false);
  assert.equal(older('0.4.0', '0.3.17'), false);
  const { createServer } = await import('node:net');
  const srv = createServer().listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const port = (srv.address() as any).port;
  try {
    const pid = listenerPid(port);
    if (pid !== null) assert.equal(pid, process.pid, 'this test process listens there');
    assert.equal(isHubProcess(process.pid, port), false, 'not a hub: never stopped');
  } finally { srv.close(); }
});

test('plan usage from get_usage: the named limits in order, codenames and empty ones left out', () => {
  const u = usageFrom({ subscription_type: 'max', rate_limits_available: true, rate_limits: {
    seven_day: { utilization: 42.4, resets_at: '2026-12-01T18:00:00+00:00' }, five_hour: { utilization: 24, resets_at: '2026-12-01T15:50:00+00:00' },
    seven_day_opus: null, tangelo: { utilization: 99 }, seven_day_sonnet: { utilization: 130 },
  } });
  assert.deepEqual(u, { plan: 'max', limits: [
    { id: 'five_hour', pct: 24, resetsAt: '2026-12-01T15:50:00+00:00' },
    { id: 'seven_day', pct: 42, resetsAt: '2026-12-01T18:00:00+00:00' },
    { id: 'seven_day_sonnet', pct: 100, resetsAt: null },
  ] });
  assert.equal(usageFrom({ rate_limits_available: false, rate_limits: {} }), null, 'an API key has no plan limits');
  assert.equal(usageFrom({ rate_limits: { tangelo: { utilization: 3 } } }), null);
  assert.equal(usageFrom(null), null);
});

test('new repos go to HM_WORKSPACE, and the page names that folder (~/tphub, not ~/rango)', () => {
  const prev = process.env.HM_WORKSPACE;
  try {
    delete process.env.HM_WORKSPACE;
    assert.equal(workspaceLabel(), '~/rango');
    process.env.HM_WORKSPACE = join(homedir(), 'tphub');
    assert.equal(workspaceLabel(), '~/tphub');
    process.env.HM_WORKSPACE = '/srv/repos/';
    assert.equal(workspaceLabel(), '/srv/repos');
  } finally { if (prev === undefined) delete process.env.HM_WORKSPACE; else process.env.HM_WORKSPACE = prev; }
});
