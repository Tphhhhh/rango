import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, symlinkSync, mkdirSync, writeFileSync, chmodSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

test('runner: Claude permission prompts go to the page and back (stream-json control protocol)', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-run-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prev = { path: process.env.PATH, s: process.env.HM_STATE_DIR };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.HM_STATE_DIR = join(root, 'state');
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  try {
    const { openProject } = await import('../src/app/projects.ts');
    const { createSession } = await import('../src/app/runner.ts');
    const p = await openProject(repo);
    const s = createSession(p.id, 'claude', false);
    const seen: string[] = [];
    const waitFor = (pred: () => boolean) => new Promise<void>((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { if (pred()) { clearInterval(i); res(); } else if (Date.now() - t0 > 5000) { clearInterval(i); rej(new Error('timeout: ' + seen.join(','))); } }, 20); });
    s.listeners.add((ev: any) => { if (ev.item) seen.push(ev.item.kind); });
    s.send('nettoie le build');
    await waitFor(() => s.meta.status === 'permission');
    const perm = s.items.find((x: any) => x.kind === 'permission') as any;
    assert.equal(perm.summary, 'rm -rf build');
    assert.equal(perm.status, 'pending');
    assert.equal(s.answerPermission(perm.id, true), true);
    await waitFor(() => s.meta.status === 'idle');
    const tool = s.items.find((x: any) => x.kind === 'tool') as any;
    assert.equal(tool.status, 'done');
    assert.equal(tool.output, 'removed');
    assert.ok(s.items.some((x: any) => x.kind === 'assistant' && x.text === 'Fait.'));
    assert.equal(s.meta.agentSessionId, 'fake-session-1', 'session id kept for --resume');

    // Text streamed next to a tool call in the same message is shown once.
    s.send('stream please');
    await waitFor(() => s.meta.status === 'idle' && s.items.filter((x: any) => x.kind === 'turn').length === 2);
    const texts = s.items.filter((x: any) => x.kind === 'assistant' && x.text === 'Bonjour');
    assert.equal(texts.length, 1, 'no duplicate of streamed text');
    assert.ok(!s.items.some((x: any) => x.kind === 'assistant' && x.streaming), 'no streaming leftover');
    assert.equal((s.items.find((x: any) => x.kind === 'tool' && x.name === 'Read') as any).summary, 'a.txt');

    // Images: sent to Claude as base64 image blocks, stored, listed on the user item.
    const { checkImages, imagePath } = await import('../src/app/runner.ts');
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    s.send('regarde', checkImages([{ mediaType: 'image/png', data: png }]));
    await waitFor(() => s.meta.status === 'idle' && s.items.filter((x: any) => x.kind === 'turn').length === 3);
    assert.ok(s.items.some((x: any) => x.kind === 'assistant' && x.text === 'images:image/png text:regarde'));
    const u = s.items.filter((x: any) => x.kind === 'user').at(-1) as any;
    assert.equal(u.images.length, 1);
    assert.ok(imagePath(s.meta.id, u.images[0]), 'image stored next to the session');
    assert.equal(imagePath(s.meta.id, '../secret.png'), null, 'no path traversal');
    assert.throws(() => checkImages([{ mediaType: 'image/svg+xml', data: png }]), /Format/);
    assert.throws(() => checkImages([{ mediaType: 'image/png', data: 'pas du base64!' }]), /illisible/);
    s.stop();
    await new Promise((r) => setTimeout(r, 400)); // let the debounced save land in the temp state dir
  } finally {
    process.env.PATH = prev.path; if (prev.s === undefined) delete process.env.HM_STATE_DIR; else process.env.HM_STATE_DIR = prev.s;
    rmSync(root, { recursive: true, force: true });
  }
});

