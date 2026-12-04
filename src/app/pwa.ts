// The installed app (PWA). Chrome and Edge give an installed app its own
// window with a title bar in the app's colours (and, when the user turns it
// on, the window controls overlay). `rango app` opens that window when the app is
// installed, and falls back to a plain --app window otherwise.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function isWsl() {
  try { return readFileSync('/proc/sys/kernel/osrelease', 'utf8').toLowerCase().includes('microsoft'); } catch { return false; }
}

// Chromium's web app id: SHA-256 of the manifest id gives the app key, and the
// extension-style id of that key (first 16 bytes of its SHA-256, hex mapped to a-p).
export function webAppId(manifestId: string): string {
  const key = createHash('sha256').update(manifestId).digest();
  return createHash('sha256').update(key).digest('hex').slice(0, 32).replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
}
export const appIdForPort = (port: number) => webAppId(`http://127.0.0.1:${port}/`);

interface Browser { exe: string; data: string }

function browsers(): Browser[] {
  const out: Browser[] = [];
  const add = (exes: string[], data: string) => { const exe = exes.find((e) => existsSync(e)); if (exe) out.push({ exe, data }); };
  if (isWsl()) {
    let users: string[] = [];
    try { users = readdirSync('/mnt/c/Users').filter((u) => !['Public', 'Default', 'Default User', 'All Users', 'desktop.ini'].includes(u)); } catch { /* no C: drive */ }
    for (const u of users) {
      const local = `/mnt/c/Users/${u}/AppData/Local`;
      add(['/mnt/c/Program Files/Google/Chrome/Application/chrome.exe', '/mnt/c/Program Files (x86)/Google/Chrome/Application/chrome.exe'], join(local, 'Google/Chrome/User Data'));
      add(['/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/mnt/c/Program Files/Microsoft/Edge/Application/msedge.exe'], join(local, 'Microsoft/Edge/User Data'));
    }
  } else if (process.platform === 'darwin') {
    const sup = join(homedir(), 'Library/Application Support');
    add(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'], join(sup, 'Google/Chrome'));
    add(['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'], join(sup, 'Microsoft Edge'));
    add(['/Applications/Chromium.app/Contents/MacOS/Chromium'], join(sup, 'Chromium'));
  } else {
    const cfg = join(homedir(), '.config');
    add(['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'], join(cfg, 'google-chrome'));
    add(['/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'], join(cfg, 'chromium'));
    add(['/usr/bin/microsoft-edge'], join(cfg, 'microsoft-edge'));
  }
  return out;
}

export interface InstalledApp { exe: string; profile: string; appId: string }

// Chrome keeps each installed app's icons in <profile>/Web Applications/Manifest Resources/<app id>.
export function findInstalledApp(port: number): InstalledApp | null {
  const appId = appIdForPort(port);
  for (const b of browsers()) {
    let profiles: string[] = [];
    try { profiles = readdirSync(b.data); } catch { continue; }
    const order = ['Default', ...profiles.filter((p) => p !== 'Default')];
    for (const profile of order) {
      if (existsSync(join(b.data, profile, 'Web Applications', 'Manifest Resources', appId))) return { exe: b.exe, profile, appId };
    }
  }
  return null;
}

let cached: { at: number; port: number; value: InstalledApp | null } | null = null;
export function installedAppCached(port: number): InstalledApp | null {
  if (!cached || cached.port !== port || Date.now() - cached.at > 15_000) cached = { at: Date.now(), port, value: findInstalledApp(port) };
  return cached.value;
}

// Open the app: the installed app window when there is one, else a plain --app window.
export function appWindowArgs(url: string): { exe: string; args: string[] } | null {
  const port = Number(new URL(url).port);
  const app = port ? findInstalledApp(port) : null;
  // The launch URL carries the sign-in token; Chrome opens the app's start page if it ignores it.
  if (app) return { exe: app.exe, args: [`--profile-directory=${app.profile}`, `--app-id=${app.appId}`, `--app-launch-url-for-shortcuts-menu-item=${url}`] };
  const exe = browsers()[0]?.exe;
  return exe ? { exe, args: [`--app=${url}`] } : null;
}
