// Runner: drives the user's own `claude` and `codex` CLIs (their accounts, their
// subscriptions) from the page. Claude runs as one long-lived process speaking
// stream-json both ways, with permission prompts answered by the page. Codex
// runs one `codex exec --json` per turn in its workspace-write sandbox.
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, copyFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { delimiter, join, relative } from 'node:path';
import { readJson, writeJson, stateDir, log } from '../client/local.ts';
import { createWorktree, currentBranch, projectById, listProjects, worktreeLoss, removeWorktree, hideProject } from './projects.ts';
import type { Project, WorktreeLoss, WorktreeRemoval } from './projects.ts';
import { validModel, validEffort } from './models.ts';
import { findAgent, agentCommand } from './agents.ts';
import { useSshAgent } from './ssh-agent.ts';
import { findMembership } from '../client/core.ts';
import { repoInfo } from '../client/git.ts';
import { L } from './lang.ts';
import { remoteEnabled, remoteMax, awayMinutes, afterTurnSeconds, transcriptOf, fileSize, Tail, readEntry, tmuxAvailable, paneAlive, killPane, startPane, sendKeys, answerScreens, findTranscripts } from './remote.ts';
import type { TranscriptEvent, FoundTranscript } from './remote.ts';

// The team bridge (MCP) for agents started by the app: passed on every run, so an
// agent can read what teammates do (list_sessions, session_card, team_changes,
// contract_diff) even when `claude mcp add` / `codex mcp add` did not run at join
// time (for instance the CLI was installed afterwards). Only in enrolled clones.
function teamBridge(cwd: string): { command: string; args: string[] } | null {
  const info = repoInfo(cwd);
  if (!info || !findMembership(info)) return null;
  const launcher = process.env.HM_LAUNCHER;
  if (launcher && existsSync(launcher)) return { command: launcher, args: ['mcp'] };
  return { command: process.execPath, args: [...process.execArgv, process.argv[1], 'mcp'] };
}
export function claudeBridgeArgs(cwd: string): string[] {
  const b = teamBridge(cwd);
  if (!b) return [];
  // Reading the team is safe: no Allow / Deny card for these tools.
  return ['--mcp-config', JSON.stringify({ mcpServers: { 'rango': { type: 'stdio', command: b.command, args: b.args } } }), '--allowedTools', 'mcp__rango'];
}
export function codexBridgeArgs(cwd: string): string[] {
  const b = teamBridge(cwd);
  if (!b) return [];
  return ['-c', `mcp_servers.rango.command=${JSON.stringify(b.command)}`, '-c', `mcp_servers.rango.args=${JSON.stringify(b.args)}`];
}

export type Agent = 'claude' | 'codex';
export type Item =
  | { kind: 'user'; text: string; images?: string[]; at: string }
  | { kind: 'assistant'; text: string; streaming?: boolean; at: string }
  | { kind: 'tool'; id: string; name: string; summary: string; status: 'running' | 'done' | 'error'; output?: string; at: string }
  | { kind: 'permission'; id: string; tool: string; summary: string; detail?: string; plan?: string; status: 'pending' | 'allowed' | 'denied'; at: string }
  | { kind: 'turn'; ok: boolean; ms?: number; at: string }
  | { kind: 'error'; text: string; at: string }
  | { kind: 'note'; text: string; at: string; icon?: 'model' | 'mode' | 'remote' };

// How much Claude may do without asking, as in Claude Desktop: everything asked,
// edits accepted (what the app always used), auto (Claude's own classifier asks only
// for risky actions), plan (explores and proposes, changes nothing).
export type PermissionMode = 'manual' | 'acceptEdits' | 'auto' | 'plan';
export const PERMISSION_MODES: PermissionMode[] = ['manual', 'acceptEdits', 'auto', 'plan'];
export const validPermissionMode = (m: unknown): m is PermissionMode => PERMISSION_MODES.includes(m as PermissionMode);
const modeLabel = (m: PermissionMode) => ({ manual: L('Demander', 'Ask'), acceptEdits: L('Modifications auto', 'Auto-accept edits'), auto: 'Auto', plan: 'Plan' })[m];
// Auto unless chosen otherwise: Claude does what is safe and asks only for what is risky.
export const DEFAULT_MODE: PermissionMode = 'auto';

export interface SessionMeta {
  id: string; projectId: string; agent: Agent; title: string; cwd: string; branch: string; isolated: boolean;
  agentSessionId?: string; createdAt: string; updatedAt: string; status: 'idle' | 'running' | 'permission' | 'error';
  model?: string; // chosen in the page (alias or id); unset = the CLI's own default
  effort?: string; // "low" … "max"; unset = the CLI's own default for the model
  context?: { used: number; model?: string };
  continuedFrom?: string; continuedIn?: string;
  // A duplicate: its first run forks agentSessionId (the original's conversation)
  // into a conversation of its own, then the agent's new id replaces it.
  forkPending?: boolean; duplicateOf?: string;
  // When the last turn ended (done, failed or stopped): the page shows the session
  // as unread until it is opened after that.
  doneAt?: string;
  permissionMode?: PermissionMode; // unset = DEFAULT_MODE (auto)
  // In the Claude app (Remote Control, see remote.ts): an interactive Claude Code runs
  // the conversation in a tmux session; offset: how far its transcript was read.
  // auto: rango sent it there by itself (after an answer, or nobody on the page), so
  // the thread stays quiet about it.
  remote?: { state: 'starting' | 'idle' | 'busy'; since: string; tmux: string; offset: number; url?: string; auto?: true };
  // Started from the Claude app: shown from its transcript; adopted once it goes on here.
  origin?: { kind: 'app'; file: string; offset: number; adopted?: boolean };
}
export interface ContextInfo { model?: string; used: number; limit?: number; pct?: number; categories: { name: string; tokens: number; pct: number }[]; free?: number; buffer?: number; estimate?: boolean }

// Claude's answer to get_context_usage (the breakdown /context and Claude Code
// Desktop show), in the page's shape.
export function contextFrom(r: any): ContextInfo {
  const limit = Number(r?.maxTokens) || undefined;
  const cats = Array.isArray(r?.categories) ? r.categories.filter((c: any) => c && typeof c.name === 'string' && Number.isFinite(c.tokens)) : [];
  const pick = (kind: string) => cats.find((c: any) => c.kind === kind)?.tokens;
  return {
    model: typeof r?.model === 'string' ? r.model : undefined,
    used: Number(r?.totalTokens) || 0, limit, pct: Number.isFinite(r?.percentage) ? r.percentage : undefined,
    categories: cats.map((c: any) => ({ name: c.name, tokens: c.tokens, pct: limit ? Math.round((c.tokens / limit) * 1000) / 10 : 0 })),
    free: pick('free'), buffer: pick('buffer'),
  };
}
// What a local command (/usage, /compact…) printed, without its tags and terminal colors.
export function localOutput(content: unknown): { out: string; err: string } | null {
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((b: any) => (b?.type === 'text' ? b.text : '')).join('') : '';
  if (!/<local-command-std(out|err)>/.test(text)) return null;
  const grab = (tag: string) => [...text.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]).join('\n').replace(/\x1b\[[0-9;]*m/g, '').trim();
  return { out: grab('local-command-stdout'), err: grab('local-command-stderr') };
}
interface SessionFile { meta: SessionMeta; items: Item[] }

const dir = () => join(stateDir(), 'app', 'sessions');
const fileOf = (id: string) => join(dir(), `${id.replace(/[^\w-]/g, '_')}.json`);
const now = () => new Date().toISOString();
// A session's title until its first message, in the app's language when it was made.
const UNTITLED = ['Nouvelle session', 'New session'];
const newTitle = () => L('Nouvelle session', 'New session');
const invalidModel = () => Object.assign(new Error(L('Modèle invalide.', 'Invalid model.')), { code: 'HM_MODEL_INVALID' });
const invalidEffort = () => Object.assign(new Error(L('Effort invalide.', 'Invalid effort.')), { code: 'HM_EFFORT_INVALID' });
// Images attached to a message (pasted screenshots, dropped files): stored next
// to the session, sent to the agent, shown again in the thread.
export interface ImageInput { mediaType: string; data: string } // data: base64, no data: prefix
export const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
export const MAX_IMAGES = 8;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // Anthropic's per-image limit
const imagesDir = (id: string) => join(dir(), 'images', id.replace(/[^\w-]/g, '_'));
export function imagePath(sessionId: string, name: string): string | null {
  if (!/^[\w-]+\.(png|jpg|gif|webp)$/.test(name)) return null;
  const p = join(imagesDir(sessionId), name);
  return existsSync(p) ? p : null;
}
const badImage = (msg: string) => Object.assign(new Error(msg), { code: 'HM_BAD_IMAGE' });
export function checkImages(images: unknown): ImageInput[] {
  if (images == null) return [];
  if (!Array.isArray(images)) throw badImage(L('Images invalides.', 'Invalid images.'));
  if (images.length > MAX_IMAGES) throw badImage(L(`${MAX_IMAGES} images au plus par message.`, `${MAX_IMAGES} images at most per message.`));
  return images.map((x: any) => {
    const mediaType = String(x?.mediaType ?? ''), data = String(x?.data ?? '');
    if (!IMAGE_TYPES[mediaType]) throw badImage(L('Format d’image non pris en charge (PNG, JPEG, GIF ou WebP).', 'Image format not supported (PNG, JPEG, GIF or WebP).'));
    if (!data || !/^[A-Za-z0-9+/]+=*$/.test(data)) throw badImage(L('Image illisible.', 'Unreadable image.'));
    if (Math.floor((data.length * 3) / 4) > MAX_IMAGE_BYTES) throw badImage(L('Image trop lourde (5 Mo au plus).', 'Image too large (5 MB at most).'));
    return { mediaType, data };
  });
}

