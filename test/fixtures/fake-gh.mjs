#!/usr/bin/env node
// Stands in for GitHub CLI: `auth status`, and `repo create NAME --private|--public
// --source PATH --remote origin`: a bare repo under FAKE_GH_DIR, origin set to its
// SSH address as gh does with git_protocol=ssh.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const a = process.argv.slice(2);
if (a[0] === 'auth' && a[1] === 'status') { if (process.env.FAKE_GH_LOGGED_OUT) { console.error('You are not logged into any GitHub hosts.'); process.exit(1); } console.log('Logged in to github.com account tester'); process.exit(0); }
if (a[0] === 'repo' && a[1] === 'create') {
  const name = a[2];
  if (name === 'taken') { console.error('GraphQL: Name already exists on this account (createRepository)'); process.exit(1); }
  if (a.includes('--push')) { console.error('fake gh: the app pushes by itself now'); process.exit(2); }
  const src = a[a.indexOf('--source') + 1];
  mkdirSync(process.env.FAKE_GH_DIR, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', join(process.env.FAKE_GH_DIR, `${name}.git`)]);
  // Like gh with git_protocol=ssh: origin is the SSH address (tests map it with url.insteadOf).
  execFileSync('git', ['-C', src, 'remote', 'add', 'origin', `git@github.com:tester/${name}.git`]);
  console.log(`https://github.com/tester/${name}`);
  process.exit(0);
}
if (a[0] === 'api' && /^users\/[\w-]+$/.test(a[1] ?? '')) {
  const login = a[1].slice(6);
  if (login === 'ghost') { console.error('gh: Not Found (HTTP 404)'); process.exit(1); }
  console.log(login); process.exit(0);
}
console.error(`fake gh: unsupported ${a.join(' ')}`); process.exit(2);
