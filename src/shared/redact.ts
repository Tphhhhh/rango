// Secret masking applied on the laptop before anything leaves it.
// Rules follow the spirit of gitleaks: known key formats, PEM blocks, and
// high-entropy values only in assignment contexts (to spare schema ids and hashes).

export interface RedactionResult {
  text: string;
  hits: { rule: string; count: number }[];
}

const MASK = '[masqué]';

const RULES: { id: string; re: RegExp; group?: number }[] = [
  { id: 'pem-private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { id: 'aws-access-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { id: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{36,255}\b/g },
  { id: 'github-pat', re: /\bgithub_pat_[A-Za-z0-9_]{60,255}\b/g },
  { id: 'anthropic-key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { id: 'openai-key', re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}\b/g },
  { id: 'slack-token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
  { id: 'stripe-key', re: /\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,}\b/g },
  { id: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { id: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { id: 'url-credentials', re: /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi },
];

// key = value / "key": "value" where key looks secret-bearing.
const ASSIGNMENT = /((?:api[_-]?key|secret|token|passw(?:or)?d|pwd|private[_-]?key|access[_-]?key|client[_-]?secret|auth)[\w-]*["']?\s*[:=]\s*["']?)([^\s"',;}]{6,})/gi;
// Generic assignment of a long high-entropy value, whatever the key.
const GENERIC_ASSIGNMENT = /((?:^|[\s{,])["']?[A-Za-z_][\w.-]*["']?\s*[:=]\s*["']?)([A-Za-z0-9+/=_-]{24,})/g;

function entropy(s: string): number {
  const freq = new Map<string, number>();
  for (const ch of s) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

export interface RedactOptions {
  allow?: RegExp[]; // values matching any allow pattern are kept
}

export function redact(input: string, opts: RedactOptions = {}): RedactionResult {
  const hits = new Map<string, number>();
  const bump = (id: string) => hits.set(id, (hits.get(id) ?? 0) + 1);
  const allowed = (v: string) => (opts.allow ?? []).some((re) => re.test(v));
  let text = input;
  for (const rule of RULES) {
    text = text.replace(rule.re, (m: string, p1?: string) => {
      if (allowed(m)) return m;
      bump(rule.id);
      return rule.id === 'url-credentials' && p1 ? `${p1}${MASK}@` : MASK;
    });
  }
  text = text.replace(ASSIGNMENT, (m: string, key: string, value: string) => {
    if (value === MASK || allowed(value) || /^\$\{?[A-Z_]+\}?$/.test(value)) return m;
    bump('secret-assignment');
    return key + MASK;
  });
  text = text.replace(GENERIC_ASSIGNMENT, (m: string, key: string, value: string) => {
    if (allowed(value) || entropy(value) < 4.2 || /^[a-f0-9]{40}$|^[a-f0-9]{64}$/i.test(value)) return m;
    bump('high-entropy-assignment');
    return key + MASK;
  });
  return { text, hits: [...hits].map(([rule, count]) => ({ rule, count })) };
}

export function isEnvFile(path: string): boolean {
  const base = path.split('/').pop() ?? path;
  return /^\.env(\..*)?$/i.test(base) || /\.(pem|key|p12|pfx)$/i.test(base);
}