export const runnerMarker = (cwd: string) => join(stateDir(), 'app', 'active', createHash('sha256').update(cwd).digest('hex').slice(0, 16) + '.json');

export function agentsAvailable() {
  return { claude: !!findAgent('claude'), codex: !!findAgent('codex') };
}

function summarize(name: string, input: any, cwd: string): string {
  const rel = (p: string) => (typeof p === 'string' && p.startsWith(cwd) ? relative(cwd, p) || '.' : p);
  if (!input || typeof input !== 'object') return '';
  if (name === 'Bash') return String(input.command ?? '');
  if (['Read', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(name)) return rel(input.file_path ?? input.notebook_path ?? '');
  if (name === 'Grep' || name === 'Glob') return `${input.pattern ?? ''}${input.path ? ` · ${rel(input.path)}` : ''}`;
  if (name === 'WebSearch') return String(input.query ?? '');
  if (name === 'WebFetch') return String(input.url ?? '');
  if (name === 'Task' || name === 'Agent') return String(input.description ?? input.prompt ?? '').slice(0, 120);
  if (name === 'TodoWrite') { const n = (input.todos ?? []).length; return L(`${n} tâches`, `${n} task${n === 1 ? '' : 's'}`); }
  const first = Object.entries(input).find(([, v]) => typeof v === 'string');
  return first ? String(first[1]).slice(0, 120) : '';
}
// The team's tools, also under rango's former name (sessions resumed from before).
const TEAM_TOOL = /^mcp__(?:rango|harness-multi)__(.+)$/;
const teamLabel = (tool: string) => `${L('équipe', 'team')} · ${tool}`;
const toolLabel = (name: string) => TEAM_TOOL.test(name) ? teamLabel(name.replace(TEAM_TOOL, '$1')) : name.startsWith('mcp__') ? name.split('__').slice(1).join(' · ') : name;
const clip = (s: string, n = 4000) => (s.length > n ? s.slice(0, n) + L(`\n… (${s.length - n} caractères de plus)`, `\n… (${s.length - n} more characters)`) : s);
const textOf = (c: any): string => typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (typeof x === 'string' ? x : x?.text ?? '')).join('') : '';

type Listener = (ev: { index: number; item: Item } | { meta: SessionMeta }) => void;

class Session {
  meta: SessionMeta;
  items: Item[];
  listeners = new Set<Listener>();
  proc: ChildProcess | null = null;
  pendingPerms = new Map<string, any>(); // request_id -> control_request
  toolIndex = new Map<string, number>(); // tool_use id -> item index
  streamIndex = new Map<string, number>(); // message id + stream block index -> item index
  streamQueue = new Map<string, number[]>(); // message id -> streamed text items, in order
  streamUsed = new Map<string, number>(); // message id -> how many were matched to final text
  saveTimer: NodeJS.Timeout | null = null;
  ctxRequest: { id: string; resolve: (v: ContextInfo) => void; timer: NodeJS.Timeout } | null = null;
  lastContext: ContextInfo | null = null;
  modelRequests = new Map<string, { prev?: string; next?: string }>(); // set_model request_id -> change
  modeRequests = new Map<string, PermissionMode>(); // set_permission_mode request_id -> mode before
  beforePlan: PermissionMode = DEFAULT_MODE; // where an approved plan goes back to
  tail: Tail | null = null; // the transcript, while Claude runs elsewhere (Claude app, parked)
  // Every block of a message is written on its own line with the message's
  // stop_reason: the turn ends after the last one, once nothing more comes.
  pendingEnd: string | null = null;
  watchTimer: NodeJS.Timeout | null = null;
  parkTimer: NodeJS.Timeout | null = null; // back to the Claude app after an answer (parkSoon)

  file: string;
  constructor(f: SessionFile) { this.meta = f.meta; this.items = f.items; this.file = fileOf(f.meta.id); }

  // Claude's context breakdown, asked on the control channel (get_context_usage):
  // no model call, answered even mid-turn, and unlike sending /context nothing is
  // added to the conversation (each /context output cost ~6k tokens of context and,
  // queued behind a long turn, showed up in the thread).
  estimate(): ContextInfo { return this.lastContext ?? { used: this.meta.context?.used ?? 0, model: this.meta.context?.model, categories: [], estimate: true }; }
  contextInfo(): Promise<ContextInfo> {
    // Not while another Claude runs the conversation (the Claude app's, or the terminal
    // it was handed to): a second one started here would write in it too.
    if (this.meta.agent !== 'claude' || this.ctxRequest || this.elsewhere()) return Promise.resolve(this.estimate());
    this.ensureClaude();
    return new Promise((resolve) => {
      const id = `hm-ctx-${randomUUID()}`;
      const timer = setTimeout(() => { if (this.ctxRequest?.id === id) this.ctxRequest = null; resolve(this.estimate()); }, 10_000);
      this.ctxRequest = { id, resolve, timer };
      this.sendClaude({ type: 'control_request', request_id: id, request: { subtype: 'get_context_usage' } });
    });
  }

