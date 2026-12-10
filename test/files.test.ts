import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { folderInHome, listFolder, MAX_ENTRIES } from '../src/app/files.ts';

const tmp = (p: string) => realpathSync(mkdtempSync(join(tmpdir(), p)));
const status = (n: number) => (e: any) => e?.status === n;

// A home folder with a bit of everything: folders, files, hidden ones, a repo, a worktree, links.
function fixture() {
  const root = tmp('hm-files-');
  for (const d of ['b-dir', 'A-dir', '10', '2', '.hidden-dir', 'repo/.git/worktrees/wt', 'wt', 'many']) mkdirSync(join(root, d), { recursive: true });
  for (const f of ['z.txt', 'a.txt', '.env']) writeFileSync(join(root, f), 'x');
  writeFileSync(join(root, 'repo/.git/HEAD'), 'ref: refs/heads/main\n');
  writeFileSync(join(root, 'repo/.git/worktrees/wt/HEAD'), 'ref: refs/heads/feature/files\n');
  writeFileSync(join(root, 'wt/.git'), `gitdir: ${join(root, 'repo/.git/worktrees/wt')}\n`);
  symlinkSync(join(root, 'A-dir'), join(root, 'inside-link'));
  symlinkSync(tmp('hm-files-outside-'), join(root, 'out'));
  for (let i = 0; i < MAX_ENTRIES + 5; i++) writeFileSync(join(root, 'many', `f${i}`), '');
  return root;
}

test('files: folders first, then files, sorted as people sort them; hidden ones only when asked', () => {
  const root = fixture();
  const top = listFolder('~', { root });
  assert.equal(top.path, root);
  assert.deepEqual(top.entries.map((e) => e.name), ['2', '10', 'A-dir', 'b-dir', 'inside-link', 'many', 'out', 'repo', 'wt', 'a.txt', 'z.txt']);
  assert.equal(top.hidden, 2, 'the hidden ones are counted, not listed');
  const all = listFolder('~', { root, hidden: true });
  assert.ok(all.entries.some((e) => e.name === '.hidden-dir' && e.kind === 'dir'));
  assert.ok(all.entries.some((e) => e.name === '.env' && e.kind === 'file'));
});

test('files: a repo and a worktree show their branch, links are marked', () => {
  const root = fixture();
  const by = Object.fromEntries(listFolder(root, { root }).entries.map((e) => [e.name, e]));
  assert.equal(by.repo.branch, 'main');
  assert.equal(by.wt.branch, 'feature/files', 'a worktree reads the HEAD its .git file points to');
  assert.equal(by['A-dir'].branch, undefined);
  assert.equal(by['inside-link'].kind, 'dir');
  assert.equal(by['inside-link'].link, true);
  assert.equal(by['a.txt'].kind, 'file');
});

test('files: never above the home folder, even through a link', () => {
  const root = fixture();
  assert.equal(folderInHome('~', root), root);
  assert.equal(folderInHome('~/A-dir', root), join(root, 'A-dir'));
  assert.equal(folderInHome('A-dir', root), join(root, 'A-dir'), 'a relative path starts at home');
  assert.equal(folderInHome('inside-link', root), join(root, 'A-dir'), 'a link that stays inside is followed');
  assert.throws(() => folderInHome(join(root, '..'), root), status(403));
  assert.throws(() => folderInHome('~/../..', root), status(403));
  assert.throws(() => folderInHome('out', root), status(403), 'a link that leads outside is refused');
  assert.throws(() => folderInHome('/etc', root), status(403));
  assert.throws(() => folderInHome('nope', root), status(404));
  assert.throws(() => folderInHome('a.txt', root), status(400));
});

test('files: a very big folder shows its first entries and says how many are left', () => {
  const root = fixture();
  const many = listFolder('many', { root });
  assert.equal(many.entries.length, MAX_ENTRIES);
  assert.equal(many.more, 5);
});

test('files: the API and the Files tab exist on a server rango (HM_UI_HOSTS) only', async () => {
  const state = tmp('hm-files-state-');
  const home = tmp('hm-files-home-');
  mkdirSync(join(home, 'proj'));
  writeFileSync(join(home, 'note.txt'), 'x');
  const prev = { ...process.env };
  process.env.HM_STATE_DIR = join(state, 'state');
  process.env.HM_NO_TEAM_SYNC = '1';
  process.env.HOME = home;
  delete process.env.HM_UI_HOSTS;
  const { startUi } = await import('../src/client/open.ts');
  const ui = await startUi({}, 0);
  const host = `127.0.0.1:${ui.port}`;
  const call = (path: string, cookie = '') => new Promise<{ status: number; body: any; headers: any }>((res, rej) => {
    const r = request({ host: '127.0.0.1', port: ui.port, path, headers: { host, ...(cookie ? { cookie } : {}) } }, (x) => {
      let b = ''; x.on('data', (d) => (b += d));
      x.on('end', () => { let body: any = b; try { body = JSON.parse(b); } catch { /* not JSON */ } res({ status: x.statusCode!, body, headers: x.headers }); });
    });
    r.on('error', rej); r.end();
  });
  try {
    const token = new URL(ui.url).searchParams.get('t')!;
    const cookie = String((await call(`/?t=${token}`)).headers['set-cookie']).split(';')[0];
    assert.equal((await call('/api/files?path=~')).status, 401, 'signed in only');
    // A laptop's rango: Team stays, no Files tab and no way to list folders.
    assert.equal((await call('/api/app', cookie)).body.server, false);
    assert.equal((await call('/api/files?path=~', cookie)).status, 404);
    // A server's rango.
    process.env.HM_UI_HOSTS = 'myserver.example.ts.net';
    assert.equal((await call('/api/app', cookie)).body.server, true);
    const top = await call('/api/files?path=~', cookie);
    assert.equal(top.status, 200);
    assert.equal(top.body.path, home);
    assert.deepEqual(top.body.entries.map((e: any) => e.name), ['proj', 'note.txt']);
    assert.equal((await call(`/api/files?path=${encodeURIComponent(join(home, '..'))}`, cookie)).status, 403);
    assert.equal((await call(`/api/files?path=${encodeURIComponent(join(home, 'note.txt'))}`, cookie)).status, 400);
  } finally {
    await ui.close();
    for (const k of Object.keys(process.env)) if (!(k in prev)) delete process.env[k];
    Object.assign(process.env, prev);
  }
});
