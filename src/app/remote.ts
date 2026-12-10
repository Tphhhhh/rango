// Remote Control bridge, for a rango that runs on a server (HM_REMOTE_CONTROL=1).
// The same Claude conversations in the app and in the Claude app (phone, Desktop):
// - a conversation started in rango goes to the Claude app ("park") and comes back
//   when the person writes in rango again. Remote Control only works for an
//   interactive Claude Code, so the handover runs `claude --resume <id>
//   --remote-control <title>` in a detached tmux session, and the page follows
//   what is said there by reading the conversation's transcript;
// - a conversation started from the Claude app (a `claude remote-control` server
//   running in the project folder) shows up in rango, live, from its transcript.
// Off by default: a rango on a laptop works as before.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const remoteEnabled = () => process.env.HM_REMOTE_CONTROL === '1';
// At most this many conversations parked at once when the page is closed (each is a
// Claude Code process of about 150 to 250 MB).
export const remoteMax = () => { const n = Number(process.env.HM_REMOTE_MAX ?? 3); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 3; };
// Minutes without a visible page before rango parks recent conversations by itself (0: never).
export const awayMinutes = () => { const n = Number(process.env.HM_REMOTE_AWAY_MIN ?? 5); return Number.isFinite(n) && n >= 0 ? n : 5; };
// Seconds after an answer in rango before the conversation goes back to the Claude app
// (below 0: never). A quick reply in rango within that time keeps the same Claude process.
export const afterTurnSeconds = () => { const n = Number(process.env.HM_REMOTE_AFTER_SEC ?? 20); return Number.isFinite(n) ? n : 20; };

// ---------------------------------------------------------------- transcripts
export const claudeProjectsDir = () => join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects');
// Claude Code's folder name for a working directory (the same rule as continueInWorktree).
export const projectKey = (p: string) => p.replace(/[^a-zA-Z0-9]/g, '-');
export const transcriptOf = (cwd: string, id: string) => join(claudeProjectsDir(), projectKey(cwd), `${id}.jsonl`);
export const fileSize = (f: string) => { try { return statSync(f).size; } catch { return 0; } };

// Reads what is appended to a transcript: whole lines only, bytes kept until their
// line ends (a read can stop in the middle of a character).
export class Tail {
  readonly file: string;
  pos: number;
  private readonly onEntry: (e: any) => void;
  private readonly onQuiet: () => void;
  private rest = Buffer.alloc(0);
  private timer: NodeJS.Timeout | null = null;
  // onQuiet: called when a poll finds nothing new (what was written is complete).
  constructor(file: string, from: number, onEntry: (e: any) => void, onQuiet: () => void = () => {}) { this.file = file; this.pos = from; this.onEntry = onEntry; this.onQuiet = onQuiet; }
  // Where the next unread line starts (what to save to go on after a restart).
  get done() { return this.pos - this.rest.length; }
  start(ms = 1000) { this.stop(); this.timer = setInterval(() => this.poll(), ms); this.timer.unref?.(); this.poll(); return this; }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  poll() {
    const size = fileSize(this.file);
    if (size < this.pos) { this.pos = 0; this.rest = Buffer.alloc(0); } // rewritten from scratch
    if (size === this.pos) { this.onQuiet(); return; }
    const fd = openSync(this.file, 'r');
    let chunk: Buffer;
    try { chunk = Buffer.alloc(size - this.pos); readSync(fd, chunk, 0, chunk.length, this.pos); this.pos = size; } finally { closeSync(fd); }
    let buf = Buffer.concat([this.rest, chunk]);
    let nl: number;
    while ((nl = buf.indexOf(0x0a)) >= 0) {
      const line = buf.subarray(0, nl).toString('utf8');
      buf = buf.subarray(nl + 1);
      if (!line.trim()) continue;
      let entry: any;
      try { entry = JSON.parse(line); } catch { continue; }
      this.onEntry(entry);
    }
    this.rest = Buffer.from(buf);
  }
}

const TURN_END = new Set(['end_turn', 'stop_sequence', 'max_tokens', 'refusal', 'pause_turn']);
// What a transcript line means for the page.
export type TranscriptEvent =
  | { kind: 'user'; text: string; images: number; at?: string }
  | { kind: 'interrupted'; at?: string }
  | { kind: 'local'; content: unknown }
  | { kind: 'tool-results'; message: any }
  | { kind: 'assistant'; message: any; turnEnd: boolean; at?: string }
  | { kind: 'turn-end' }
  | { kind: 'bridge'; url?: string }
  | { kind: 'title'; title: string };