  emitMeta() { for (const l of this.listeners) l({ meta: this.meta }); this.persist(); }
  push(item: Item) { this.items.push(item); const index = this.items.length - 1; this.notify(index); return index; }
  update(index: number, patch: Partial<Item>) { Object.assign(this.items[index], patch); this.notify(index); }
  notify(index: number) { this.meta.updatedAt = now(); for (const l of this.listeners) l({ index, item: this.items[index] }); this.persist(); }
  persist() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; writeJson(this.file, { meta: this.meta, items: this.items.slice(-3000) }); }, 300);
  }
  setStatus(s: SessionMeta['status']) {
    if (this.meta.status === s) return;
    const wasBusy = this.meta.status === 'running' || this.meta.status === 'permission';
    if (wasBusy && (s === 'idle' || s === 'error')) this.meta.doneAt = now();
    this.meta.status = s; this.emitMeta();
    if (wasBusy && s === 'idle') parkSoon(this);
  }
  // Claude runs this conversation somewhere else right now.
  elsewhere() { return !!this.meta.remote || (!!this.meta.origin && !this.meta.origin.adopted); }

  // ---------------------------------------------------------------- Claude
  ensureClaude() {
    if (this.proc && this.proc.exitCode === null) return;
    if (this.proc) letGo.add(this.proc); // ended, its close not seen yet: the new one takes over
    // --permission-prompt-tool stdio: without it, `claude -p` has no one to ask and
    // denies every prompt itself ("Claude requested permissions to …, but you haven't
    // granted it yet"); with it, prompts arrive as can_use_tool control requests.
    const args = ['-p', ...claudeBridgeArgs(this.meta.cwd), '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-mode', this.meta.permissionMode ?? DEFAULT_MODE, '--permission-prompt-tool', 'stdio'];
    if (this.meta.agentSessionId) args.push('--resume', this.meta.agentSessionId, ...(this.meta.forkPending ? ['--fork-session'] : []));
    if (this.meta.model) args.push('--model', this.meta.model);
    useSshAgent(); // its git push works with the key a terminal loaded
    const run = agentCommand('claude', { ...process.env, HM_RUNNER: '1' });
    const p = spawn(run.cmd, args, { cwd: this.meta.cwd, stdio: ['pipe', 'pipe', 'pipe'], env: run.env });
    this.proc = p;
    let stderr = '';
    p.stderr!.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
    // A process let go (letGo) no longer speaks for the session, even if it ends after
    // the next one started.
    createInterface({ input: p.stdout! }).on('line', (line) => { if (letGo.has(p)) return; try { this.onClaude(JSON.parse(line)); } catch { /* non-JSON noise */ } });
    p.on('error', (e) => { if (letGo.has(p)) return; this.push({ kind: 'error', text: L(`Impossible de lancer claude : ${e.message}`, `Could not start claude: ${e.message}`), at: now() }); this.setStatus('error'); });
    // Effort as a flag setting, not --effort: clearing it later then returns to the
    // real default instead of the launch value. Read before the first message.
    if (this.meta.effort) this.applyEffort(this.meta.effort);
    p.on('close', (code) => {
      if (this.proc === p) this.proc = null;
      if (letGo.has(p)) return;
      for (const [, idx] of this.toolIndex) if ((this.items[idx] as any)?.status === 'running') this.update(idx, { status: 'error' } as any);
      // A Claude Code without auto mode (older, or not offered to this account) refuses to
      // start in it: this session goes on in edits-accepted mode, said once.
      if (code !== 0 && (this.meta.permissionMode ?? DEFAULT_MODE) === 'auto' && /permission[- ]?mode|auto mode|'auto'/i.test(stderr)) {
        this.meta.permissionMode = 'acceptEdits'; this.emitMeta();
        this.push({ kind: 'note', icon: 'mode', text: L('Mode auto indisponible avec ce Claude Code : passage en « Modifications auto ». Renvoie ton message.', 'Auto mode is not available with this Claude Code: switched to “Auto-accept edits”. Send your message again.'), at: now() });
        if (this.meta.status === 'running' || this.meta.status === 'permission') this.setStatus('idle');
        return;
      }
      if (this.meta.status === 'running' || this.meta.status === 'permission') {
        if (code !== 0) this.push({ kind: 'error', text: `${L(`claude s’est arrêté (code ${code}).`, `claude stopped (code ${code}).`)} ${stderr.split('\n').filter(Boolean).slice(-2).join(' ')}`.trim(), at: now() });
        this.setStatus(code === 0 ? 'idle' : 'error');
      }
    });
  }

  sendClaude(o: unknown) { this.proc?.stdin?.write(JSON.stringify(o) + '\n'); }
  applyEffort(effort: string | undefined) {
    this.sendClaude({ type: 'control_request', request_id: randomUUID(), request: { subtype: 'apply_flag_settings', settings: { effortLevel: effort ?? null } } });
  }

  onClaude(m: any) {
    if (m.type === 'control_response') {
      const r = m.response ?? {};
      // Answer to get_context_usage (an older CLI says it does not know it: the estimate stays).
      if (String(r.request_id).startsWith('hm-ctx-')) {
        if (r.subtype !== 'error') this.lastContext = contextFrom(r.response);
        const w = this.ctxRequest;
        if (w && w.id === r.request_id) { this.ctxRequest = null; clearTimeout(w.timer); w.resolve(this.estimate()); }
        return;
      }
      // Answer to our set_permission_mode: refused, the previous mode stays.
      if (this.modeRequests.has(r.request_id)) {
        const prev = this.modeRequests.get(r.request_id)!;
        this.modeRequests.delete(r.request_id);
        if (r.subtype === 'error') { this.meta.permissionMode = prev; this.emitMeta(); this.push({ kind: 'error', text: L(`Mode refusé par claude : ${r.error ?? 'inconnu'}`, `claude refused the mode: ${r.error ?? 'unknown'}`), at: now() }); }
        return;
      }
      // Answer to our set_model: an unknown model keeps the previous one.
      const req = this.modelRequests.get(r.request_id);
      if (!req) return;
      this.modelRequests.delete(r.request_id);
      if (r.subtype === 'error') {
        if (this.meta.model === req.next) { this.meta.model = req.prev; this.emitMeta(); }
        this.push({ kind: 'error', text: L(`Modèle refusé par claude : ${r.error ?? 'inconnu'}`, `claude refused the model: ${r.error ?? 'unknown'}`), at: now() });
      }
      return;
    }
    if (m.type === 'assistant' && m.message?.usage && m.message.model && m.message.model !== '<synthetic>') {
      const u = m.message.usage;
      const used = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.output_tokens ?? 0);
      if (used > 0) { this.meta.context = { used, model: m.message.model }; this.emitMeta(); }
    }
    if (m.type === 'system' && m.subtype === 'compact_boundary') {
      const pre = Number(m.compact_metadata?.pre_tokens);
      const k = Math.round(pre / 1000);
      this.push({ kind: 'note', text: pre ? L(`Conversation compactée : ${k} k tokens résumés.`, `Conversation compacted: ${k}k tokens summarized.`) : L('Conversation compactée.', 'Conversation compacted.'), at: now() });
      return;
    }
    if (m.type === 'system' && m.subtype === 'init' && m.session_id) {
      if (this.meta.agentSessionId !== m.session_id) { this.meta.agentSessionId = m.session_id; delete this.meta.forkPending; this.emitMeta(); }
      return;
    }
    if (m.type === 'stream_event') {
      const e = m.event;
      const key = (i: number) => `${this.currentMsg}:${i}`;
      if (e?.type === 'message_start') this.currentMsg = e.message?.id ?? randomUUID();
      else if (e?.type === 'content_block_start' && e.content_block?.type === 'text') {
        const idx = this.push({ kind: 'assistant', text: '', streaming: true, at: now() });
        this.streamIndex.set(key(e.index), idx);
        this.streamQueue.set(this.currentMsg, [...(this.streamQueue.get(this.currentMsg) ?? []), idx]);
      }
      else if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
        const idx = this.streamIndex.get(key(e.index));
        if (idx !== undefined) this.update(idx, { text: (this.items[idx] as any).text + e.delta.text } as any);
      }
      return;
    }
    if (m.type === 'assistant' && m.message) {
      const msgId = m.message.id;
      // Claude Code emits one assistant event per content block, so the block index
      // here is not the stream index: match final text to streamed items in order.
      (m.message.content ?? []).forEach((b: any) => {
        if (b.type === 'text') {
          const q = this.streamQueue.get(msgId) ?? [];
          const used = this.streamUsed.get(msgId) ?? 0;
          const idx = q[used];
          if (idx !== undefined) { this.streamUsed.set(msgId, used + 1); this.update(idx, { text: b.text, streaming: false } as any); }
          else if (b.text?.trim()) this.push({ kind: 'assistant', text: b.text, at: now() });
        } else if (b.type === 'tool_use' && !this.toolIndex.has(b.id)) {
          this.toolIndex.set(b.id, this.push({ kind: 'tool', id: b.id, name: toolLabel(b.name), summary: summarize(b.name, b.input, this.meta.cwd), status: 'running', at: now() }));
        }
      });
      return;
    }
    // A local command's output (/usage, /recap…): shown, since nothing else will. /compact says so above.
    const local = m.type === 'user' ? localOutput(m.message?.content) : null;
    if (local) {
      if (local.out && !/^Compacted\b/.test(local.out)) this.push({ kind: 'assistant', text: local.out, at: now() });
      if (local.err) this.push({ kind: 'error', text: local.err, at: now() });
      return;
    }
    if (m.type === 'user' && Array.isArray(m.message?.content)) {
      for (const b of m.message.content) {
        if (b.type !== 'tool_result') continue;
        const idx = this.toolIndex.get(b.tool_use_id);
        if (idx !== undefined) this.update(idx, { status: b.is_error ? 'error' : 'done', output: clip(textOf(b.content)) } as any);
      }
      return;
    }
    if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') {
      const r = m.request;
      this.pendingPerms.set(m.request_id, m);
      // Plan mode ends with a plan to approve, not a tool to allow.
      if (r.tool_name === 'ExitPlanMode') this.push({ kind: 'permission', id: m.request_id, tool: 'Plan', summary: L('Plan prêt', 'Plan ready'), plan: String(r.input?.plan ?? ''), status: 'pending', at: now() });
      else this.push({ kind: 'permission', id: m.request_id, tool: toolLabel(r.tool_name), summary: summarize(r.tool_name, r.input, this.meta.cwd), detail: r.input?.description, status: 'pending', at: now() });
      this.setStatus('permission');
      return;
    }
    if (m.type === 'control_request') {
      // Unknown control request: answer so the CLI never hangs.
      this.sendClaude({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: 'not supported by rango' } });
      return;
    }
    if (m.type === 'result') {
      this.items.forEach((it, i) => { if (it.kind === 'assistant' && it.streaming) this.update(i, { streaming: false } as any); });
      this.streamQueue.clear(); this.streamUsed.clear(); this.streamIndex.clear();
      this.push({ kind: 'turn', ok: m.subtype === 'success' && !m.is_error, ms: m.duration_ms, at: now() });
      if (m.is_error && m.result) {
        const text = String(m.result);
        // The CLI often says it twice (an assistant message, then the result): show it once.
        const last = [...this.items].reverse().find((it) => it.kind === 'assistant') as any;
        if (!last || last.text?.trim() !== text.trim()) this.push({ kind: 'error', text, at: now() });
        // Not signed in, or the sign-in expired: say what to do, and which claude ran.
        if (/authentication_error|OAuth (access )?token|invalid api key|run \/login|not logged in|API Error: 401/i.test(text)) {
          const bin = findAgent('claude') ?? 'claude';
          const onPath = (process.env.PATH ?? '').split(delimiter).some((d) => d && join(d, 'claude') === bin);
          this.push({ kind: 'error', text: onPath
            ? L(`Claude Code n’est pas connecté pour ce programme (${bin}) ou sa connexion a expiré. Dans un terminal, lance claude puis /login, et renvoie ton message.`,
              `Claude Code is not signed in for this program (${bin}), or its sign-in expired. In a terminal, run claude then /login, and send your message again.`)
            // A leftover install outside PATH (old npm or nvm version): a fresh one is simpler than reviving it.
            : L(`Le Claude Code trouvé (${bin}) n’est pas celui de ton terminal et sa connexion n’est plus valable. Installe Claude Code (npm i -g @anthropic-ai/claude-code), lance claude pour te connecter, puis relance l’app (rango app --restart).`,
              `The Claude Code found (${bin}) is not the one in your terminal, and its sign-in is no longer valid. Install Claude Code (npm i -g @anthropic-ai/claude-code), run claude to sign in, then restart the app (rango app --restart).`), at: now() });
        }
      }
      this.setStatus('idle');
    }
  }
  currentMsg = '';

  // ---------------------------------------------------------------- Codex
  runCodex(text: string, images: string[] = []) {
    // --image takes several values: `--` ends them so the prompt is not read as an image.
    const img = images.length ? [...images.flatMap((p) => ['--image', p]), '--'] : [];
    const model = [...(this.meta.model ? ['-m', this.meta.model] : []), ...(this.meta.effort ? ['-c', `model_reasoning_effort="${this.meta.effort}"`] : []), ...codexBridgeArgs(this.meta.cwd)];
    const args = ['exec', '--json', '--sandbox', 'workspace-write', '--skip-git-repo-check', ...model, '-C', this.meta.cwd];
    const full = this.meta.agentSessionId ? ['exec', this.meta.forkPending ? 'fork' : 'resume', this.meta.agentSessionId, '--json', '--skip-git-repo-check', ...model, ...img, text] : [...args, ...img, text];
    useSshAgent();
    const run = agentCommand('codex', { ...process.env, HM_RUNNER: '1', HM_SESSION_ID: this.meta.id });
    const p = spawn(run.cmd, full, { cwd: this.meta.cwd, stdio: ['ignore', 'pipe', 'pipe'], env: run.env });
    this.proc = p;
    // The MCP bridge Codex starts for this turn must not register a second session.
    const marker = runnerMarker(this.meta.cwd);
    writeJson(marker, { pid: process.pid, sessionId: this.meta.id, at: now() });
    p.on('close', () => { try { rmSync(marker, { force: true }); } catch { /* gone */ } });
    let stderr = '';
    p.stderr!.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
    createInterface({ input: p.stdout! }).on('line', (line) => { try { this.onCodex(JSON.parse(line)); } catch { /* noise */ } });
    p.on('error', (e) => { this.push({ kind: 'error', text: L(`Impossible de lancer codex : ${e.message}`, `Could not start codex: ${e.message}`), at: now() }); this.setStatus('error'); });
    p.on('close', (code) => {
      this.proc = null;
      if (this.meta.status === 'running') {
        if (code !== 0) this.push({ kind: 'error', text: `${L(`codex s’est arrêté (code ${code}).`, `codex stopped (code ${code}).`)} ${stderr.split('\n').filter(Boolean).slice(-2).join(' ')}`.trim(), at: now() });
        this.setStatus(code === 0 ? 'idle' : 'error');
      }
      void afterTurn(this);
    });
  }

  onCodex(m: any) {
    if (m.type === 'thread.started' && m.thread_id) { if (m.thread_id !== this.meta.agentSessionId) delete this.meta.forkPending; this.meta.agentSessionId = m.thread_id; this.emitMeta(); return; }
    if (m.type === 'turn.completed') {
      const u = m.usage ?? {};
      const used = (u.input_tokens ?? 0) + (u.output_tokens ?? 0);
      if (used) this.meta.context = { used };
      this.push({ kind: 'turn', ok: true, at: now() }); this.setStatus('idle'); return;
    }
    if (m.type === 'turn.failed' || m.type === 'error') { this.push({ kind: 'error', text: String(m.error?.message ?? m.message ?? L('erreur Codex', 'Codex error')), at: now() }); return; }
    const it = m.item;
    if (!it || !String(m.type).startsWith('item.')) return;
    const done = m.type === 'item.completed';
    if (it.type === 'agent_message') { if (done && it.text?.trim()) this.push({ kind: 'assistant', text: it.text, at: now() }); return; }
    let name = '', summary = '', output: string | undefined, failed = false;
    if (it.type === 'command_execution') { name = 'Bash'; summary = String(it.command ?? '').replace(/^\/\S+ -l?c (['"])(.*)\1$/s, '$2'); output = it.aggregated_output; failed = done && it.exit_code !== 0 && it.exit_code != null; }
    else if (it.type === 'file_change') { name = 'Edit'; summary = (it.changes ?? []).map((c: any) => `${c.kind === 'add' ? '+' : c.kind === 'delete' ? '−' : '~'} ${relative(this.meta.cwd, c.path) || c.path}`).join(', '); failed = it.status === 'failed'; }
    else if (it.type === 'mcp_tool_call') { name = it.server === 'rango' || it.server === 'harness-multi' ? teamLabel(it.tool) : `${it.server} · ${it.tool}`; failed = it.status === 'failed'; }
    else if (it.type === 'web_search') { name = 'WebSearch'; summary = it.query ?? ''; }
    else if (it.type === 'todo_list') { name = 'Plan'; summary = (it.items ?? []).map((x: any) => `${x.completed ? '✓' : '·'} ${x.text}`).join('  '); }
    else return; // reasoning and others stay private
    const idx = this.toolIndex.get(it.id);
    const patch = { name, summary, status: done ? (failed ? 'error' : 'done') : 'running', output: output ? clip(output) : undefined } as any;
    if (idx === undefined) this.toolIndex.set(it.id, this.push({ kind: 'tool', id: it.id, ...patch, at: now() }));
    else this.update(idx, patch);
  }

  // ---------------------------------------------------------------- common
  send(text: string, images: ImageInput[] = []) {
    this.cancelPark();
    if (this.meta.remote) throw Object.assign(new Error(L('Cette conversation est dans l’app Claude : reprends-la d’abord.', 'This conversation is in the Claude app: take it back first.')), { code: 'HM_REMOTE_PARKED' });
    if (this.meta.origin && !this.meta.origin.adopted) this.adopt();
    if (this.meta.status === 'running' || this.meta.status === 'permission') throw Object.assign(new Error(L('L’agent travaille encore : attends la fin du tour ou arrête-le.', 'The agent is still working: wait for the turn to end, or stop it.')), { code: 'HM_BUSY' });
    if (!text.trim() && !images.length) throw Object.assign(new Error(L('Message vide.', 'Empty message.')), { code: 'HM_EMPTY' });
    if (!this.meta.title || UNTITLED.includes(this.meta.title)) { this.meta.title = text.replace(/\s+/g, ' ').trim().slice(0, 70) || (images.length ? 'Image' : newTitle()); }
    const names = this.saveImages(images);
    this.push(names.length ? { kind: 'user', text, images: names, at: now() } : { kind: 'user', text, at: now() });
    this.setStatus('running');
    this.toolIndex.clear();
    if (this.meta.agent === 'claude') {
      this.ensureClaude();
      const content = images.length
        ? [...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mediaType, data: im.data } })), ...(text.trim() ? [{ type: 'text', text }] : [])]
        : text;
      this.sendClaude({ type: 'user', message: { role: 'user', content } });
    } else {
      void beforeCodexTurn(this);
      this.runCodex(text.trim() || L('Regarde l’image jointe.', 'Look at the attached image.'), names.map((n) => join(imagesDir(this.meta.id), n)));
    }
  }

  saveImages(images: ImageInput[]): string[] {
    if (!images.length) return [];
    mkdirSync(imagesDir(this.meta.id), { recursive: true });
    return images.map((im) => {
      const name = `${randomUUID()}.${IMAGE_TYPES[im.mediaType]}`;
      writeFileSync(join(imagesDir(this.meta.id), name), Buffer.from(im.data, 'base64'));
      return name;
    });
  }

  answerPermission(requestId: string, allow: boolean) {
    const req = this.pendingPerms.get(requestId);
    if (!req) return false;
    this.pendingPerms.delete(requestId);
    const plan = req.request.tool_name === 'ExitPlanMode';
    const response = allow ? { behavior: 'allow', updatedInput: req.request.input }
      : { behavior: 'deny', message: plan ? L('Pas encore : continue à affiner le plan avec l’utilisateur, sans rien modifier.', 'Not yet: keep refining the plan with the user, without changing anything.') : L('Refusé depuis la page rango.', 'Denied from the rango page.') };
    this.sendClaude({ type: 'control_response', response: { subtype: 'success', request_id: requestId, response } });
    // An approved plan is carried out in the mode the session had before planning.
    if (plan && allow && this.meta.permissionMode === 'plan') this.setPermissionMode(this.beforePlan === 'plan' ? DEFAULT_MODE : this.beforePlan);
    const idx = this.items.findIndex((x) => x.kind === 'permission' && x.id === requestId);
    if (idx >= 0) this.update(idx, { status: allow ? 'allowed' : 'denied' } as any);
    this.setStatus(this.pendingPerms.size ? 'permission' : 'running');
    return true;
  }

  // Model and effort for the next requests (a key left out stays as it is; null
  // or "default" = the CLI's default). Claude switches in place on the control
  // channel, even mid-conversation (set_model, apply_flag_settings); Codex takes
  // them on its next turn. `note` is what the thread shows ("Modèle : Sonnet 5.5").
  // Live when Claude runs (set_permission_mode), else at its next start. One line in the thread.
  setPermissionMode(mode: PermissionMode) {
    if (!validPermissionMode(mode)) throw Object.assign(new Error(L('Mode invalide.', 'Invalid mode.')), { code: 'HM_MODE_INVALID' });
    if (this.meta.agent !== 'claude') throw Object.assign(new Error(L('Les modes sont ceux de Claude.', 'Modes only apply to Claude.')), { code: 'HM_MODE_CLAUDE' });
    const prev = this.meta.permissionMode ?? DEFAULT_MODE;
    if (mode === prev) return;
    if (mode === 'plan') this.beforePlan = prev;
    this.meta.permissionMode = mode;
    if (this.proc && this.proc.exitCode === null) {
      const request_id = `hm-mode-${randomUUID()}`;
      this.modeRequests.set(request_id, prev);
      this.sendClaude({ type: 'control_request', request_id, request: { subtype: 'set_permission_mode', mode } });
    }
    const text = L(`Mode : ${modeLabel(mode)}`, `Mode: ${modeLabel(mode)}`);
    const last = this.items[this.items.length - 1];
    if (last?.kind === 'note' && last.icon === 'mode') this.update(this.items.length - 1, { text, at: now() });
    else if (this.items.length) this.push({ kind: 'note', icon: 'mode', text, at: now() });
    this.emitMeta();
  }

  configure(change: { model?: string | null; effort?: string | null }, note?: string) {
    const norm = (v: string | null | undefined) => (v && v !== 'default' ? v : undefined);
    const model = 'model' in change ? norm(change.model) : this.meta.model;
    const effort = 'effort' in change ? norm(change.effort) : this.meta.effort;
    if (model !== undefined && !validModel(model)) throw invalidModel();
    if (effort !== undefined && !validEffort(effort)) throw invalidEffort();
    if (model === this.meta.model && effort === this.meta.effort) return;
    const live = this.meta.agent === 'claude' && !!this.proc && this.proc.exitCode === null;
    if (model !== this.meta.model) {
      const prev = this.meta.model;
      this.meta.model = model;
      if (live) {
        const request_id = randomUUID();
        this.modelRequests.set(request_id, { prev, next: model });
        this.sendClaude({ type: 'control_request', request_id, request: { subtype: 'set_model', model: model ?? 'default' } });
      }
    }
    if (effort !== this.meta.effort) { this.meta.effort = effort; if (live) this.applyEffort(effort); }
    // One line in the thread; changes in a row rewrite it.
    const text = note || `${L(`Modèle : ${model || 'par défaut'}`, `Model: ${model || 'default'}`)}${effort ? ` · effort ${effort}` : ''}`;
    const last = this.items[this.items.length - 1];
    if (last?.kind === 'note' && last.icon === 'model') this.update(this.items.length - 1, { text, at: now() });
    else if (this.items.length) this.push({ kind: 'note', icon: 'model', text, at: now() });
    this.emitMeta();
  }

  interrupt() {
    // Parked: Escape in its terminal, as one would press it there. A conversation of the
    // Claude app runs in that app's own process: it is stopped from the app.
    if (this.meta.remote) { sendKeys(this.meta.remote.tmux, 'Escape'); return; }
    if (this.meta.origin && !this.meta.origin.adopted) return;
    if (!this.proc) return;
    if (this.meta.agent === 'claude') {
      this.sendClaude({ type: 'control_request', request_id: randomUUID(), request: { subtype: 'interrupt' } });
      setTimeout(() => { if (this.meta.status !== 'idle') this.proc?.kill('SIGINT'); }, 3000);
    } else this.proc.kill('SIGINT');
    for (const [id] of this.pendingPerms) this.answerPermission(id, false);
    this.push({ kind: 'error', text: L('Arrêté.', 'Stopped.'), at: now() });
    this.setStatus('idle');
  }

  // The headless process and the timers. A parked conversation's terminal stays: the
  // Claude app keeps it while rango restarts.
  stop() {
    this.proc?.kill(); this.proc = null;
    if (this.watchTimer) { clearInterval(this.watchTimer); this.watchTimer = null; }
    this.cancelPark();
    this.tail?.stop();
  }
  // Lets the headless process go at once (a message sent meanwhile starts a new one),
  // then waits for it to end.
  stopAndWait(): Promise<void> {
    const p = this.proc;
    this.proc = null;
    if (p) letGo.add(p);
    if (!p || p.exitCode !== null) return Promise.resolve();
    return new Promise((res) => { const t = setTimeout(res, 5000); p.once('close', () => { clearTimeout(t); res(); }); p.kill(); });
  }
  cancelPark() { if (this.parkTimer) { clearTimeout(this.parkTimer); this.parkTimer = null; } }

  // ---------------------------------------------------------------- Claude app (Remote Control)
  // What is said where rango does not drive Claude, read from the transcript and
  // shown like a turn run here.
  follow(file: string, from: number) {
    this.tail?.stop();
    this.tail = new Tail(file, from, (e) => { const ev = readEntry(e); if (ev) this.applyTranscript(ev); this.saveOffset(); }, () => this.endLiveTurn()).start(1000);
  }
  unfollow() { if (!this.tail) return; this.tail.poll(); this.tail.stop(); this.saveOffset(); this.tail = null; }
  saveOffset() {
    const at = this.tail?.done;
    if (at == null) return;
    if (this.meta.remote) this.meta.remote.offset = at;
    else if (this.meta.origin && !this.meta.origin.adopted) this.meta.origin.offset = at;
  }
  endLiveTurn() {
    if (this.pendingEnd === null) return;
    this.pendingEnd = null;
    this.push({ kind: 'turn', ok: true, at: now() });
    this.liveState(false);
  }
  applyTranscript(ev: TranscriptEvent) {
    if (this.pendingEnd !== null && !(ev.kind === 'assistant' && (ev.message?.id ?? '') === this.pendingEnd)) this.endLiveTurn();
    switch (ev.kind) {
      case 'turn-end': return; // what was pending just ended
      case 'title': {
        const t = ev.title.replace(/\s+/g, ' ').trim().slice(0, 70);
        if (this.meta.origin && !this.meta.origin.adopted && t && t !== this.meta.title) { this.meta.title = t; this.emitMeta(); }
        return;
      }
      case 'bridge':
        if (this.meta.remote && ev.url) this.meta.remote.url = ev.url;
        if (this.meta.remote) this.remoteReady();
        return;
      case 'user': {
        this.toolIndex.clear();
        const pics = ev.images ? L(`(${ev.images} image${ev.images > 1 ? 's' : ''})`, `(${ev.images} image${ev.images > 1 ? 's' : ''})`) : '';
        this.push({ kind: 'user', text: [ev.text, pics].filter(Boolean).join('\n'), at: now() });
        this.liveState(true);
        return;
      }
      case 'interrupted':
        this.push({ kind: 'error', text: L('Arrêté.', 'Stopped.'), at: now() });
        this.liveState(false);
        return;
      case 'local': {
        const local = localOutput(ev.content);
        if (local?.out && !/^Compacted\b/.test(local.out)) this.push({ kind: 'assistant', text: local.out, at: now() });
        if (local?.err) this.push({ kind: 'error', text: local.err, at: now() });
        return;
      }
      case 'tool-results': this.onClaude({ type: 'user', message: ev.message }); return;
      case 'assistant':
        this.onClaude({ type: 'assistant', message: ev.message });
        if (ev.turnEnd) this.pendingEnd = ev.message?.id ?? '';
        return;
    }
  }
  // A turn running elsewhere: the row and the page show it like one run here.
  liveState(busy: boolean) {
    const r = this.meta.remote;
    const before = `${r?.state}|${this.meta.status}`;
    if (r && r.state !== 'starting') r.state = busy ? 'busy' : 'idle';
    const st = busy ? 'running' : 'idle';
    if (this.meta.status !== st) this.setStatus(st);
    else if (before !== `${r?.state}|${this.meta.status}`) this.emitMeta();
  }
  remoteReady() {
    const r = this.meta.remote;
    if (!r) return;
    if (r.state !== 'starting') { this.emitMeta(); return; }
    r.state = 'idle';
    if (!r.auto) this.push({ kind: 'note', icon: 'remote', text: L('Dans l’app Claude : continue sur ton téléphone ou dans Desktop. Écris ici pour la reprendre dans rango.', 'In the Claude app: go on from your phone or Desktop. Write here to take it back into rango.'), at: now() });
    this.emitMeta();
  }
  // To the Claude app: the headless process ends (one process per conversation),
  // then Claude Code resumes it in a terminal with Remote Control on.
  // auto: sent by rango itself (parkSoon, autoPark), not by the Phone button.
  async toRemote(opts: { auto?: boolean } = {}) {
    const fail = (code: string, fr: string, en: string) => Object.assign(new Error(L(fr, en)), { code });
    if (!remoteEnabled()) throw fail('HM_REMOTE_OFF', 'Le passage à l’app Claude n’est pas activé sur ce rango.', 'Handing over to the Claude app is not turned on for this rango.');
    if (this.meta.remote) return;
    if (this.meta.agent !== 'claude') throw fail('HM_REMOTE_CLAUDE', 'Seules les sessions Claude passent dans l’app Claude.', 'Only Claude sessions go to the Claude app.');
    if (this.meta.origin && !this.meta.origin.adopted) throw fail('HM_REMOTE_APP', 'Cette conversation est déjà dans l’app Claude.', 'This conversation is already in the Claude app.');
    if (!this.meta.agentSessionId || this.meta.forkPending) throw fail('HM_REMOTE_EMPTY', 'Écris d’abord un message : il n’y a encore rien à envoyer à l’app.', 'Write a message first: there is nothing to send to the app yet.');
    if (this.meta.status === 'running' || this.meta.status === 'permission') throw fail('HM_BUSY', 'L’agent travaille encore : attends la fin du tour ou arrête-le.', 'The agent is still working: wait for the turn to end, or stop it.');
    if (!tmuxAvailable()) throw fail('HM_NO_TMUX', 'tmux est nécessaire pour passer une conversation à l’app Claude.', 'tmux is needed to hand a conversation over to the Claude app.');
    this.cancelPark();
    await this.stopAndWait();
    // A message sent while the process ended: the conversation stays here.
    if (this.meta.remote || this.meta.status !== 'idle' || this.proc) return;
    const name = `rc-${this.meta.id.replace(/[^\w]/g, '').slice(0, 8)}`;
    if (paneAlive(name)) killPane(name);
    const id = this.meta.agentSessionId;
    const file = transcriptOf(this.meta.cwd, id);
    const offset = fileSize(file);
    const title = UNTITLED.includes(this.meta.title) ? 'rango' : this.meta.title.replace(/\s+/g, ' ').trim().slice(0, 60);
    const run = agentCommand('claude', { ...process.env });
    const args = ['--resume', id, '--remote-control', title, '--permission-mode', this.meta.permissionMode ?? DEFAULT_MODE, ...claudeBridgeArgs(this.meta.cwd), ...(this.meta.model ? ['--model', this.meta.model] : [])];
    const r = startPane(name, this.meta.cwd, [run.cmd, ...args], { PATH: run.env.PATH ?? '', HM_RUNNER: '1' });
    if (r.code !== 0) throw fail('HM_REMOTE_START', `tmux : ${r.out.trim()}`, `tmux: ${r.out.trim()}`);
    this.meta.remote = { state: 'starting', since: now(), tmux: name, offset, ...(opts.auto ? { auto: true as const } : {}) };
    this.emitMeta();
    this.follow(file, offset);
    this.watch();
  }
  // While parked: answers the first screens until Remote Control is on, then checks
  // that the terminal is still there.
  watch() {
    const r0 = this.meta.remote;
    if (!r0) return;
    const name = r0.tmux, seen = new Set<string>(), t0 = Date.now();
    let tick = 0;
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = setInterval(() => {
      const r = this.meta.remote;
      if (!r || r.tmux !== name) { if (this.watchTimer) clearInterval(this.watchTimer); this.watchTimer = null; return; }
      if (r.state !== 'starting') {
        if (++tick % 5 === 0 && !paneAlive(name)) this.remoteGone(L('Elle n’est plus dans l’app Claude (son processus s’est arrêté) : la suite se fait ici.', 'It is no longer in the Claude app (its process stopped): it goes on here.'));
        return;
      }
      const st = answerScreens(name, seen);
      if (st === 'active') { this.tail?.poll(); this.remoteReady(); }
      else if (st === 'gone') this.remoteGone(L('Claude Code s’est arrêté pendant le passage à l’app Claude : la conversation reste dans rango.', 'Claude Code stopped while handing over to the Claude app: the conversation stays in rango.'), true);
      else if (Date.now() - t0 > 90_000) {
        killPane(name);
        this.remoteGone(L('Remote Control n’a pas démarré (est-il disponible pour ce compte ?) : la conversation reste dans rango.', 'Remote Control did not start (is it available for this account?): the conversation stays in rango.'), true);
      }
    }, 1000);
    this.watchTimer.unref?.();
  }
  remoteGone(text: string, failed = false) {
    if (this.watchTimer) { clearInterval(this.watchTimer); this.watchTimer = null; }
    this.unfollow();
    const r = this.meta.remote;
    if (!r) return;
    delete this.meta.remote;
    // Sent there by rango itself: only the log hears about it, the next answer tries again.
    if (r.auto) log(`remote ${this.meta.id}: ${text}`);
    else this.push(failed ? { kind: 'error', text, at: now() } : { kind: 'note', icon: 'remote', text, at: now() });
    if (this.meta.status !== 'idle') this.setStatus('idle'); else this.emitMeta();
  }
  // Back from the Claude app, between two turns: its terminal closes, the next
  // message resumes the conversation here. quiet: no note in the thread (writing here
  // took back a conversation rango had sent there by itself, or one makes room).
  async fromRemote(quiet = false) {
    const r = this.meta.remote;
    if (!r) return;
    this.tail?.poll();
    if (this.meta.remote?.state === 'busy') throw Object.assign(new Error(L('Claude répond dans l’app Claude : attends la fin de sa réponse (ou arrête-la), puis écris ici.', 'Claude is answering in the Claude app: wait for the answer to end (or stop it), then write here.')), { code: 'HM_REMOTE_BUSY' });
    if (this.watchTimer) { clearInterval(this.watchTimer); this.watchTimer = null; }
    killPane(r.tmux);
    for (let i = 0; i < 50 && paneAlive(r.tmux); i++) await new Promise((res) => setTimeout(res, 100));
    this.unfollow();
    delete this.meta.remote;
    if (!quiet) this.push({ kind: 'note', icon: 'remote', text: L('De retour dans rango : elle n’est plus active dans l’app Claude.', 'Back in rango: no longer active in the Claude app.'), at: now() });
    if (this.meta.status !== 'idle') this.setStatus('idle'); else this.emitMeta();
  }
  // Started from the Claude app, it goes on in rango: from here on a copy (Claude's
  // --fork-session), so the app's conversation and its process stay as they are.
  adopt() {
    const o = this.meta.origin;
    if (!o || o.adopted) return;
    if (this.meta.status === 'running') throw Object.assign(new Error(L('Claude répond dans l’app Claude : attends la fin de sa réponse, puis écris ici.', 'Claude is answering in the Claude app: wait for the answer to end, then write here.')), { code: 'HM_REMOTE_BUSY' });
    this.unfollow();
    // A Claude already resumed here without the copy flag would write in the app's own
    // conversation: it goes, and the next one starts as the copy.
    void this.stopAndWait();
    o.adopted = true;
    this.meta.forkPending = true;
    this.push({ kind: 'note', icon: 'remote', text: parkAfterTurn()
      ? L('La suite se fait dans une copie. L’originale reste telle quelle dans l’app Claude, et la copie y arrivera après la réponse.', 'It goes on in a copy. The original stays as it is in the Claude app, and the copy shows up there after the answer.')
      : L('La suite se fait dans rango. Dans l’app Claude, la conversation d’origine reste telle quelle ; le bouton Téléphone renverra celle-ci vers l’app.', 'It goes on in rango. In the Claude app, the original conversation stays as it is; the Phone button sends this one back to the app.'), at: now() });
    this.emitMeta();
  }
  // After a restart of rango: a parked conversation whose terminal is still there is
  // followed again; one started from the Claude app too.
  reattach() {
    const r = this.meta.remote;
    if (r) {
      if (!remoteEnabled() || !this.meta.agentSessionId || !paneAlive(r.tmux)) {
        delete this.meta.remote;
        if (!r.auto) this.push({ kind: 'note', icon: 'remote', text: L('Elle n’est plus dans l’app Claude : la suite se fait ici.', 'It is no longer in the Claude app: it goes on here.'), at: now() });
      } else {
        if (r.state === 'busy') this.meta.status = 'running';
        this.follow(transcriptOf(this.meta.cwd, this.meta.agentSessionId), r.offset);
        this.watch();
      }
    }
    const o = this.meta.origin;
    if (o && !o.adopted && remoteEnabled()) this.follow(o.file, o.offset);
  }
}

