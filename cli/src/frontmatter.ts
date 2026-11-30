/**
 * Minimal reader for the two frontmatter fields Veyrix shows (`name`, `description`). Supports plain,
 * quoted and block scalars (`|`, `>`), which Skill authors use for long descriptions.
 */
export function frontmatterField(head: string, field: string): string | null {
  const lines = head.split(/\r?\n/);
  const i = lines.findIndex((l) => l.startsWith(`${field}:`));
  if (i < 0) return null;
  const rest = lines[i]!.slice(field.length + 1).trim();
  if (/^[|>][+-]?$/.test(rest)) {
    const body: string[] = [];
    for (const l of lines.slice(i + 1)) {
      if (l.trim() === "") { body.push(""); continue; }
      if (!/^\s/.test(l)) break;
      body.push(l.trim());
    }
    const text = rest.startsWith(">") ? body.join(" ").replace(/\s+/g, " ") : body.join("\n");
    return text.trim();
  }
  return rest.replace(/^["']|["']$/g, "");
}

/** Splits a SKILL.md into its frontmatter block and body, or null without frontmatter. */
export function splitFrontmatter(text: string): { head: string; body: string } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  return m ? { head: m[1]!, body: m[2]! } : null;
}
