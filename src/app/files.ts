// The Files tab of a rango on a server (HM_UI_HOSTS): the folders of that computer,
// one at a time, from the home folder down. Never above it, even through a link.
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { L } from './lang.ts';

export interface FileEntry { name: string; path: string; kind: 'dir' | 'file'; link?: true; branch?: string }
export interface Folder { path: string; home: string; entries: FileEntry[]; more: number; hidden: number }

// A folder of thousands (node_modules) shows its first ones and says how many are left.
export const MAX_ENTRIES = 400;

class FilesError extends Error { status: number; code: string; constructor(status: number, code: string, msg: string) { super(msg); this.status = status; this.code = code; } }

export const homeRoot = () => { try { return realpathSync(homedir()); } catch { return homedir(); } };

// "~", "~/x", a relative path (from home) or an absolute one: the real folder, inside home.
export function folderInHome(input: string, root = homeRoot()): string {
  const raw = (input ?? '').trim();
  const p = !raw || raw === '~' ? root : raw.startsWith('~/') ? join(root, raw.slice(2)) : isAbsolute(raw) ? raw : join(root, raw);
  let real: string;
  try { real = realpathSync(resolve(p)); } catch { throw new FilesError(404, 'HM_NOT_FOUND', L('Ce dossier n’existe plus.', 'This folder no longer exists.')); }
  if (real !== root && !real.startsWith(root + sep)) throw new FilesError(403, 'HM_FORBIDDEN', L('Seul ton dossier personnel est visible.', 'Only your home folder is visible.'));
  let isDir = false;
  try { isDir = statSync(real).isDirectory(); } catch { /* vanished */ }
  if (!isDir) throw new FilesError(400, 'HM_NOT_A_FOLDER', L('Ce n’est pas un dossier.', 'This is not a folder.'));
  return real;
}

// The branch a git folder (or worktree) is on, read from HEAD without running git.
export function branchOf(dir: string): string | undefined {
  try {
    const dotgit = join(dir, '.git');
    let gitdir = dotgit;
    if (lstatSync(dotgit).isFile()) {
      const m = readFileSync(dotgit, 'utf8').match(/^gitdir:\s*(.+)$/m);
      if (!m) return undefined;
      gitdir = resolve(dir, m[1].trim());
    }
    const head = readFileSync(join(gitdir, 'HEAD'), 'utf8').trim();
    return head.match(/^ref:\s*refs\/heads\/(.+)$/)?.[1] ?? head.slice(0, 7);
  } catch { return undefined; }
}

// Folders first, then files, by name as a person sorts them (2 before 10, case ignored).
export function listFolder(input: string, opts: { hidden?: boolean; root?: string } = {}): Folder {
  const root = opts.root ?? homeRoot();
  const dir = folderInHome(input, root);
  let names: string[];
  try { names = readdirSync(dir); } catch { throw new FilesError(403, 'HM_UNREADABLE', L('Impossible de lire ce dossier.', 'This folder cannot be read.')); }
  const hiddenCount = names.filter((n) => n.startsWith('.')).length;
  if (!opts.hidden) names = names.filter((n) => !n.startsWith('.'));
  const entries: FileEntry[] = names.map((name) => {
    const path = join(dir, name);
    let kind: FileEntry['kind'] = 'file', link = false;
    try {
      const l = lstatSync(path);
      link = l.isSymbolicLink();
      kind = (link ? statSync(path) : l).isDirectory() ? 'dir' : 'file';
    } catch { /* a broken link: shown as a file */ }
    return { name, path, kind, ...(link ? { link: true as const } : {}) };
  });
  entries.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) : a.kind === 'dir' ? -1 : 1));
  const shown = entries.slice(0, MAX_ENTRIES);
  for (const e of shown) if (e.kind === 'dir') { const b = branchOf(e.path); if (b) e.branch = b; }
  return { path: dir, home: root, entries: shown, more: entries.length - shown.length, hidden: opts.hidden ? 0 : hiddenCount };
}