test('runner: model picked at start (--model), switched mid-conversation (set_model), refused model rolled back', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-run-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prev = { path: process.env.PATH, s: process.env.HM_STATE_DIR };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.HM_STATE_DIR = join(root, 'state');
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  try {
    const { openProject } = await import('../src/app/projects.ts');
    const { createSession } = await import('../src/app/runner.ts');
    const p = await openProject(repo);
    assert.throws(() => createSession(p.id, 'claude', false, '--dangerously-skip-permissions'), /invalide/);
    const s = createSession(p.id, 'claude', false, 'small');
    assert.equal(s.meta.model, 'small');
    const turns = () => s.items.filter((x: any) => x.kind === 'turn').length;
    const waitFor = (pred: () => boolean) => new Promise<void>((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { if (pred()) { clearInterval(i); res(); } else if (Date.now() - t0 > 5000) { clearInterval(i); rej(new Error('timeout')); } }, 20); });

    s.send('stream 1');
    await waitFor(() => turns() === 1);
    assert.equal(s.meta.context?.model, 'small', 'claude started with --model');

    s.configure({ model: 'big' }, 'Modèle : Big 2');
    s.configure({ model: 'claude-big-1' }, 'Modèle : Big 1'); // a second change in a row rewrites the same line
    const notes = s.items.filter((x: any) => x.kind === 'note' && x.icon === 'model') as any[];
    assert.equal(notes.length, 1);
    assert.equal(notes[0].text, 'Modèle : Big 1');
    s.send('stream 2');
    await waitFor(() => turns() === 2);
    assert.equal(s.meta.context?.model, 'claude-big-1', 'same process, new model (set_model)');

    s.configure({ model: 'nope' });
    await waitFor(() => s.items.some((x: any) => x.kind === 'error'));
    assert.equal(s.meta.model, 'claude-big-1', 'refused model rolled back');
    assert.match((s.items.find((x: any) => x.kind === 'error') as any).text, /nope/);

    s.configure({ model: null });
    assert.equal(s.meta.model, undefined);
    s.stop();
    await new Promise((r) => setTimeout(r, 400));
  } finally {
    process.env.PATH = prev.path; if (prev.s === undefined) delete process.env.HM_STATE_DIR; else process.env.HM_STATE_DIR = prev.s;
    rmSync(root, { recursive: true, force: true });
  }
});

test('models: asked of the CLI, aliases first, flags never offered', async () => {
  const { claudeModelsFrom, codexModelsFrom, validModel } = await import('../src/app/models.ts');
  for (const ok of ['sonnet', 'claude-opus-5-5', 'sonnet[1m]', 'gpt-6.2-sol']) assert.ok(validModel(ok), ok);
  for (const bad of ['--model', '-m', '', 'a b', 'x;rm', 42, null]) assert.ok(!validModel(bad), String(bad));

  const raw = [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5', description: 'Best' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' },
    { value: 'claude-opus-4-8', resolvedModel: 'claude-opus-4-8', displayName: 'Opus 4.8' },
  ];
  const c = claudeModelsFrom(raw);
  assert.deepEqual([c.default.label, c.default.resolved], ['Opus 5.5', 'claude-opus-5-5']);
  assert.deepEqual(c.models.map((m) => [m.value, m.main]), [['opus', true], ['sonnet', true], ['claude-opus-4-8', false]]);
  assert.equal(claudeModelsFrom(raw, 'sonnet').default.label, 'Sonnet 5.5', 'settings model wins over the recommended default');

  const x = codexModelsFrom({ models: [
    { slug: 'b', display_name: 'B', priority: 2, visibility: 'list' },
    { slug: 'hidden', priority: 0, visibility: 'hide' },
    { slug: 'a', display_name: 'A', priority: 1, visibility: 'list' },
  ] }, 'b');
  assert.deepEqual(x.models.map((m) => m.value), ['a', 'b']);
  assert.deepEqual([x.default.resolved, x.default.label], ['b', 'B']);

  // Live path: the fake claude answers `initialize` like the real CLI.
  const root = mkdtempSync(join(tmpdir(), 'hm-models-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prev = { path: process.env.PATH, cfg: process.env.CLAUDE_CONFIG_DIR };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.CLAUDE_CONFIG_DIR = join(root, 'claude-config'); // no settings.json: no configured model
  try {
    const { modelsFor, modelLabel } = await import('../src/app/models.ts');
    const list = await modelsFor('claude');
    assert.equal(list.fallback, undefined);
    assert.deepEqual(list.models.map((m) => m.value), ['big', 'small', 'claude-big-1'], 'the --evil entry is dropped');
    assert.equal(list.default.label, 'Big 2');
    assert.equal(await modelLabel('claude', 'small'), 'Small 2');
    assert.equal(await modelLabel('claude', undefined), 'Big 2');
  } finally {
    process.env.PATH = prev.path;
    if (prev.cfg === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = prev.cfg;
    rmSync(root, { recursive: true, force: true });
  }
});

test('runner: effort picked at start, changed live (apply_flag_settings), back to the default; Codex gets it with -c', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-run-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prev = { path: process.env.PATH, s: process.env.HM_STATE_DIR };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.HM_STATE_DIR = join(root, 'state');
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  try {
    const { openProject } = await import('../src/app/projects.ts');
    const { createSession } = await import('../src/app/runner.ts');
    const p = await openProject(repo);
    assert.throws(() => createSession(p.id, 'claude', false, null, '--max'), /invalide/);
    const s = createSession(p.id, 'claude', false, null, 'high');
    const waitFor = (pred: () => boolean) => new Promise<void>((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { if (pred()) { clearInterval(i); res(); } else if (Date.now() - t0 > 5000) { clearInterval(i); rej(new Error('timeout')); } }, 20); });
    const ask = async () => {
      const n = s.items.filter((x: any) => x.kind === 'turn').length;
      s.send('effort?');
      await waitFor(() => s.items.filter((x: any) => x.kind === 'turn').length === n + 1);
      return (s.items.filter((x: any) => x.kind === 'assistant').at(-1) as any).text;
    };
    assert.equal(await ask(), 'effort=high', 'applied right after launch, before the first message');
    s.configure({ effort: 'low' }, 'Modèle : par défaut · effort bas');
    assert.equal(s.meta.effort, 'low');
    assert.equal(await ask(), 'effort=low', 'same process, new effort');
    s.configure({ effort: null });
    assert.equal(s.meta.effort, undefined);
    assert.equal(await ask(), 'effort=auto', 'cleared: the CLI default again');
    assert.throws(() => s.configure({ effort: 'x y' }), /invalide/);
    s.configure({ model: 'small', effort: 'medium' }, 'Modèle : Small 2 · effort moyen');
    assert.deepEqual([s.meta.model, s.meta.effort], ['small', 'medium']);
    assert.equal((s.items.at(-1) as any).text, 'Modèle : Small 2 · effort moyen');
    s.stop();

    // Codex: one process per turn, effort as a config override next to the model.
    const codexArgs = join(root, 'codex-args.json');
    writeFileSync(join(bin, 'codex'), `#!/usr/bin/env node\nrequire('fs').writeFileSync(${JSON.stringify(codexArgs)}, JSON.stringify(process.argv.slice(2)));\nconsole.log(JSON.stringify({ type: 'thread.started', thread_id: 't1' }));\nconsole.log(JSON.stringify({ type: 'turn.completed', usage: {} }));\n`);
    chmodSync(join(bin, 'codex'), 0o755);
    const { agentsAvailable } = await import('../src/app/runner.ts');
    (agentsAvailable() as any).codex = true; // cached before the fake was written
    const c = createSession(p.id, 'codex', false, 'gpt-x', 'xhigh');
    c.send('salut');
    await waitFor(() => existsSync(codexArgs) && c.meta.status === 'idle');
    const args = JSON.parse(readFileSync(codexArgs, 'utf8'));
    assert.deepEqual(args.slice(args.indexOf('-m'), args.indexOf('-m') + 4), ['-m', 'gpt-x', '-c', 'model_reasoning_effort="xhigh"']);
    await new Promise((r) => setTimeout(r, 400));
  } finally {
    process.env.PATH = prev.path; if (prev.s === undefined) delete process.env.HM_STATE_DIR; else process.env.HM_STATE_DIR = prev.s;
    rmSync(root, { recursive: true, force: true });
  }
});

