// Real terminals in the app, without native modules: a tiny Python helper
// (python3 ships with macOS and Linux) forks a pseudo-terminal, relays bytes,
// and applies window size changes sent on fd 3. The page talks to it over a
// WebSocket. Use it for a shell, or to run `claude` / `codex` in their own TUI.
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { Writable } from 'node:stream';
import { L } from './lang.ts';

const HELPER = String.raw`
import os, sys, pty, select, fcntl, termios, struct, signal
cols, rows = int(sys.argv[1]), int(sys.argv[2])
argv = sys.argv[3:]
pid, fd = pty.fork()
if pid == 0:
    os.execvp(argv[0], argv)
def setsize(c, r):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', r, c, 0, 0))
setsize(cols, rows)
def write_all(f, data):
    while data:
        n = os.write(f, data)
        data = data[n:]
fds = [fd, 0, 3]
buf = b''
while True:
    try:
        r, _, _ = select.select(fds, [], [])
    except InterruptedError:
        continue
    if fd in r:
        try:
            data = os.read(fd, 65536)
        except OSError:
            break
        if not data:
            break
        write_all(1, data)
    if 0 in r:
        data = os.read(0, 65536)
        if not data:
            os.kill(pid, signal.SIGHUP)
            break
        write_all(fd, data)
    if 3 in r:
        data = os.read(3, 4096)
        if not data:
            fds.remove(3)
        else:
            buf += data
            while b'\n' in buf:
                line, buf = buf.split(b'\n', 1)
                p = line.split()
                if len(p) == 3 and p[0] == b'R':
                    setsize(int(p[1]), int(p[2]))
                    try:
                        os.kill(pid, signal.SIGWINCH)
                    except OSError:
                        pass
try:
    os.waitpid(pid, 0)
except OSError:
    pass
`;

export type TermKind = 'shell' | 'claude' | 'codex';
export interface TermMeta { id: string; title: string; kind: TermKind; cwd: string; exited: boolean; createdAt: string }

const MAX_BUFFER = 512 * 1024;

class Term {
  meta: TermMeta;
  proc: ChildProcess;
  chunks: Buffer[] = [];
  size = 0;
  listeners = new Set<(d: Buffer | null) => void>();

  constructor(kind: TermKind, cwd: string, cols: number, rows: number) {
    const shell = process.env.SHELL || '/bin/bash';
    const argv = kind === 'shell' ? [shell, '-l'] : [shell, '-lc', `${kind}; exec ${shell} -l`];
    this.meta = { id: randomUUID(), title: kind === 'shell' ? 'Terminal' : kind === 'claude' ? 'Claude' : 'Codex', kind, cwd, exited: false, createdAt: new Date().toISOString() };
    this.proc = spawn('python3', ['-u', '-c', HELPER, String(cols), String(rows), ...argv], {
      cwd, stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
      env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', HM_DISABLE: undefined },
    });
    const onData = (d: Buffer) => {
      this.chunks.push(d); this.size += d.length;
      while (this.size > MAX_BUFFER && this.chunks.length > 1) this.size -= this.chunks.shift()!.length;
      for (const l of this.listeners) l(d);
    };
    this.proc.stdout!.on('data', onData);
    this.proc.stderr!.on('data', onData);
    this.proc.on('error', (e) => onData(Buffer.from(L(`\r\n[rango] impossible de lancer le terminal : ${e.message} (python3 est nécessaire)\r\n`, `\r\n[rango] could not start the terminal: ${e.message} (python3 is required)\r\n`))));
    this.proc.on('close', () => { this.meta.exited = true; onData(Buffer.from(L('\r\n[processus terminé]\r\n', '\r\n[process exited]\r\n'))); for (const l of this.listeners) l(null); });
  }
  write(data: string) { if (!this.meta.exited) this.proc.stdin!.write(data); }
  resize(cols: number, rows: number) {
    if (this.meta.exited || !(cols > 0 && rows > 0)) return;
    (this.proc.stdio[3] as Writable).write(`R ${Math.min(cols, 1000)} ${Math.min(rows, 500)}\n`);
  }
  kill() { try { this.proc.stdin!.end(); this.proc.kill('SIGHUP'); } catch { /* gone */ } }
  backlog() { return Buffer.concat(this.chunks); }
}

const terms = new Map<string, Term>();

export function createTerm(kind: TermKind, cwd: string, cols = 100, rows = 30): TermMeta {
  const t = new Term(kind, cwd, cols, rows);
  terms.set(t.meta.id, t);
  return t.meta;
}
export const getTerm = (id: string) => terms.get(id);
export const listTerms = () => [...terms.values()].map((t) => t.meta);
export function closeTerm(id: string) { const t = terms.get(id); if (t) { t.kill(); terms.delete(id); } }
export function closeAllTerms() { for (const id of [...terms.keys()]) closeTerm(id); }
