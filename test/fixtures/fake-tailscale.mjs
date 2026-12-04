#!/usr/bin/env node
// Stands in for the tailscale CLI in tests. Behaviour from FAKE_TS (JSON), each
// call's arguments appended to FAKE_TS_LOG.
import { appendFileSync } from 'node:fs';

const cfg = JSON.parse(process.env.FAKE_TS ?? '{}');
const args = process.argv.slice(2);
if (process.env.FAKE_TS_LOG) appendFileSync(process.env.FAKE_TS_LOG, JSON.stringify(args) + '\n');
const [cmd, sub] = args;

if (cmd === 'version') { console.log('1.90.0'); process.exit(0); }
if (cmd === 'status') { console.log(JSON.stringify(cfg.status ?? { BackendState: 'Running', Self: { DNSName: 'laptop.tail1234.ts.net.' } })); process.exit(0); }
if (cmd === 'serve' && sub === 'status') { console.log(cfg.serve === undefined ? 'No serve config' : JSON.stringify(cfg.serve)); process.exit(0); }
if (cmd === 'funnel') {
  if (cfg.funnel === 'enable') {
    // Like the real CLI the first time: print the approval link, then wait for it.
    console.log('Funnel is not enabled on your tailnet.\nTo enable, visit:\n\n         https://login.tailscale.com/f/funnel?node=nTEST\n');
    setInterval(() => {}, 1000);
  } else if (cfg.funnel === 'denied') {
    console.error('Access denied: serve config denied');
    process.exit(1);
  } else {
    console.log('Available on the internet:\n\nhttps://laptop.tail1234.ts.net/\n|-- tcp://127.0.0.1\n\nFunnel started and running in the background.');
    process.exit(0);
  }
} else {
  console.error(`fake tailscale: unexpected ${args.join(' ')}`);
  process.exit(2);
}
