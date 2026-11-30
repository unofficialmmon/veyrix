export const BEGIN = "# >>> veyrix (managed block; changed by veyrix)";
export const END = "# <<< veyrix";

/**
 * Returns `existing` with the Veyrix block replaced by `lines`, appended when absent and removed when
 * `lines` is empty. Lines outside the block are kept unchanged.
 */
export function withBlock(existing: string, lines: string[]): string {
  let before = existing;
  let after = "";
  const start = existing.indexOf(BEGIN);
  if (start >= 0) {
    const end = existing.indexOf(END, start);
    if (end >= 0) {
      before = existing.slice(0, start);
      after = existing.slice(end + END.length).replace(/^\r?\n/, "");
    }
  }
  if (!lines.length) return before + after;
  const block = [BEGIN, ...lines, END].join("\n") + "\n";
  const glue = before && !before.endsWith("\n") ? "\n" : "";
  return before + glue + block + after;
}
