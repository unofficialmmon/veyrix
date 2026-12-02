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
