// Joining a team, GitHub is asked for explicitly: the team repo comes from there
// (a private one needs your account) and your work goes back there. GitHub CLI
// missing: its official release goes in ~/.local/share/rango/bin, checked
// against the SHA-256 GitHub publishes with it. Then `gh auth login` opens GitHub.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { dataDir } from './local.ts';
import { L } from '../app/lang.ts';

export const hmBinDir = () => join(dataDir(), 'bin');

// Tools this app installed (gh) come before the rest of PATH, in this process and the ones it starts.
export function addHmBinToPath() {
  const dir = hmBinDir();
  const parts = (process.env.PATH ?? '').split(delimiter);
  if (existsSync(dir) && !parts.includes(dir)) process.env.PATH = [dir, ...parts].join(delimiter);
}

export function ghPath(): string | null {
  for (const d of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    const p = join(d, 'gh');
    try { if (statSync(p).isFile()) return p; } catch { /* not here */ }
  }
  return null;
}

export function ghLoggedIn(): boolean {
  const gh = ghPath();
  return !!gh && spawnSync(gh, ['auth', 'status', '--hostname', 'github.com'], { stdio: 'ignore', timeout: 15_000 }).status === 0;
}

// The release file for this computer: gh_<v>_macOS_arm64.zip, gh_<v>_linux_amd64.tar.gz…
export function ghAsset(platform: string, arch: string, version: string): { name: string; zip: boolean } | null {
  const a = arch === 'x64' ? 'amd64' : arch === 'arm64' ? 'arm64' : null;
  if (!a) return null;
  if (platform === 'darwin') return { name: `gh_${version}_macOS_${a}.zip`, zip: true };
  if (platform === 'linux') return { name: `gh_${version}_linux_${a}.tar.gz`, zip: false };
  return null;
}

export async function installGh(): Promise<string> {
  const fail = (m: string) => Object.assign(new Error(m), { code: 'HM_GH_INSTALL' });
  const get = async (url: string) => {
    const r = await fetch(url, { headers: { 'user-agent': 'rango', accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw fail(L(`${url} : HTTP ${r.status}`, `${url}: HTTP ${r.status}`));
    return r;
  };
  const tag = String((await (await get('https://api.github.com/repos/cli/cli/releases/latest')).json())?.tag_name ?? '');
  const version = tag.replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw fail(L(`version de gh illisible : ${tag}`, `unreadable gh version: ${tag}`));
  const asset = ghAsset(process.platform, process.arch, version);
  if (!asset) throw fail(L(`pas de GitHub CLI officiel pour ${process.platform}-${process.arch}`, `no official GitHub CLI for ${process.platform}-${process.arch}`));
  const base = `https://github.com/cli/cli/releases/download/v${version}`;
  const sums = await (await get(`${base}/gh_${version}_checksums.txt`)).text();
  const want = sums.split('\n').map((l) => l.trim().split(/\s+/)).find((p) => p[1] === asset.name)?.[0];
  const data = Buffer.from(await (await get(`${base}/${asset.name}`)).arrayBuffer());
  if (!want || createHash('sha256').update(data).digest('hex') !== want) throw fail(L('le téléchargement de gh ne correspond pas à son empreinte officielle', 'the gh download does not match its official checksum'));
  const tmp = mkdtempSync(join(tmpdir(), 'hm-gh-'));
  try {
    const file = join(tmp, asset.name);
    writeFileSync(file, data);
    const x = asset.zip ? spawnSync('unzip', ['-q', file, '-d', tmp]) : spawnSync('tar', ['-xzf', file, '-C', tmp]);
    if (x.status !== 0) throw fail(L(`extraction de ${asset.name} impossible`, `could not extract ${asset.name}`));
    const folder = readdirSync(tmp).find((n) => n.startsWith('gh_') && !n.endsWith('.zip') && !n.endsWith('.tar.gz'));
    const bin = folder ? join(tmp, folder, 'bin', 'gh') : '';
    if (!bin || !existsSync(bin)) throw fail(L('gh introuvable dans l’archive', 'gh not found in the archive'));
    mkdirSync(hmBinDir(), { recursive: true });
    const dest = join(hmBinDir(), 'gh');
    copyFileSync(bin, dest); chmodSync(dest, 0o755);
    addHmBinToPath();
    return dest;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// gh auth login in this terminal: a one-time code, then GitHub in the browser.
// HTTPS for git, with gh giving git your credentials (gh asks, yes by default).
export function ghLogin(gh: string): boolean {
  return spawnSync(gh, ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web'], { stdio: 'inherit' }).status === 0;
}
