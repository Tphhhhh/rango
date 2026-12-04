import ignore from 'ignore';
import { createHash } from 'node:crypto';

// .harness/contracts uses .gitignore syntax. A path is a contract when either
// list (working tree, origin/<default>) matches it: union of match results,
// never a concatenation of patterns (a `!` in one list cannot cancel the other).

export interface ContractMatcher {
  matches(path: string): boolean;
  declared: boolean;
  listHash: string;
}

function compile(text: string | null): ((p: string) => boolean) | null {
  if (text == null) return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (lines.length === 0) return null;
  const ig = ignore().add(lines);
  return (p: string) => ig.ignores(p);
}

export function contractMatcher(worktreeList: string | null, defaultBranchList: string | null): ContractMatcher {
  const a = compile(worktreeList);
  const b = compile(defaultBranchList);
  const listHash = createHash('sha256')
    .update(worktreeList ?? '')
    .update('\0')
    .update(defaultBranchList ?? '')
    .digest('hex')
    .slice(0, 12);
  return {
    declared: Boolean(a || b),
    listHash,
    matches(path: string) {
      const p = path.replace(/^\.\//, '');
      return Boolean((a && a(p)) || (b && b(p)));
    },
  };
}

export const CANDIDATE_PATTERNS = [
  '**/*.schema.json',
  '**/openapi.{yaml,yml,json}',
  '**/*.proto',
  '**/types/**/*.ts',
  '**/schema.{json,ts,py}',
  '**/schemas/**',
];

export function looksLikeContract(path: string): boolean {
  return (
    /\.schema\.json$/.test(path) ||
    /(^|\/)openapi\.(ya?ml|json)$/.test(path) ||
    /\.proto$/.test(path) ||
    /(^|\/)schema\.(json|ts|py)$/.test(path) ||
    /(^|\/)schemas\//.test(path) ||
    /(^|\/)types\/.+\.ts$/.test(path)
  );
}