test('models: effort levels per model, none for models without effort', async () => {
  const { claudeModelsFrom, codexModelsFrom, validEffort } = await import('../src/app/models.ts');
  for (const ok of ['low', 'xhigh', 'max']) assert.ok(validEffort(ok), ok);
  for (const bad of ['--effort', 'High', '', 'a b', null]) assert.ok(!validEffort(bad), String(bad));
  const c = claudeModelsFrom([
    { value: 'default', resolvedModel: 'claude-opus-5-5', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'xhigh', 'max'] },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'xhigh', 'max'] },
    { value: 'claude-haiku-4-5', resolvedModel: 'claude-haiku-4-5', displayName: 'Haiku 4.5' },
  ]);
  assert.deepEqual(c.default.efforts, ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(c.models.find((m) => m.value === 'claude-haiku-4-5')!.efforts, undefined, 'no effort setting offered');
  const x = codexModelsFrom({ models: [{ slug: 'a', display_name: 'A', priority: 1, supported_reasoning_levels: [{ effort: 'low' }, { effort: 'ultra' }, { effort: 'BAD!' }] }] });
  assert.deepEqual(x.models[0].efforts, ['low', 'ultra']);
  assert.deepEqual(x.default.efforts, ['low', 'ultra']);
});

test('runner: an expired Claude sign-in is shown once, with what to do', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-run-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prev = { path: process.env.PATH, s: process.env.HM_STATE_DIR };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.HM_STATE_DIR = join(root, 'state');
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  try {
    const { openProject } = await import('../src/app/projects.ts');
    const { createSession } = await import('../src/app/runner.ts');
    const s = createSession((await openProject(repo)).id, 'claude', false);
    s.send('expired login');
    const t0 = Date.now();
    while (!s.items.some((x: any) => x.kind === 'turn') && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 20));
    const errors = s.items.filter((x: any) => x.kind === 'error').map((x: any) => x.text);
    assert.equal(s.items.filter((x: any) => x.kind === 'assistant').length, 1);
    assert.equal(errors.length, 1, errors.join(' | '));
    assert.match(errors[0], /lance claude puis \/login/);
    assert.ok(errors[0].includes(join(bin, 'claude')), 'names the claude that ran');
    s.stop();
  } finally {
    process.env.PATH = prev.path; if (prev.s === undefined) delete process.env.HM_STATE_DIR; else process.env.HM_STATE_DIR = prev.s;
    rmSync(root, { recursive: true, force: true });
  }
});

