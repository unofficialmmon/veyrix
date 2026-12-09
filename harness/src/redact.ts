export const EXCERPT_BYTES = 4096;
function stripTerminal(text: string): string {
  const parts: string[] = []; let start = 0; let i = 0;
  while (i < text.length) {
    const code = text.charCodeAt(i);
    if (code === 27 && (text[i + 1] === '[' || text[i + 1] === ']')) {
      parts.push(text.slice(start, i)); const osc = text[i + 1] === ']'; i += 2;
      while (i < text.length) {
        const c = text.charCodeAt(i++);
        if (osc ? c === 7 : c >= 64 && c <= 126) break;
        if (osc && c === 27 && text[i] === '\\') { i++; break; }
      }
      start = i; // An unterminated control sequence hides its remaining payload.
    } else if ((code < 32 && code !== 9 && code !== 10) || code === 127) {
      parts.push(text.slice(start, i)); start = ++i;
    } else i++;
  }
  parts.push(text.slice(start)); return parts.join('');
}
export function byteTail(text: string, limit: number): string {
  if (Buffer.byteLength(text) <= limit) return text;
  let tail = Buffer.from(text).subarray(-limit).toString('utf8');
  while (Buffer.byteLength(tail) > limit) tail = tail.slice(tail.codePointAt(0)! > 0xffff ? 2 : 1);
  return tail;
}
function byteHead(text: string, limit: number): string {
  if (Buffer.byteLength(text) <= limit) return text;
  let head = Buffer.from(text).subarray(0, limit).toString('utf8');
  while (Buffer.byteLength(head) > limit) head = head.slice(0, -1);
  return head;
}
const FAILING_TAP = /^\s*not ok \d+\b/u;
const TAIL_MARKER = '\n[output tail]\n';
/** Like byteTail, but a truncated TAP log keeps its failing test blocks ahead of the tail. */
export function failureTail(text: string, limit: number): string {
  if (Buffer.byteLength(text) <= limit) return text;
  const lines = text.split('\n'); const blocks = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    if (!FAILING_TAP.test(lines[i])) continue;
    let end = i;
    if (lines[i + 1]?.trim() === '---') { end = i + 2; while (end < lines.length - 1 && lines[end].trim() !== '...') end++; }
    blocks.add(lines.slice(i, end + 1).join('\n')); i = end;
  }
  if (!blocks.size) return byteTail(text, limit);
  const head = byteHead('[failing tests]\n' + [...blocks].join('\n'), Math.floor(limit * 3 / 4) - Buffer.byteLength(TAIL_MARKER)) + TAIL_MARKER;
  return head + byteTail(text, limit - Buffer.byteLength(head));
}
/** Best-effort log hygiene, never a credential-isolation capability. Raw output stays in memory only. */
export function redact(text: string, knownValues: string[] = []): string {
  let safe = stripTerminal(text);
  safe = safe
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/gu, '\0')
    .replace(/\b(authorization\s*[:=]\s*)(?:bearer|basic)\s+[^\s"']+/giu, '$1\0')
    .replace(/((?:^|[\s"'?&;,({])[\w-]{0,64}(?:token|password|passwd|secret|api[_-]?key|credential)[\w-]{0,64}["']?\s*[:=]\s*)[^\r\n]*/giu, '$1\0')
    .replace(/(https?:\/\/)[^\s/@:]+:[^\s/@]+@/giu, '$1\0@')
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]{16,}|sk-[A-Za-z0-9_-]{16,}|AKIA[A-Z0-9]{16})\b/gu, '\0');
  // NUL was removed above: a sentinel avoids recursively replacing the replacement label.
  for (const value of [...new Set(knownValues)].filter(Boolean).sort((a, b) => b.length - a.length)) safe = safe.split(value).join('\0');
  return safe.replaceAll('\0', '[REDACTED]');
}