// Codex has no hooks: the runner tells the team (session, working state, card).
async function beforeCodexTurn(s: Session) {
  try {
    const { resolveCtx, newSession, loadSession, saveSession } = await import('../client/core.ts');
    const { call, target } = await import('../client/transport.ts');
    const ctx = resolveCtx(s.meta.cwd);
    if ('error' in ctx) return;
    if (!loadSession(s.meta.id)) {
      const { sessionStart } = await import('../client/hooks.ts');
      const sess = newSession(ctx, s.meta.id, 'codex');
      const { taskFrom } = await import('../client/github.ts');
      sess.task = taskFrom(s.meta.title) ?? undefined; // Codex has no prompt hook: the session title is its first message
      await sessionStart(ctx, sess, false, 'codex', false);
    } else saveSession(loadSession(s.meta.id)!);
    await call(target(ctx.m), 'POST', `/v1/sessions/${encodeURIComponent(s.meta.id)}/state`, { state: 'working', seq: Date.now() }, 1500).catch(() => {});
  } catch (e) { log(`runner codex start: ${e}`); }
}
async function afterTurn(s: Session) {
  try {
    const { runBuilder } = await import('../client/builder.ts');
    await runBuilder({ cwd: s.meta.cwd, sessionId: s.meta.id, state: 'waiting', agent: 'codex' });
  } catch (e) { log(`runner codex card: ${e}`); }
}

