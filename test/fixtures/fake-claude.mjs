#!/usr/bin/env node
// Stands in for `claude -p --input-format stream-json ...`: on the first user
// message it asks the host for permission to run a Bash command, then reports
// whether it was allowed, exactly as the real CLI does over stream-json.
import { createInterface } from 'node:readline';
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
// --resume X goes on in X; with --fork-session, in a new conversation id, like the real CLI.
const resumeIdx = process.argv.indexOf('--resume');
const sid = resumeIdx > 0 ? (process.argv.includes('--fork-session') ? `fork-of-${process.argv[resumeIdx + 1]}` : process.argv[resumeIdx + 1]) : 'fake-session-1';
// Model: --model at start, set_model on the control channel; reported on each assistant message.
const argModel = process.argv.indexOf('--model');
let model = argModel > 0 ? process.argv[argModel + 1] : 'claude-x';
const ptIdx = process.argv.indexOf('--permission-prompt-tool');
const hostAnswers = ptIdx > 0 && process.argv[ptIdx + 1] === 'stdio';
// Effort: apply_flag_settings { effortLevel }, null = back to the default; "effort?" answers with it.
let effort = null;
// Permission mode: --permission-mode at start, set_permission_mode live; "mode?" answers with it.
const pmIdx = process.argv.indexOf('--permission-mode');
let mode = pmIdx > 0 ? process.argv[pmIdx + 1] : 'default';
if (mode === 'auto' && process.env.FAKE_NO_AUTO) { process.stderr.write("error: option '--permission-mode <mode>' argument 'auto' is invalid.\n"); process.exit(1); }
out({ type: 'system', subtype: 'init', session_id: sid, cwd: process.cwd(), model });
const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const m = JSON.parse(line);
  if (m.type === 'control_request' && m.request?.subtype === 'initialize') {
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { models: [
      { value: 'default', resolvedModel: 'claude-big-2', displayName: 'Default (recommended)', description: 'Big 2 · Best', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'max'] },
      { value: 'big', resolvedModel: 'claude-big-2', displayName: 'Big 2', description: 'Best', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'max'] },
      { value: 'small', resolvedModel: 'claude-small-2', displayName: 'Small 2', description: 'Fast', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] },
      { value: 'claude-big-1', resolvedModel: 'claude-big-1', displayName: 'Big 1', description: 'Older' },
      { value: '--evil', displayName: 'Flag' },
    ], commands: [
      { name: 'review', description: 'Review the diff', argumentHint: '' },
      { name: 'color', description: 'Set the prompt bar color', argumentHint: '[red|blue]' },
      { name: 'compact', description: 'Free up context', argumentHint: '<instructions>' },
    ] } } });
    return;
  }
  if (m.type === 'control_request' && m.request?.subtype === 'get_usage') {
    const at = (h) => new Date(Date.now() + h * 3600_000).toISOString();
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { subscription_type: 'max', rate_limits_available: true, rate_limits: {
      five_hour: { utilization: 24, resets_at: at(1.5) }, seven_day: { utilization: 42, resets_at: at(4) }, seven_day_opus: null, tangelo: { utilization: 99 },
    } } } });
    return;
  }
  if (m.type === 'control_request' && m.request?.subtype === 'get_context_usage') {
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { model, totalTokens: 52000, maxTokens: 200000, percentage: 26, categories: [
      { id: 'messages', name: 'Messages', tokens: 40000, kind: 'used' }, { id: 'free_space', name: 'Free space', tokens: 148000, kind: 'free' },
    ] } } });
    return;
  }
  // /btw runs with --append-system-prompt and no tools: answer with what it got.
  if (m.type === 'user' && process.argv.includes('--append-system-prompt')) {
    const toolsIdx = process.argv.indexOf('--tools');
    const how = `${resumeIdx > 0 ? 'fork' : 'new'},tools=${JSON.stringify(process.argv[toolsIdx + 1])},persist=${!process.argv.includes('--no-session-persistence')}`;
    out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: `aside(${how}): ` } } });
    out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: String(m.message.content) } } });
    out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 1, session_id: sid });
    return;
  }
  if (m.type === 'user' && String(m.message?.content) === '/compact') {
    out({ type: 'system', subtype: 'status', status: 'compacting', session_id: sid });
    out({ type: 'system', subtype: 'compact_boundary', session_id: sid, compact_metadata: { trigger: 'manual', pre_tokens: 45210 } });
    out({ type: 'user', message: { role: 'user', content: 'This session is being continued from a previous conversation that ran out of context.' } });
    out({ type: 'user', message: { role: 'user', content: '<local-command-stdout>Compacted </local-command-stdout>' } });
    out({ type: 'result', subtype: 'success', is_error: false, result: '', duration_ms: 1, session_id: sid });
    return;
  }
  if (m.type === 'user' && String(m.message?.content) === '/usage') {
    out({ type: 'user', message: { role: 'user', content: '<local-command-stdout>Total cost: $0.00</local-command-stdout>' } });
    out({ type: 'result', subtype: 'success', is_error: false, result: '', duration_ms: 1, session_id: sid });
    return;
  }
  if (m.type === 'control_request' && m.request?.subtype === 'set_model') {
    const want = m.request.model;
    if (want === 'nope') out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: "Model 'nope' not found" } });
    else { model = want === 'default' ? 'claude-x' : want; out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { model } } }); }
    return;
  }
  if (m.type === 'control_request' && m.request?.subtype === 'set_permission_mode') {
    if (m.request.mode === 'bypassPermissions') out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: 'Cannot set permission mode to bypassPermissions' } });
    else { mode = m.request.mode === 'manual' ? 'default' : m.request.mode; out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { mode } } }); }
    return;
  }
  if (m.type === 'user' && String(m.message?.content) === 'mode?') {
    out({ type: 'assistant', message: { id: 'mm', model, content: [{ type: 'text', text: `mode=${mode}` }] } });
    out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 1, session_id: sid });
    return;
  }
  // Plan mode ends with ExitPlanMode, the plan to approve.
  if (m.type === 'user' && String(m.message?.content) === 'plan please') {
    out({ type: 'control_request', request_id: 'req-plan', request: { subtype: 'can_use_tool', tool_name: 'ExitPlanMode', input: { plan: '# Plan\n- étape 1\n- étape 2' } } });
    return;
  }
  if (m.type === 'control_response' && m.response?.request_id === 'req-plan') {
    const ok = m.response?.response?.behavior === 'allow';
    out({ type: 'assistant', message: { id: 'mp', model, content: [{ type: 'text', text: ok ? 'Exécution du plan.' : `Je continue. ${m.response?.response?.message ?? ''}` }] } });
    out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 1, session_id: sid });
    return;
  }
  if (m.type === 'control_request' && m.request?.subtype === 'apply_flag_settings') {
    if ('effortLevel' in (m.request.settings ?? {})) effort = m.request.settings.effortLevel;
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id } });
    return;
  }
  if (m.type === 'user' && String(m.message?.content) === 'effort?') {
    out({ type: 'assistant', message: { id: 'me', model, content: [{ type: 'text', text: `effort=${effort ?? 'auto'}` }] } });
    out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 1, session_id: sid });
    return;
  }
  if (m.type === 'user' && String(m.message?.content).includes('expired login')) {
    // What the real CLI prints when its sign-in is invalid: the same text twice.
    const msg = 'Failed to authenticate. API Error: 401 {"type":"error","error":{"type":"authentication_error","message":"OAuth access token is invalid."}}';
    out({ type: 'assistant', message: { id: 'm9', content: [{ type: 'text', text: msg }] } });
    out({ type: 'result', subtype: 'success', is_error: true, result: msg, duration_ms: 1, session_id: sid });
    return;
  }
  if (m.type === 'user' && String(m.message?.content).includes('stream')) {
    // One message mixing a tool call and text, streamed, then one assistant event per block.
    out({ type: 'stream_event', event: { type: 'message_start', message: { id: 'm3' } } });
    out({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tu3', name: 'Read' } } });
    out({ type: 'stream_event', event: { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } } });
    out({ type: 'stream_event', event: { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Bon' } } });
    out({ type: 'stream_event', event: { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'jour' } } });
    out({ type: 'assistant', message: { id: 'm3', model, usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'tool_use', id: 'tu3', name: 'Read', input: { file_path: process.cwd() + '/a.txt' } }] } });
    out({ type: 'assistant', message: { id: 'm3', model, usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: 'Bonjour' }] } });
    out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu3', content: 'ok' }] } });
    out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 3, session_id: sid });
    return;
  }
  if (m.type === 'user' && Array.isArray(m.message?.content)) {
    // Images: answer with what arrived, as content blocks.
    const c = m.message.content;
    const imgs = c.filter((b) => b.type === 'image' && b.source?.type === 'base64' && b.source.data).map((b) => b.source.media_type);
    const text = c.filter((b) => b.type === 'text').map((b) => b.text).join('');
    out({ type: 'assistant', message: { id: 'm4', content: [{ type: 'text', text: `images:${imgs.join(',')} text:${text}` }] } });
    out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 2, session_id: sid });
    return;
  }
  if (m.type === 'user') {
    out({ type: 'assistant', message: { id: 'm1', content: [{ type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'rm -rf build', description: 'Clean build' } }] } });
    // Like the real CLI: without --permission-prompt-tool stdio nobody is asked,
    // the prompt is denied on the spot.
    if (!hostAnswers) {
      out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu1', content: "Claude requested permissions to use Bash, but you haven't granted it yet.", is_error: true }] } });
      out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 5, session_id: sid });
      return;
    }
    out({ type: 'control_request', request_id: 'req-1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'rm -rf build', description: 'Clean build' } } });
  }
  if (m.type === 'control_response') {
    const ok = m.response?.response?.behavior === 'allow';
    out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu1', content: ok ? 'removed' : 'denied by host', is_error: !ok }] } });
    out({ type: 'assistant', message: { id: 'm2', content: [{ type: 'text', text: ok ? 'Fait.' : 'Pas autorisé.' }] } });
    out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 5, session_id: sid });
  }
});
