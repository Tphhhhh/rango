// Models (and the effort levels each one takes) the page can offer, asked of
// the user's own CLIs so the list follows their account and CLI version:
// Claude answers `initialize` over stream-json (a local call, no model
// request), Codex prints its catalog with `codex debug models`. Cached per app
// server; a fallback list keeps the picker usable when a CLI cannot be asked.
import { spawn, execFile } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { log } from '../client/local.ts';
import type { Agent } from './runner.ts';
import { agentCommand } from './agents.ts';
import { appLang } from './lang.ts';

// efforts: levels the model takes, lowest first; absent = no effort setting (Haiku 4.5).
export interface ModelOption { value: string; label: string; description?: string; resolved?: string; main: boolean; efforts?: string[] }
export interface ModelList { default: { label?: string; resolved?: string; efforts?: string[] }; models: ModelOption[]; fallback?: boolean }

// A model value is passed to the CLI as an argument: aliases ("sonnet"), ids
// ("claude-sonnet-5-5", "gpt-6.2-sol"), Claude's "[1m]" suffix. Never a flag.
export const validModel = (v: unknown): v is string => typeof v === 'string' && v.length <= 100 && /^[A-Za-z0-9][\w.:\-[\]]*$/.test(v);
// Effort levels are plain words ("low", "xhigh", "max"…); the CLI knows which apply.
export const validEffort = (v: unknown): v is string => typeof v === 'string' && /^[a-z]{2,16}$/.test(v);
const EFFORT_FR: Record<string, string> = { none: 'aucun', minimal: 'minimal', low: 'bas', medium: 'moyen', high: 'élevé', xhigh: 'très élevé', max: 'max', ultra: 'ultra' };
export const effortLabel = (e: string) => (appLang() === 'fr' ? EFFORT_FR[e] : undefined) ?? e;
const levels = (v: unknown) => (Array.isArray(v) ? v.filter(validEffort) : []);

// `configured`: the "model" of the user's Claude settings, which wins over the
// CLI's recommended default when no --model is given.
export function claudeModelsFrom(raw: any[], configured?: string): ModelList {
  const models: ModelOption[] = raw.filter((m) => m && m.value !== 'default' && validModel(m.value)).map((m) => ({
    value: m.value, label: String(m.displayName || m.value), description: m.description || undefined, resolved: m.resolvedModel || undefined,
    main: !String(m.value).startsWith('claude-'), // aliases first ("opus", "sonnet"…), full ids under "more"
    efforts: m.supportsEffort && levels(m.supportedEffortLevels).length ? levels(m.supportedEffortLevels) : undefined,
  }));
  const pick = configured ? models.find((m) => m.value === configured || m.resolved === configured) : undefined;
  if (configured && !pick) return { default: { label: configured, resolved: configured }, models };
  const def = raw.find((m) => m?.value === 'default');
  const resolved = pick?.resolved ?? def?.resolvedModel;
  const twin = pick ?? models.find((m) => m.resolved === resolved);
  const efforts = pick ? pick.efforts : def?.supportsEffort && levels(def.supportedEffortLevels).length ? levels(def.supportedEffortLevels) : twin?.efforts;
  return { default: { label: twin?.label ?? resolved, resolved, efforts }, models };
}
function claudeConfigured(): string | undefined {
  try {
    const m = JSON.parse(readFileSync(join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'settings.json'), 'utf8'))?.model;
    return typeof m === 'string' && m ? m : undefined;
  } catch { return undefined; }
}

export function codexModelsFrom(catalog: any, configured?: string): ModelList {
  const listed = (catalog?.models ?? []).filter((m: any) => m && m.visibility !== 'hide' && validModel(m.slug))
    .sort((a: any, b: any) => (a.priority ?? 99) - (b.priority ?? 99));
  const models: ModelOption[] = listed.map((m: any, i: number) => {
    const efforts = levels((m.supported_reasoning_levels ?? []).map((r: any) => r?.effort));
    return { value: m.slug, label: String(m.display_name || m.slug), description: m.description || undefined, main: i < 4 || m.slug === configured, efforts: efforts.length ? efforts : undefined };
  });
  const resolved = configured ?? listed[0]?.slug;
  const twin = models.find((m) => m.value === resolved);
  return { default: { resolved, label: twin?.label ?? resolved, efforts: twin?.efforts }, models };
}