// The app's sessions belong to the team as long as the app has them, not only
// while an agent process runs: registered at start (with title and card), then a
// heartbeat while the app is open. Claude sessions are known to the hub by
// Claude's own id, Codex ones by the app's.
let teamSynced = new Set<string>();
export async function syncTeamSessions() {
  const { resolveCtx, newSession, loadSession, saveSession } = await import('../client/core.ts');
  const { call, target } = await import('../client/transport.ts');
  const { taskFrom } = await import('../client/github.ts');
  const shown = new Set(listProjects().map((p) => p.id));
  for (const meta of listSessions()) {
    const hubId = meta.agent === 'claude' ? meta.agentSessionId : meta.id;
    if (!hubId) continue; // never ran: nothing to show yet
    if (!shown.has(meta.projectId)) continue; // repo removed from the sidebar: no heartbeat, the team sees it go inactive
    try {
      const ctx = resolveCtx(meta.cwd);
      if ('error' in ctx) continue;
      if (!teamSynced.has(hubId)) {
        const sess = loadSession(hubId) ?? newSession(ctx, hubId, meta.agent);
        if (!sess.task) sess.task = taskFrom(meta.title) ?? undefined;
        saveSession(sess);
        const { sessionStart } = await import('../client/hooks.ts');
        await sessionStart(ctx, sess, false, meta.agent, false);
        const { runBuilder } = await import('../client/builder.ts');
        await runBuilder({ cwd: meta.cwd, sessionId: hubId, agent: meta.agent });
        teamSynced.add(hubId);
      } else {
        await call(target(ctx.m), 'POST', `/v1/sessions/${encodeURIComponent(hubId)}/heartbeat`, {}, 1500);
      }
    } catch (e) { log(`team sync ${meta.id}: ${(e as any)?.code ?? e}`); }
  }
}

