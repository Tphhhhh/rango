// What a teammate sees of you, besides your cards: your GitHub login (for your
// initials and name in the app) and the title of each session (the first line
// of its first message, secrets masked, 80 characters).
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { readJson, stateDir, writeJson } from './local.ts';
import { redact } from '../shared/redact.ts';

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

// gh knows the account in use; git's github.user is the fallback. Cached: a day when found, an hour when not.
export function githubLogin(): string | null {
  const file = join(stateDir(), 'github.json');
  const c = readJson<{ login: string | null; at: number } | null>(file, null);
  if (c && Date.now() - c.at < (c.login ? 24 : 1) * 3600_000) return c.login;
  const ask = (cmd: string, args: string[]) => { try { return execFileSync(cmd, args, { encoding: 'utf8', timeout: 6000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  let login: string | null = ask('gh', ['api', 'user', '--jq', '.login']) || ask('git', ['config', '--global', 'github.user']) || null;
  if (login && !LOGIN.test(login)) login = null;
  try { writeJson(file, { login, at: Date.now() }); } catch { /* read-only state dir */ }
  return login;
}

// "Ajoute la pagination à /patients" from the first message; slash commands are not titles.
export function taskFrom(prompt: unknown): string | null {
  if (typeof prompt !== 'string') return null;
  const line = prompt.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  if (!line || line.startsWith('/') || line.startsWith('<')) return null;
  const clean = redact(line.replace(/\s+/g, ' ')).text;
  return clean.length > 80 ? `${clean.slice(0, 79)}…` : clean;
}
