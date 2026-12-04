// Teammate-controlled text (branch names, paths, commit subjects, notes, brief)
// is cleaned before it reaches an agent context or a terminal.

// C0/C1 controls, Unicode format characters (Cf: zero-width, bidi overrides),
// the tag block U+E0000–U+E007F and noncharacters.
const STRIP = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\p{Cf}\u{e0000}-\u{e007f}﷐-﷯￾￿]/gu;

export function sanitize(input: unknown, maxLen = 200): string {
  if (typeof input !== 'string') return '';
  let s = input.normalize('NFC');
  s = s.replace(/[\r\n\t]+/g, ' ');
  s = s.replace(STRIP, '');
  s = s.replace(/ {2,}/g, ' ').trim();
  return truncate(s, maxLen);
}

// Keeps newlines (for multi-line text such as the brief), strips everything else.
export function sanitizeMultiline(input: unknown, maxLen = 4000): string {
  if (typeof input !== 'string') return '';
  let s = input.normalize('NFC').replace(/\r\n?/g, '\n');
  s = s.replace(/\t/g, ' ');
  s = s.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\p{Cf}\u{e0000}-\u{e007f}﷐-﷯￾￿]/gu, '');
  return truncate(s, maxLen);
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function graphemes(s: string): string[] {
  return Array.from(segmenter.segment(s), (x) => x.segment);
}

export function truncate(s: string, maxLen: number): string {
  const g = graphemes(s);
  if (g.length <= maxLen) return s;
  return g.slice(0, Math.max(0, maxLen - 1)).join('') + '…';
}

// Shortens the middle of a path: "model/very/long/dir/schema.json" -> "model/…/schema.json".
export function middleEllipsis(s: string, maxLen: number): string {
  const g = graphemes(s);
  if (g.length <= maxLen) return s;
  const keep = Math.max(2, maxLen - 1);
  const head = Math.ceil(keep / 2);
  const tail = keep - head;
  return g.slice(0, head).join('') + '…' + g.slice(g.length - tail).join('');
}

export function codePoints(s: string): number {
  return Array.from(s).length;
}