// ---------------------------------------------------------------- registry
const sessions = new Map<string, Session>();
// Claude processes a session let go of (a copy or the Claude app takes over): what they
// still print or how they end no longer changes the session.
const letGo = new WeakSet<ChildProcess>();

function load(id: string): Session | null {
  if (sessions.has(id)) return sessions.get(id)!;
  const f = readJson<SessionFile | null>(fileOf(id), null);
  if (!f) return null;
  if (f.meta.status !== 'idle') f.meta.status = 'idle'; // processes do not survive a restart
  const s = new Session(f);
  sessions.set(id, s);
  s.reattach();
  return s;
}

export function listSessions(): SessionMeta[] {
  mkdirSync(dir(), { recursive: true });
  const read = () => readdirSync(dir()).filter((f) => f.endsWith('.json')).map((f) => load(f.slice(0, -5))?.meta).filter(Boolean) as SessionMeta[];
  let metas = read();
  if (remoteEnabled() && importAppSessions(metas)) metas = read();
  return metas.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

// ---------------------------------------------------------------- Claude app conversations
// Conversations started from the Claude app in a project's folder (or any Claude
// Code rango did not start there) join the list, every 20 seconds at most.
let lastImport = 0;
// Conversations deleted from rango: the next scan does not bring them back.
const dismissedFile = () => join(stateDir(), 'app', 'dismissed.json');
const transcriptId = (file: string) => file.replace(/^.*[\\/]/, '').replace(/\.jsonl$/, '');
function dismiss(ids: (string | undefined)[]) {
  const all = new Set(readJson<string[]>(dismissedFile(), []));
  for (const id of ids) if (id) all.add(id);
  writeJson(dismissedFile(), [...all].slice(-5000));
}
// Right now, not in up to 20 seconds (tests, and a page asking for it).
export function scanAppSessions(): SessionMeta[] { lastImport = 0; return listSessions(); }
function importAppSessions(metas: SessionMeta[]): boolean {
  if (Date.now() - lastImport < 20_000) return false;
  lastImport = Date.now();
  const known = new Set<string>(readJson<string[]>(dismissedFile(), []));
  for (const m of metas) {
    if (m.agentSessionId) known.add(m.agentSessionId);
    if (m.origin) known.add(transcriptId(m.origin.file));
  }
  let added = false;
  for (const p of listProjects()) {
    for (const t of findTranscripts(p.path, known)) {
      try { importTranscript(t, p); known.add(t.id); added = true; } catch (e) { log(`import ${t.file}: ${e}`); }
    }
  }
  return added;
}
function importTranscript(t: FoundTranscript, p: Project) {
  const id = randomUUID();
  const meta: SessionMeta = {
    id, projectId: p.id, agent: 'claude', title: t.title || newTitle(), cwd: t.cwd, branch: currentBranch(t.cwd), isolated: t.cwd !== p.path,
    agentSessionId: t.id, createdAt: t.firstAt || now(), updatedAt: now(), status: 'idle', origin: { kind: 'app', file: t.file, offset: 0 },
  };
  const s = new Session({ meta, items: [] });
  // The history at once, then what comes, live.
  const history = new Tail(t.file, 0, (e) => { const ev = readEntry(e); if (ev) s.applyTranscript(ev); });
  history.poll();
  s.endLiveTurn();
  meta.origin!.offset = history.done;
  meta.updatedAt = new Date(t.mtime).toISOString();
  delete meta.doneAt; // nothing new for the person: it was not running here
  sessions.set(id, s);
  if (s.saveTimer) { clearTimeout(s.saveTimer); s.saveTimer = null; }
  writeJson(fileOf(id), { meta, items: s.items.slice(-3000) });
  s.follow(t.file, meta.origin!.offset);
}

// The page tells when it is visible; once it has not been for a while (the laptop
// closed, the window hidden), recent conversations go to the Claude app by themselves.
let uiSeenAt = Date.now();
export function markUiSeen() { uiSeenAt = Date.now(); }
let remoteLoop: NodeJS.Timeout | null = null;
export function startRemoteLoop() {
  if (remoteLoop || !remoteEnabled()) return;
  remoteLoop = setInterval(() => { void autoPark(); }, 30_000);
  remoteLoop.unref?.();
}
export async function autoPark(at = Date.now()): Promise<string[]> {
  const away = awayMinutes();
  if (!remoteEnabled() || !away || at - uiSeenAt < away * 60_000) return [];
  const metas = listSessions();
  let room = remoteMax() - metas.filter((m) => m.remote).length;
  const recent = at - 12 * 3_600_000;
  const parked: string[] = [];
  for (const m of metas) {
    if (room <= 0) break;
    if (!parkable(m) || Date.parse(m.updatedAt) < recent) continue;
    const s = load(m.id);
    if (!s) continue;
    try { await s.toRemote({ auto: true }); room--; parked.push(m.id); } catch (e) { log(`park ${m.id}: ${(e as any)?.code ?? e}`); }
  }
  return parked;
}
// A Claude conversation run here, between two turns, with something to hand over.
const parkable = (m: SessionMeta) => m.agent === 'claude' && !m.remote && !!m.agentSessionId && !m.forkPending && !(m.origin && !m.origin.adopted) && m.status === 'idle';

// On a server, a conversation answered here goes back to the Claude app by itself a
// few seconds later (HM_REMOTE_AFTER_SEC), so it shows in the app too. At most
// remoteMax() at once: the one rango sent there longest ago gives its place, and stays
// in the app's list as offline. One sent with the Phone button keeps its place.
const parkAfterTurn = () => remoteEnabled() && afterTurnSeconds() >= 0 && remoteMax() > 0;
let parkQueue: Promise<void> = Promise.resolve();
function parkSoon(s: Session) {
  if (!parkAfterTurn() || !parkable(s.meta)) return;
  s.cancelPark();
  s.parkTimer = setTimeout(() => {
    s.parkTimer = null;
    // One at a time, so the count of parked ones stays right; a failure does not stop the next.
    parkQueue = parkQueue.then(() => parkWithRoom(s)).catch((e) => log(`park ${s.meta.id}: ${e}`));
  }, afterTurnSeconds() * 1000);
  s.parkTimer.unref?.();
}
async function parkWithRoom(s: Session) {
  if (sessions.get(s.meta.id) !== s || !parkable(s.meta)) return; // deleted, or written to meanwhile
  const parked = listSessions().filter((m) => m.remote && m.id !== s.meta.id);
  if (parked.length >= remoteMax()) {
    const oldest = parked.filter((m) => m.remote!.auto && m.remote!.state === 'idle' && m.status === 'idle').sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt))[0];
    if (!oldest) return; // none free (answering in the app, or sent with the Phone button): this one stays here
    try { await load(oldest.id)?.fromRemote(true); } catch (e) { log(`unpark ${oldest.id}: ${(e as any)?.code ?? e}`); return; }
  }
  try { await s.toRemote({ auto: true }); } catch (e) { log(`park ${s.meta.id}: ${(e as any)?.code ?? e}`); }
}
export const getSession = (id: string) => load(id);