test('runner: rename, duplicate (a fork of the conversation), delete', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-run-'));
  const stops: (() => void)[] = [];
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prev = { path: process.env.PATH, s: process.env.HM_STATE_DIR };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.HM_STATE_DIR = join(root, 'state');
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  try {
    const { openProject } = await import('../src/app/projects.ts');
    const { createSession, renameSession, duplicateSession, deleteSession, getSession, listSessions } = await import('../src/app/runner.ts');
    const p = await openProject(repo);
    const s = createSession(p.id, 'claude', false);
    stops.push(() => s.stop());
    const waitFor = (pred: () => boolean) => new Promise<void>((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { if (pred()) { clearInterval(i); res(); } else if (Date.now() - t0 > 5000) { clearInterval(i); rej(new Error('timeout')); } }, 20); });
    s.send('effort?');
    await waitFor(() => s.meta.status === 'idle' && s.items.some((x: any) => x.kind === 'turn'));
    assert.equal(s.meta.title, 'effort?');
    const firstDone = s.meta.doneAt;
    assert.ok(firstDone, 'the end of a turn is stamped (the page shows it as unread)');

    assert.throws(() => renameSession(s.meta.id, '   '), /nom/);
    assert.equal(renameSession(s.meta.id, '  Réglages   d’effort ').meta.title, 'Réglages d’effort', 'spaces collapsed');
    s.send('effort?');
    await waitFor(() => s.meta.status === 'idle' && s.items.filter((x: any) => x.kind === 'turn').length === 2);
    assert.equal(s.meta.title, 'Réglages d’effort', 'a later message does not overwrite the new name');
    assert.ok(s.meta.doneAt! >= firstDone!, 'each turn moves it forward');

    // Duplicate: same conversation so far, then the first run forks it into its own id.
    s.stop();
    const d = duplicateSession(s.meta.id);
    stops.push(() => d.stop());
    assert.notEqual(d.meta.id, s.meta.id);
    assert.equal(d.meta.title, 'Copie · Réglages d’effort');
    assert.equal(d.meta.cwd, s.meta.cwd, 'same folder: files are shared');
    assert.equal(d.meta.agentSessionId, 'fake-session-1');
    assert.equal(d.meta.forkPending, true);
    assert.equal(d.meta.doneAt, undefined, 'a copy starts read');
    assert.equal(d.items.filter((x: any) => x.kind === 'user').length, 2, 'history copied');
    assert.match((d.items.at(-1) as any).text, /Copie de « Réglages d’effort »/);
    d.send('effort?');
    await waitFor(() => d.meta.status === 'idle' && d.items.filter((x: any) => x.kind === 'turn').length === 3);
    assert.equal(d.meta.agentSessionId, 'fork-of-fake-session-1', 'claude ran with --resume … --fork-session');
    assert.equal(d.meta.forkPending, undefined);
    assert.equal(s.meta.agentSessionId, 'fake-session-1', 'the original keeps its conversation');
    assert.equal(s.items.filter((x: any) => x.kind === 'user').length, 2, 'the original is untouched');
    d.stop();

    // Delete: gone from the list and from disk, even with a save pending; links to it cleared.
    renameSession(d.meta.id, 'à jeter');
    assert.deepEqual(await deleteSession(d.meta.id), { worktree: null });
    await new Promise((r) => setTimeout(r, 400));
    assert.ok(!listSessions().some((x) => x.id === d.meta.id), 'not brought back by the debounced save');
    assert.equal(getSession(d.meta.id), null);
    assert.equal(await deleteSession(d.meta.id), null);
    s.stop();

    // Codex: the copy's first turn is `codex exec fork <id>`, then it resumes its own thread.
    const codexArgs = join(root, 'codex-args.json');
    writeFileSync(join(bin, 'codex'), `#!/usr/bin/env node\nconst a = process.argv.slice(2);\nrequire('fs').writeFileSync(${JSON.stringify(codexArgs)}, JSON.stringify(a));\nconsole.log(JSON.stringify({ type: 'thread.started', thread_id: a[1] === 'fork' ? 'forked-' + a[2] : a[1] === 'resume' ? a[2] : 't1' }));\nconsole.log(JSON.stringify({ type: 'turn.completed', usage: {} }));\n`);
    chmodSync(join(bin, 'codex'), 0o755);
    const { agentsAvailable } = await import('../src/app/runner.ts');
    (agentsAvailable() as any).codex = true; // cached before the fake was written
    const argv = () => JSON.parse(readFileSync(codexArgs, 'utf8')).slice(0, 3);
    const turns = (x: any) => x.items.filter((i: any) => i.kind === 'turn').length;
    const c = createSession(p.id, 'codex', false);
    c.send('salut');
    await waitFor(() => c.meta.status === 'idle' && turns(c) === 1);
    assert.equal(c.meta.agentSessionId, 't1');
    const cd = duplicateSession(c.meta.id);
    cd.send('et toi');
    await waitFor(() => cd.meta.status === 'idle' && turns(cd) === 2);
    assert.deepEqual(argv(), ['exec', 'fork', 't1']);
    assert.equal(cd.meta.agentSessionId, 'forked-t1');
    assert.equal(cd.meta.forkPending, undefined);
    cd.send('encore');
    await waitFor(() => cd.meta.status === 'idle' && turns(cd) === 3);
    assert.deepEqual(argv(), ['exec', 'resume', 'forked-t1'], 'then its own thread');
    await new Promise((r) => setTimeout(r, 400));
  } finally {
    for (const f of stops) f();
    process.env.PATH = prev.path; if (prev.s === undefined) delete process.env.HM_STATE_DIR; else process.env.HM_STATE_DIR = prev.s;
    rmSync(root, { recursive: true, force: true });
  }
});