const FALLBACK: Record<Agent, ModelList> = {
  claude: { default: {}, fallback: true, models: ['opus', 'sonnet', 'haiku'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1), main: true })) },
  codex: { default: {}, fallback: true, models: [] },
};

function askClaude(): Promise<ModelList> {
  return new Promise((resolve, reject) => {
    // Neutral folder, no MCP servers, no transcript, rango hooks off.
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands'];
    const run = agentCommand('claude', { ...process.env, HM_DISABLE: '1', HM_RUNNER: '1' });
    const p = spawn(run.cmd, args, { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'ignore'], env: run.env });
    const done = (fn: () => void) => { clearTimeout(timer); p.kill(); fn(); };
    const timer = setTimeout(() => done(() => reject(new Error('claude did not answer initialize'))), 15_000);
    p.on('error', (e) => done(() => reject(e)));
    createInterface({ input: p.stdout! }).on('line', (line) => {
      let m: any; try { m = JSON.parse(line); } catch { return; }
      if (m.type !== 'control_response' || m.response?.request_id !== 'hm-models') return;
      const models = m.response.response?.models;
      done(() => (Array.isArray(models) && models.length ? resolve(claudeModelsFrom(models, claudeConfigured())) : reject(new Error('no models in initialize'))));
    });
    p.stdin!.write(JSON.stringify({ type: 'control_request', request_id: 'hm-models', request: { subtype: 'initialize' } }) + '\n');
  });
}

function codexConfigured(): string | undefined {
  try {
    const toml = readFileSync(join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'config.toml'), 'utf8');
    return toml.split(/^\s*\[/m)[0].match(/^\s*model\s*=\s*["']([^"']+)["']/m)?.[1]; // top-level key only, not a profile's
  } catch { return undefined; }
}
function askCodex(): Promise<ModelList> {
  return new Promise((resolve, reject) => {
    const run = agentCommand('codex', { ...process.env, HM_DISABLE: '1' });
    execFile(run.cmd, ['debug', 'models'], { cwd: tmpdir(), timeout: 15_000, maxBuffer: 64 * 1024 * 1024, env: run.env }, (err, stdout) => {
      if (err) return reject(err);
      try {
        const list = codexModelsFrom(JSON.parse(stdout), codexConfigured());
        if (!list.models.length) throw new Error('empty catalog');
        resolve(list);
      } catch (e) { reject(e); }
    });
  });
}

// A rango on a server runs for weeks while new models come out and the CLI
// updates itself: past this age the list is asked again, in the background
// (the picker keeps the last list until the new one is there).
export const MODELS_TTL_MS = 60 * 60_000;
const cache = new Map<Agent, { list: Promise<ModelList>; at: number; asking?: boolean }>();
const ask = (agent: Agent) => (agent === 'claude' ? askClaude() : askCodex());
export function modelsFor(agent: Agent, now = Date.now(), asker: (a: Agent) => Promise<ModelList> = ask): Promise<ModelList> {
  const c = cache.get(agent);
  if (c && now - c.at < MODELS_TTL_MS) return c.list;
  if (c) {
    if (!c.asking) {
      c.asking = true;
      asker(agent).then((list) => { cache.set(agent, { list: Promise.resolve(list), at: Date.now() }); },
        (e) => { log(`models ${agent}: ${e?.message ?? e}`); c.asking = false; c.at = Date.now() - MODELS_TTL_MS + 60_000; }); // retry in a minute
    }
    return c.list;
  }
  const list = asker(agent).catch((e) => {
    log(`models ${agent}: ${e?.message ?? e}`);
    cache.delete(agent); // ask again next time
    return FALLBACK[agent];
  });
  cache.set(agent, { list, at: now });
  return list;
}
export const clearModelsCache = () => cache.clear();
// Label shown in the transcript when the model changes; the value itself otherwise.
export async function modelLabel(agent: Agent, value: string | undefined): Promise<string> {
  const list = await Promise.race([modelsFor(agent), new Promise<null>((r) => setTimeout(() => r(null), 1500))]);
  if (!value) return list?.default.label ?? '';
  return list?.models.find((m) => m.value === value)?.label ?? value;
}