export function createSession(projectId: string, agent: Agent, isolated: boolean, model?: string | null, effort?: string | null, permissionMode?: PermissionMode | null): Session {
  const p = projectById(projectId) as Project | undefined;
  if (!p) throw Object.assign(new Error(L('Projet inconnu.', 'Unknown project.')), { code: 'HM_PROJECT_UNKNOWN' });
  if (!agentsAvailable()[agent]) throw Object.assign(new Error(L(`${agent} n’est pas installé sur ce laptop.`, `${agent} is not installed on this laptop.`)), { code: 'HM_AGENT_MISSING' });
  if (model && model !== 'default' && !validModel(model)) throw invalidModel();
  if (effort && effort !== 'default' && !validEffort(effort)) throw invalidEffort();
  const id = randomUUID();
  let cwd = p.path, branch = currentBranch(p.path);
  if (isolated) { const wt = createWorktree(p, `${agent}-${id.slice(0, 6)}`); cwd = wt.path; branch = wt.branch; }
  const meta: SessionMeta = { id, projectId, agent, title: newTitle(), cwd, branch, isolated, createdAt: now(), updatedAt: now(), status: 'idle' };
  if (model && model !== 'default') meta.model = model;
  if (effort && effort !== 'default') meta.effort = effort;
  if (agent === 'claude' && permissionMode && validPermissionMode(permissionMode) && permissionMode !== DEFAULT_MODE) meta.permissionMode = permissionMode;
  const s = new Session({ meta, items: [] });
  sessions.set(id, s);
  writeJson(fileOf(id), { meta, items: [] });
  return s;
}

// Continue a session in a new worktree: same agent, same conversation (Claude's
// transcript is copied to the worktree's project folder so --resume finds it),
// a fresh branch hm/<agent>-<id> from the repo's HEAD. The repo folder keeps its
// uncommitted changes; the old session points to the new one.
export function continueInWorktree(id: string): Session {
  const old = load(id);
  if (!old) throw unknown();
  if (old.meta.isolated) throw Object.assign(new Error(L('Cette session est déjà dans un worktree.', 'This session is already in a worktree.')), { code: 'HM_ALREADY_WORKTREE' });
  if (old.meta.status !== 'idle') throw Object.assign(new Error(L('Attends la fin du tour (ou arrête-le) avant de passer dans un worktree.', 'Wait for the turn to end (or stop it) before moving to a worktree.')), { code: 'HM_BUSY' });
  if (old.meta.remote || (old.meta.origin && !old.meta.origin.adopted)) throw Object.assign(new Error(L('Reprends d’abord la conversation dans rango (écris-lui un message).', 'Take the conversation back into rango first (send it a message).')), { code: 'HM_REMOTE_PARKED' });
  old.stop();
  const s = createSession(old.meta.projectId, old.meta.agent, true, old.meta.model, old.meta.effort, old.meta.permissionMode);
  if (old.meta.agentSessionId) {
    s.meta.agentSessionId = old.meta.agentSessionId;
    if (old.meta.agent === 'claude') {
      const projects = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects');
      const key = (p: string) => p.replace(/[^a-zA-Z0-9]/g, '-');
      const src = join(projects, key(old.meta.cwd), `${old.meta.agentSessionId}.jsonl`);
      if (existsSync(src)) { mkdirSync(join(projects, key(s.meta.cwd)), { recursive: true }); copyFileSync(src, join(projects, key(s.meta.cwd), `${old.meta.agentSessionId}.jsonl`)); }
    }
  }
  const oldImages = imagesDir(old.meta.id);
  if (existsSync(oldImages)) { mkdirSync(imagesDir(s.meta.id), { recursive: true }); for (const f of readdirSync(oldImages)) copyFileSync(join(oldImages, f), join(imagesDir(s.meta.id), f)); }
  s.meta.title = old.meta.title;
  s.meta.continuedFrom = old.meta.id;
  const where = relative(projectById(s.meta.projectId)?.path ?? '', s.meta.cwd);
  s.items = [...old.items.filter((x) => x.kind !== 'permission' || x.status !== 'pending'), { kind: 'note', text: L(`Suite dans le worktree ${s.meta.branch} (${where}). Le dossier du repo garde ses modifications non commitées.`, `Continued here, in the worktree ${s.meta.branch} (${where}). The repo folder keeps its uncommitted changes.`), at: now() }];
  s.emitMeta();
  old.meta.continuedIn = s.meta.id;
  old.push({ kind: 'note', text: L(`Continuée dans le worktree ${s.meta.branch}.`, `Continued in the worktree ${s.meta.branch}.`), at: now() });
  old.emitMeta();
  return s;
}