export function readEntry(e: any): TranscriptEvent | null {
  if (!e || typeof e !== 'object' || e.isSidechain) return null;
  if (e.type === 'custom-title' && typeof e.customTitle === 'string') return { kind: 'title', title: e.customTitle };
  if (e.type === 'system' && e.subtype === 'bridge_status') {
    const url = typeof e.url === 'string' ? e.url : String(e.content ?? '').match(/https:\/\/claude\.ai\/code\/[\w-]+/)?.[0];
    return { kind: 'bridge', url };
  }
  // An interactive Claude Code marks the end of each turn (headless ones do not).
  if (e.type === 'system' && e.subtype === 'turn_duration') return { kind: 'turn-end' };
  if (e.isMeta || e.isCompactSummary || e.isVisibleInTranscriptOnly) return null;
  const m = e.message;
  if (!m || typeof m !== 'object') return null;
  if (e.type === 'assistant') return { kind: 'assistant', message: m, turnEnd: TURN_END.has(m.stop_reason), at: e.timestamp };
  if (e.type !== 'user') return null;
  const c = m.content;
  if (Array.isArray(c) && c.some((b: any) => b?.type === 'tool_result')) return { kind: 'tool-results', message: m };
  const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b: any) => b?.type === 'text').map((b: any) => String(b.text ?? '')).join('\n') : '';
  const images = Array.isArray(c) ? c.filter((b: any) => b?.type === 'image').length : 0;
  if (/<local-command-std(out|err)>/.test(text)) return { kind: 'local', content: c };
  if (/^\[Request interrupted by user/.test(text.trim())) return { kind: 'interrupted', at: e.timestamp };
  // A slash command typed in the terminal or the Claude app: "/model sonnet".
  const cmd = text.match(/<command-name>([^<]*)<\/command-name>/);
  if (cmd) { const args = text.match(/<command-args>([^<]*)<\/command-args>/)?.[1] ?? ''; return { kind: 'user', text: `${cmd[1]}${args ? ` ${args}` : ''}`.trim(), images: 0, at: e.timestamp }; }
  if (!text.trim() && !images) return null;
  return { kind: 'user', text, images, at: e.timestamp };
}

// ---------------------------------------------------------------- tmux
const TMUX = () => process.env.HM_TMUX ?? 'tmux';
const SOCKET = () => process.env.HM_TMUX_SOCKET ?? 'rango-rc';
function tmux(args: string[]): { code: number; out: string } {
  const r = spawnSync(TMUX(), ['-L', SOCKET(), ...args], { encoding: 'utf8', timeout: 10_000 });
  return { code: r.error ? 127 : r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}
const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
export const tmuxAvailable = () => tmux(['-V']).code === 0;
export const paneAlive = (name: string) => tmux(['has-session', '-t', name]).code === 0;
export const capturePane = (name: string) => tmux(['capture-pane', '-p', '-t', name]).out;
export const sendKeys = (name: string, ...keys: string[]) => tmux(['send-keys', '-t', name, ...keys]);
export const killPane = (name: string) => tmux(['kill-session', '-t', name]);
export function startPane(name: string, cwd: string, argv: string[], env: Record<string, string>) {
  const sets = Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
  return tmux(['new-session', '-d', '-s', name, '-x', '200', '-y', '50', '-c', cwd, ...sets, argv.map(shq).join(' ')]);
}

// The first screens of an interactive Claude Code that would block it there:
// answered as the person already did by opening the folder in rango. `seen`
// remembers what was answered so nothing is pressed twice.
export function answerScreens(name: string, seen: Set<string>): 'active' | 'starting' | 'gone' {
  if (!paneAlive(name)) return 'gone';
  const s = capturePane(name);
  if (/remote-control is active/i.test(s)) return 'active';
  if (/Yes, I trust this folder/.test(s)) { if (!seen.has('trust')) { seen.add('trust'); sendKeys(name, 'Down'); sendKeys(name, 'Enter'); } }
  else if (/fullscreen renderer/i.test(s)) { if (!seen.has('fullscreen')) { seen.add('fullscreen'); sendKeys(name, 'Escape'); } }
  else if (/Press Enter to continue|Choose the text style/.test(s)) sendKeys(name, 'Enter');
  return 'starting';
}

// ---------------------------------------------------------------- Claude app conversations
// Conversations of a project folder that rango did not start: those of a
// `claude remote-control` server there (its worktrees are .claude/worktrees/*) and
// any other Claude Code in that folder. `known`: transcripts rango already has.
export interface FoundTranscript { id: string; file: string; cwd: string; title: string; firstAt: string; mtime: number }
export function findTranscripts(projectPath: string, known: Set<string>, maxAgeDays = 14): FoundTranscript[] {
  const base = claudeProjectsDir();
  const key = projectKey(projectPath);
  let dirs: string[] = [];
  try { dirs = readdirSync(base).filter((d) => d === key || d.startsWith(`${key}--claude-worktrees-`)); } catch { return []; }
  const since = Date.now() - maxAgeDays * 86_400_000;
  const out: FoundTranscript[] = [];
  for (const d of dirs) {
    let files: string[] = [];
    try { files = readdirSync(join(base, d)).filter((f) => f.endsWith('.jsonl')); } catch { continue; }
    for (const f of files) {
      const id = f.slice(0, -6);
      if (known.has(id)) continue;
      const file = join(base, d, f);
      let mtime = 0;
      try { mtime = statSync(file).mtimeMs; } catch { continue; }
      if (mtime < since) continue;
      const facts = transcriptFacts(file);
      if (!facts) continue;
      out.push({ id, file, mtime, ...facts });
    }
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}
// Title (the Claude app's, else the first message), folder and start of a
// transcript; null when nobody wrote in it (or it is rango's own aside).
function transcriptFacts(file: string): { cwd: string; title: string; firstAt: string } | null {
  let text: string;
  try { text = readFileSync(file, 'utf8'); } catch { return null; }
  let cwd = '', first = '', firstAt = '', custom = '';
  for (const line of text.split('\n')) {
    if (!line) continue;
    let e: any;
    try { e = JSON.parse(line); } catch { continue; }
    if (!cwd && typeof e.cwd === 'string' && !e.isSidechain) cwd = e.cwd;
    const ev = readEntry(e);
    if (ev?.kind === 'title') custom = ev.title;
    if (!first && ev?.kind === 'user' && ev.text.trim()) { first = ev.text; firstAt = e.timestamp ?? ''; }
  }
  if (!first || !cwd || !existsSync(cwd)) return null;
  const title = (custom || first).replace(/\s+/g, ' ').trim().slice(0, 70);
  return { cwd, title, firstAt };
}