test('runner: context asked without touching the conversation, /compact and local commands shown, /btw on a fork, "/" commands', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-run-'));
  const stops: (() => void)[] = [];
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prev = { path: process.env.PATH, s: process.env.HM_STATE_DIR };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.HM_STATE_DIR = join(root, 'state');
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  try {
    const { openProject } = await import('../src/app/projects.ts');
    const { createSession } = await import('../src/app/runner.ts');
    const { askAside } = await import('../src/app/btw.ts');
    const { commandsFor } = await import('../src/app/commands.ts');
    const p = await openProject(repo);
    const s = createSession(p.id, 'claude', false);
    stops.push(() => s.stop());
    const waitFor = (pred: () => boolean) => new Promise<void>((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { if (pred()) { clearInterval(i); res(); } else if (Date.now() - t0 > 5000) { clearInterval(i); rej(new Error('timeout')); } }, 20); });
    const turns = () => s.items.filter((x: any) => x.kind === 'turn').length;
    s.send('effort?');
    await waitFor(() => s.meta.status === 'idle' && turns() === 1);

    const before = s.items.length;
    const ctx = await s.contextInfo();
    assert.equal(ctx.used, 52000);
    assert.equal(ctx.limit, 200000);
    assert.equal(ctx.free, 148000);
    assert.equal(ctx.estimate, undefined);
    assert.equal(s.items.length, before, 'nothing added to the thread (no /context message)');

    s.send('/compact');
    await waitFor(() => s.meta.status === 'idle' && turns() === 2);
    assert.ok(s.items.some((x: any) => x.kind === 'note' && x.text === 'Conversation compactée : 45 k tokens résumés.'));
    assert.ok(!s.items.some((x: any) => x.kind === 'assistant' && /Compacted|continued from a previous/.test(x.text)), 'neither "Compacted" nor the summary shown as an answer');

    s.send('/usage');
    await waitFor(() => s.meta.status === 'idle' && turns() === 3);
    assert.equal((s.items.filter((x: any) => x.kind === 'assistant').at(-1) as any).text, 'Total cost: $0.00');

    // /btw: a fork of the conversation, not saved, no tools; the session gets nothing.
    const n = s.items.length;
    let answer = '';
    const aside = askAside(s.meta, 'and then?', [{ q: 'what is X?', a: 'a cache' }], (t) => { answer += t; });
    await aside.done;
    assert.match(answer, /^aside\(fork,tools="",persist=false\): Earlier side questions/);
    assert.match(answer, /New side question: and then\?$/);
    assert.equal(s.items.length, n, 'the session thread is untouched');

    assert.deepEqual(await commandsFor(repo), [{ name: 'review', description: 'Review the diff' }, { name: 'compact', description: 'Free up context', hint: '<instructions>' }]);
  } finally {
    for (const f of stops) f();
    process.env.PATH = prev.path; process.env.HM_STATE_DIR = prev.s;
    rmSync(root, { recursive: true, force: true });
  }
});