function unknown() { return Object.assign(new Error(L('Session inconnue.', 'Unknown session.')), { code: 'HM_SESSION_UNKNOWN' }); }
const hubIdOf = (m: SessionMeta) => (m.agent === 'claude' ? m.agentSessionId : m.id);

// Rename: the app's title, and what teammates see (the session's task, on a new card).
export function renameSession(id: string, title: string): Session {
  const s = load(id);
  if (!s) throw unknown();
  const clean = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 70);
  if (!clean) throw Object.assign(new Error(L('Donne un nom à la session.', 'Give the session a name.')), { code: 'HM_BAD_TITLE' });
  if (clean === s.meta.title) return s;
  s.meta.title = clean;
  s.emitMeta();
  void shareTitle(s.meta);
  return s;
}
async function shareTitle(meta: SessionMeta) {
  const hubId = hubIdOf(meta);
  if (!hubId) return; // never ran: the team gets the title when it first syncs
  try {
    const { resolveCtx, loadSession, saveSession } = await import('../client/core.ts');
    if ('error' in resolveCtx(meta.cwd)) return;
    const sess = loadSession(hubId);
    if (!sess) return;
    const { taskFrom } = await import('../client/github.ts');
    sess.task = taskFrom(meta.title) ?? sess.task;
    saveSession(sess);
    const { runBuilder } = await import('../client/builder.ts');
    await runBuilder({ cwd: meta.cwd, sessionId: hubId, agent: meta.agent });
  } catch (e) { log(`rename ${meta.id}: ${(e as any)?.code ?? e}`); }
}

// The Git panel moved a folder to a new branch (start again from main): the
// sessions working there follow it, and teammates see it on their cards.
export function followBranch(cwd: string, branch: string) {
  for (const m of listSessions()) {
    if (m.cwd !== cwd || m.branch === branch) continue;
    const s = load(m.id);
    if (!s) continue;
    const was = s.meta.branch;
    s.meta.branch = branch;
    s.push({ kind: 'note', text: L(`${was} était déjà fusionnée : la suite se fait sur la nouvelle branche ${branch}.`, `${was} was already merged: work goes on in the new branch ${branch}.`), at: now() });
    s.emitMeta();
    void shareBranch(s.meta);
  }
}
async function shareBranch(meta: SessionMeta) {
  const hubId = hubIdOf(meta);
  if (!hubId) return;
  try {
    const { resolveCtx } = await import('../client/core.ts');
    if ('error' in resolveCtx(meta.cwd)) return;
    const { runBuilder } = await import('../client/builder.ts');
    await runBuilder({ cwd: meta.cwd, sessionId: hubId, agent: meta.agent });
  } catch (e) { log(`branch ${meta.id}: ${(e as any)?.code ?? e}`); }
}

// Duplicate, like Claude Code's fork: the same conversation up to now, then each
// goes its own way (the copy's first run forks the agent's conversation). Same
// folder and branch: the files are shared, not copied.
export function duplicateSession(id: string): Session {
  const old = load(id);
  if (!old) throw unknown();
  if (old.meta.status === 'running' || old.meta.status === 'permission') throw Object.assign(new Error(L('Attends la fin du tour (ou arrête-le) avant de dupliquer.', 'Wait for the turn to end (or stop it) before duplicating.')), { code: 'HM_BUSY' });
  const o = old.meta;
  const meta: SessionMeta = {
    id: randomUUID(), projectId: o.projectId, agent: o.agent, title: `${L('Copie', 'Copy')} · ${o.title}`.slice(0, 70), cwd: o.cwd, branch: o.branch, isolated: o.isolated,
    createdAt: now(), updatedAt: now(), status: 'idle', duplicateOf: o.id,
    ...(o.model ? { model: o.model } : {}), ...(o.effort ? { effort: o.effort } : {}), ...(o.permissionMode ? { permissionMode: o.permissionMode } : {}), ...(o.context ? { context: { ...o.context } } : {}),
    ...(o.agentSessionId ? { agentSessionId: o.agentSessionId, forkPending: true } : {}),
  };
  const oldImages = imagesDir(o.id);
  if (existsSync(oldImages)) { mkdirSync(imagesDir(meta.id), { recursive: true }); for (const f of readdirSync(oldImages)) copyFileSync(join(oldImages, f), join(imagesDir(meta.id), f)); }
  const items: Item[] = [...old.items.filter((x) => x.kind !== 'permission' || x.status !== 'pending').map((x) => ({ ...x })),
    { kind: 'note', text: L(`Copie de « ${o.title} » : la conversation continue ici sans changer l’originale. Même dossier, même branche : les fichiers sont partagés.`, `Copy of “${o.title}”: the conversation goes on here without changing the original. Same folder, same branch: the files are shared.`), at: now() }];
  const s = new Session({ meta, items });
  sessions.set(meta.id, s);
  writeJson(fileOf(meta.id), { meta, items });
  return s;
}

// Delete from the app: the agent stops, the team sees the session end. The files,
// commits, worktree, and the agent's own transcript stay where they are.
// The worktree of an isolated session and what deleting it along would lose;
// sharedWith: other sessions working in it (a copy), which keep it.
export function worktreeInfo(id: string): (WorktreeLoss & { sharedWith: string[] }) | null {
  const s = load(id);
  if (!s) throw unknown();
  const p = s.meta.isolated ? projectById(s.meta.projectId) : undefined;
  const loss = p ? worktreeLoss(p.path, s.meta.cwd) : null;
  if (!loss) return null;
  return { ...loss, sharedWith: listSessions().filter((m) => m.id !== id && m.cwd === s.meta.cwd).map((m) => m.title) };
}

// Delete: the conversation leaves the app and the team. With worktree, an isolated
// session's worktree goes too, unless another session works in it.
export async function deleteSession(id: string, opts: { worktree?: boolean } = {}): Promise<{ worktree: WorktreeRemoval | null } | null> {
  const s = load(id);
  if (!s) return null;
  s.stop();
  if (s.meta.remote) killPane(s.meta.remote.tmux); // no longer in the Claude app either
  if (remoteEnabled()) dismiss([s.meta.agentSessionId, s.meta.origin && transcriptId(s.meta.origin.file)]);
  if (s.saveTimer) { clearTimeout(s.saveTimer); s.saveTimer = null; } // a pending save would bring it back
  sessions.delete(id);
  rmSync(fileOf(id), { force: true });
  rmSync(imagesDir(id), { recursive: true, force: true });
  for (const other of listSessions()) {
    let changed = false;
    for (const k of ['continuedFrom', 'continuedIn', 'duplicateOf'] as const) if (other[k] === id) { delete other[k]; changed = true; }
    if (changed) load(other.id)?.emitMeta();
  }
  const hubId = hubIdOf(s.meta);
  if (hubId) teamSynced.delete(hubId);
  // In the background: the page does not wait for the hub.
  const ended = hubId ? endOnHub(s.meta, hubId) : null;
  const p = opts.worktree && s.meta.isolated ? projectById(s.meta.projectId) : undefined;
  if (!p || listSessions().some((m) => m.cwd === s.meta.cwd)) return { worktree: null };
  // The hub finds the team from the folder: it hears first, a few seconds at most.
  if (ended) await Promise.race([ended, new Promise((r) => setTimeout(r, 3000))]);
  return { worktree: await removeWorktree(p.path, s.meta.cwd) };
}
// Remove a repo from the sidebar: its sessions stay on disk, untouched, and come back
// with it. Not while an agent works there; idle agent processes are stopped.
export function removeProject(projectId: string): Project {
  const mine = listSessions().filter((m) => m.projectId === projectId);
  if (mine.some((m) => m.status === 'running' || m.status === 'permission')) throw Object.assign(new Error(L('Un agent travaille encore dans ce repo. Attends la fin du tour ou arrête-le, puis réessaie.', 'An agent is still working in this repo. Wait for the turn to end or stop it, then try again.')), { code: 'HM_BUSY' });
  const p = hideProject(projectId);
  for (const m of mine) load(m.id)?.stop();
  return p;
}

async function endOnHub(meta: SessionMeta, hubId: string) {
  try {
    if ('error' in (await import('../client/core.ts')).resolveCtx(meta.cwd)) return;
    const { runBuilder } = await import('../client/builder.ts');
    await runBuilder({ cwd: meta.cwd, sessionId: hubId, state: 'ended', agent: meta.agent });
  } catch (e) { log(`delete ${meta.id}: ${(e as any)?.code ?? e}`); }
}

export function stopAll() { for (const s of sessions.values()) s.stop(); }
export { Session };
export const sessionsDirExists = () => existsSync(dir());
