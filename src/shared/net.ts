// This computer's addresses on the local network, and the one teammates on the
// same Wi-Fi reach the hub at. It changes with the network, so it is read when
// needed (hub start, each invitation), never kept from the day a team was made.
import { networkInterfaces } from 'node:os';

export interface LanAddress { iface: string; address: string; prefix: number }

export function lanAddresses(): LanAddress[] {
  const out: LanAddress[] = [];
  for (const [iface, addrs] of Object.entries(networkInterfaces())) {
    if (/^(docker|br-|veth|virbr|vmnet|lo)/.test(iface)) continue;
    for (const a of addrs ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      out.push({ iface, address: a.address, prefix: Number(a.cidr?.split('/')[1] ?? 32) });
    }
  }
  return out;
}

const octets = (ip: string) => ip.split('.').map(Number);
const isPrivate = (ip: string) => { const [a, b] = octets(ip); return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168); };
const isTailscale = (ip: string) => { const [a, b] = octets(ip); return a === 100 && b >= 64 && b <= 127; }; // 100.64.0.0/10
const isLinkLocal = (ip: string) => ip.startsWith('169.254.');

// A real local network first: a private address on a subnet (not a /32 tunnel or
// VPN), never Tailscale's (teammates reach that one through Funnel) nor link-local.
export function bestLanAddress(addrs: LanAddress[] = lanAddresses()): string | undefined {
  const usable = addrs.filter((a) => !isTailscale(a.address) && !isLinkLocal(a.address));
  const rank = (a: LanAddress) => (isPrivate(a.address) ? 0 : 2) + (a.prefix >= 32 ? 1 : 0);
  return usable.sort((x, y) => rank(x) - rank(y))[0]?.address;
}