test('runner: permission mode, auto by default, changed live, plan approved then back; no auto mode falls back', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-run-'));
  const stops: (() => void)[] = [];
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const prev = { path: process.env.PATH, s: process.env.HM_STATE_DIR, na: process.env.FAKE_NO_AUTO };
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.HM_STATE_DIR = join(root, 'state');
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', repo]);
  try {
    const { openProject } = await import('../src/app/projects.ts');
    const { createSession } = await import('../src/app/runner.ts');
    const p = await openProject(repo);
    const waitFor = (pred: () => boolean) => new Promise<void>((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { if (pred()) { clearInterval(i); res(); } else if (Date.now() - t0 > 5000) { clearInterval(i); rej(new Error('timeout')); } }, 20); });
    const lastText = (s: any) => (s.items.filter((x: any) => x.kind === 'assistant').at(-1) as any)?.text;
    const turns = (s: any) => s.items.filter((x: any) => x.kind === 'turn').length;

    const s = createSession(p.id, 'claude', false);
    stops.push(() => s.stop());
    assert.equal(s.meta.permissionMode, undefined, 'auto is the default, not stored');
    s.send('mode?');
    await waitFor(() => s.meta.status === 'idle' && turns(s) === 1);
    assert.equal(lastText(s), 'mode=auto', 'claude starts in auto mode');

    s.setPermissionMode('manual');
    s.send('mode?');
    await waitFor(() => s.meta.status === 'idle' && turns(s) === 2);
    assert.equal(lastText(s), 'mode=default', 'changed live with set_permission_mode');
    assert.ok(s.items.some((x: any) => x.kind === 'note' && x.icon === 'mode' && x.text === 'Mode : Demander'));

    // Plan: the plan comes as a card to approve; approved, the session goes back to the mode it had.
    s.setPermissionMode('plan');
    s.send('plan please');
    await waitFor(() => s.meta.status === 'permission');
    const card = s.items.find((x: any) => x.kind === 'permission' && x.plan) as any;
    assert.equal(card.tool, 'Plan');
    assert.equal(card.plan, '# Plan\n- étape 1\n- étape 2');
    s.answerPermission(card.id, true);
    await waitFor(() => s.meta.status === 'idle' && turns(s) === 3);
    assert.equal(lastText(s), 'Exécution du plan.');
    assert.equal(s.meta.permissionMode, 'manual', 'back to the mode before planning');
    s.send('mode?');
    await waitFor(() => s.meta.status === 'idle' && turns(s) === 4);
    assert.equal(lastText(s), 'mode=default');

    // Kept for a new session, and refused modes rejected.
    const m = createSession(p.id, 'claude', false, null, null, 'plan');
    stops.push(() => m.stop());
    assert.equal(m.meta.permissionMode, 'plan');
    assert.throws(() => s.setPermissionMode('bypassPermissions' as any), { code: 'HM_MODE_INVALID' });

    // A Claude Code without auto mode: the session falls back to edits accepted, said once.
    process.env.FAKE_NO_AUTO = '1';
    const old = createSession(p.id, 'claude', false);
    stops.push(() => old.stop());
    old.send('mode?');
    await waitFor(() => old.meta.permissionMode === 'acceptEdits' && old.meta.status === 'idle');
    assert.ok(old.items.some((x: any) => x.kind === 'note' && /Mode auto indisponible/.test(x.text)));
    delete process.env.FAKE_NO_AUTO;
    old.send('mode?');
    await waitFor(() => old.meta.status === 'idle' && turns(old) === 1);
    assert.equal(lastText(old), 'mode=acceptEdits', 'the next message goes through, in edits-accepted mode');
  } finally {
    for (const f of stops) f();
    process.env.PATH = prev.path; process.env.HM_STATE_DIR = prev.s;
    if (prev.na === undefined) delete process.env.FAKE_NO_AUTO; else process.env.FAKE_NO_AUTO = prev.na;
    rmSync(root, { recursive: true, force: true });
  }
});

