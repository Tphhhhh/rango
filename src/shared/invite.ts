// Invitation string: hm1.<base64url(JSON)>. u = hub URL, f = certificate
// fingerprint (empty in dev mode), t = single-use token, n = invited name,
// r = normalised team remote (optional).
export interface InviteData { u: string; f: string; t: string; n: string; r?: string }

export function encodeInvite(d: InviteData): string {
  return 'hm1.' + Buffer.from(JSON.stringify(d)).toString('base64url');
}

export function decodeInvite(s: string): InviteData {
  // The whole pasted line works too ("npx rango-app@latest join hm1.…").
  const raw = s.match(/hm1\.[A-Za-z0-9_-]+/)?.[0] ?? s.trim();
  if (!raw.startsWith('hm1.')) throw new Error('HM_INVITE_INVALID: not a rango invitation');
  try {
    const d = JSON.parse(Buffer.from(raw.slice(4), 'base64url').toString('utf8'));
    if (!d.u || !d.t) throw new Error('missing fields');
    return d;
  } catch {
    throw new Error('HM_INVITE_INVALID: invitation is corrupted (copy the whole line)');
  }
}
