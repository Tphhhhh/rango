#!/usr/bin/env node
// Stands in for tmux in the Remote Control tests: sessions are kept in a JSON file
// (FAKE_TMUX_STATE); capture-pane prints FAKE_TMUX_SCREEN (default: Remote Control on).
import { readFileSync, writeFileSync } from 'node:fs';
const file = process.env.FAKE_TMUX_STATE;
const load = () => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return { sessions: {}, keys: [] }; } };
const save = (s) => writeFileSync(file, JSON.stringify(s));
let args = process.argv.slice(2);
if (args[0] === '-L') args = args.slice(2);
const [cmd, ...rest] = args;
const opt = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
const st = load();
if (cmd === '-V') { process.stdout.write('tmux 3.6\n'); process.exit(0); }
if (cmd === 'new-session') {
  const name = opt('-s');
  if (st.sessions[name]) { process.stderr.write(`duplicate session: ${name}\n`); process.exit(1); }
  st.sessions[name] = { cwd: opt('-c'), command: rest[rest.length - 1] };
  save(st); process.exit(0);
}
const name = opt('-t');
if (!st.sessions[name]) { process.stderr.write(`can't find session: ${name}\n`); process.exit(1); }
if (cmd === 'has-session') process.exit(0);
if (cmd === 'capture-pane') { process.stdout.write(process.env.FAKE_TMUX_SCREEN ?? '❯ \n  /remote-control is active · Continue here, on your phone, or at https://claude.ai/code/session_test\n'); process.exit(0); }
if (cmd === 'send-keys') { st.keys.push(...rest.filter((x, i) => rest[i - 1] !== '-t' && x !== '-t')); save(st); process.exit(0); }
if (cmd === 'kill-session') { delete st.sessions[name]; save(st); process.exit(0); }
process.exit(1);