test('deleting an isolated session can take its worktree: the branch goes only when its work is in main; uncommitted files are named first; a shared worktree stays', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-wtdel-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  const id = { GIT_AUTHOR_NAME: 'Ines', GIT_AUTHOR_EMAIL: 'i@example.invalid', GIT_COMMITTER_NAME: 'Ines', GIT_COMMITTER_EMAIL: 'i@example.invalid' };
  const prev = Object.fromEntries([...Object.keys(id), 'PATH', 'HM_STATE_DIR'].map((k) => [k, process.env[k]]));
  Object.assign(process.env, id, { PATH: `${bin}:${process.env.PATH}`, HM_STATE_DIR: join(root, 'state') });
  const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe' }).toString().trim();
  const has = (cwd: string, ref: string) => { try { g(cwd, 'rev-parse', '-q', '--verify', ref); return true; } catch { return false; } };
  const repo = join(root, 'repo');
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  writeFileSync(join(repo, 'f.txt'), '1\n'); g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'first');
  try {
    const { openProject, removeWorktree } = await import('../src/app/projects.ts');
    const { createSession, duplicateSession, deleteSession, worktreeInfo, getSession } = await import('../src/app/runner.ts');
    const p = await openProject(repo);

    // Nothing of its own: folder and branch go.
    const a = createSession(p.id, 'claude', true);
    assert.deepEqual({ ...worktreeInfo(a.meta.id), path: undefined }, { path: undefined, branch: a.meta.branch, dirty: 0, files: [], inMain: true, commits: 0, sharedWith: [] });
    let r = await deleteSession(a.meta.id, { worktree: true });
    assert.deepEqual(r, { worktree: { removed: true, branch: a.meta.branch, branchDeleted: true } });
    assert.ok(!existsSync(a.meta.cwd));
    assert.ok(!has(repo, `refs/heads/${a.meta.branch}`));
    assert.ok(!g(repo, 'worktree', 'list').includes(a.meta.cwd));

    // A commit not in main and an uncommitted file: the file is named, the folder goes, the branch and its commit stay.
    const b = createSession(p.id, 'claude', true);
    writeFileSync(join(b.meta.cwd, 'x.txt'), 'x\n'); g(b.meta.cwd, 'add', '.'); g(b.meta.cwd, 'commit', '-qm', 'x');
    writeFileSync(join(b.meta.cwd, 'wip.txt'), 'wip\n');
    const info = worktreeInfo(b.meta.id)!;
    assert.equal(info.dirty, 1);
    assert.deepEqual(info.files, ['wip.txt']);
    assert.equal(info.inMain, false);
    assert.equal(info.commits, 1);
    const tip = g(b.meta.cwd, 'rev-parse', 'HEAD');
    r = await deleteSession(b.meta.id, { worktree: true });
    assert.deepEqual(r, { worktree: { removed: true, branch: b.meta.branch, branchDeleted: false } });
    assert.ok(!existsSync(b.meta.cwd));
    assert.equal(g(repo, 'rev-parse', b.meta.branch), tip, 'the branch keeps its commit');

    // A copy works in the same worktree: it stays, whatever was asked.
    const c = createSession(p.id, 'claude', true);
    const d = duplicateSession(c.meta.id);
    assert.deepEqual(worktreeInfo(c.meta.id)!.sharedWith, [d.meta.title]);
    assert.deepEqual(await deleteSession(c.meta.id, { worktree: true }), { worktree: null });
    assert.ok(existsSync(c.meta.cwd));
    // Without the option, as before: the worktree stays.
    assert.deepEqual(await deleteSession(d.meta.id), { worktree: null });
    assert.ok(existsSync(d.meta.cwd));
    assert.equal(getSession(d.meta.id), null);

    // Never the repo folder, nor a folder outside .hm/worktrees.
    assert.equal((await removeWorktree(p.path, p.path)).removed, false);
    assert.ok(existsSync(join(repo, 'f.txt')));
    assert.equal(worktreeInfo(createSession(p.id, 'claude', false).meta.id), null, 'not isolated: no worktree');
  } finally {
    for (const [k, v] of Object.entries(prev)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rmSync(root, { recursive: true, force: true });
  }
});

test('removing a repo from the list deletes nothing: its sessions come back when it is opened again, by folder, by link, or as a team clone', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-run-'));
  const bin = join(root, 'bin'); mkdirSync(bin);
  symlinkSync(resolve(import.meta.dirname, 'fixtures', 'fake-claude.mjs'), join(bin, 'claude'));
  // A reopen never clones: any gh call is written down (and the real gh is never reached).
  const ghCalls = join(root, 'gh-calls');
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\necho "$@" >> ${JSON.stringify(ghCalls)}\nexit 1\n`); chmodSync(join(bin, 'gh'), 0o755);
  const prev = { PATH: process.env.PATH, HOME: process.env.HOME, HM_STATE_DIR: process.env.HM_STATE_DIR, HM_CONFIG_DIR: process.env.HM_CONFIG_DIR, HM_WORKSPACE: process.env.HM_WORKSPACE };
  const home = join(root, 'home');
  Object.assign(process.env, { PATH: `${bin}:${process.env.PATH}`, HOME: home, HM_STATE_DIR: join(root, 'state'), HM_CONFIG_DIR: join(root, 'cfg'), HM_WORKSPACE: join(home, 'rango') });
  // Outside the home folder, like a repo under /mnt/c on WSL: the repo search does not look there.
  const repo = join(root, 'elsewhere', 'Weekend Project');
  execFileSync('git', ['init', '-q', repo]);
  // A clone enrolled in a team shows up without being opened.
  const team = join(home, 'code', 'team-repo');
  execFileSync('git', ['init', '-q', team]);
  execFileSync('git', ['-C', team, 'remote', 'add', 'origin', 'git@github.com:ines/team-repo.git']);
  mkdirSync(join(root, 'cfg'));
  writeFileSync(join(root, 'cfg', 'credentials.json'), JSON.stringify({ version: 1, memberships: [{ id: 'm1', roots: [team] }] }));
  const stops: (() => void)[] = [];
  const waitFor = (pred: () => boolean) => new Promise<void>((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { if (pred()) { clearInterval(i); res(); } else if (Date.now() - t0 > 5000) { clearInterval(i); rej(new Error('timeout')); } }, 20); });
  const count = (s: any, kind: string) => s.items.filter((x: any) => x.kind === kind).length;
  try {
    const { openProject, listProjects, discoverRepos } = await import('../src/app/projects.ts');
    const { createSession, removeProject, listSessions, getSession } = await import('../src/app/runner.ts');
    const p = await openProject(repo);
    const s = createSession(p.id, 'claude', false);
    stops.push(() => s.stop());
    s.send('effort?');
    await waitFor(() => s.meta.status === 'idle' && count(s, 'turn') === 1);

    // Not while an agent works there (here it waits for an answer).
    s.send('clean the build');
    await waitFor(() => s.meta.status === 'permission');
    assert.throws(() => removeProject(p.id), (e: any) => e.code === 'HM_BUSY');
    assert.ok(listProjects().some((x) => x.id === p.id), 'still listed');
    s.answerPermission('req-1', false);
    await waitFor(() => s.meta.status === 'idle' && count(s, 'turn') === 2);

    assert.ok(s.proc, 'claude stays up between turns');
    assert.equal(removeProject(p.id).id, p.id);
    assert.ok(!listProjects().some((x) => x.id === p.id), 'out of the list');
    assert.equal(s.proc, null, 'its idle claude is stopped');
    assert.ok(existsSync(join(repo, '.git')), 'the folder stays');
    assert.ok(listSessions().some((m) => m.id === s.meta.id), 'its session stays');
    assert.throws(() => removeProject(p.id), (e: any) => e.code === 'HM_PROJECT_UNKNOWN');

    // Open a repo offers it again, even outside the home folder; opened, it is back with its session.
    const offered = discoverRepos(true).find((r) => r.path === repo);
    assert.ok(offered && !offered.opened, 'offered, not marked open');
    const back = await openProject(repo);
    assert.equal(back.id, p.id, 'same id: it comes from the folder');
    assert.ok(listProjects().some((x) => x.id === p.id));
    const again = getSession(s.meta.id)!;
    assert.equal(again.meta.projectId, p.id, 'the session is under it again');
    assert.equal(count(again, 'user'), 2, 'conversation intact');

    // The team clone: removed, its membership does not bring it back; its link does, without cloning.
    const t = listProjects().find((x) => x.path === team);
    assert.ok(t, 'enrolled clone listed');
    removeProject(t.id);
    assert.ok(!listProjects().some((x) => x.path === team), 'stays out');
    const viaLink = await openProject('https://github.com/ines/team-repo');
    assert.equal(viaLink.path, team);
    assert.equal(viaLink.id, t.id);
    assert.ok(listProjects().some((x) => x.path === team), 'back in the list');
    assert.ok(!existsSync(ghCalls), 'gh never ran');
    assert.ok(!existsSync(join(home, 'rango')), 'nothing cloned');
  } finally {
    for (const f of stops) f();
    for (const [k, v] of Object.entries(prev)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rmSync(root, { recursive: true, force: true });
  }
});

test('models: a list older than an hour is asked again in the background, the last one is served meanwhile', async () => {
  const { modelsFor, clearModelsCache, MODELS_TTL_MS } = await import('../src/app/models.ts');
  clearModelsCache();
  const lists = [
    { default: {}, models: [{ value: 'opus', label: 'Opus 5.5', main: true }] },
    { default: {}, models: [{ value: 'opus', label: 'Opus 5.6', main: true }] },
  ];
  let asked = 0;
  const asker = async () => lists[Math.min(asked++, 1)];
  const t0 = Date.now();
  assert.equal((await modelsFor('claude', t0, asker)).models[0].label, 'Opus 5.5');
  assert.equal((await modelsFor('claude', t0 + MODELS_TTL_MS - 1, asker)).models[0].label, 'Opus 5.5');
  assert.equal(asked, 1);
  // Expired: the old list right away, a new question once.
  const stale = modelsFor('claude', t0 + MODELS_TTL_MS + 1, asker);
  void modelsFor('claude', t0 + MODELS_TTL_MS + 2, asker);
  assert.equal(asked, 2);
  assert.equal((await stale).models[0].label, 'Opus 5.5');
  await new Promise((r) => setImmediate(r));
  assert.equal((await modelsFor('claude', Date.now(), asker)).models[0].label, 'Opus 5.6');
  clearModelsCache();
});
