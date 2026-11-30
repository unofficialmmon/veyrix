import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { userHome } from "./platform.js";

export interface Usage {
  /** Only Claude Code records which Skill a session invoked; other agents are not counted. */
  source: "claude-code";
  since: string;
  sessions: number;
  /** Skill name as invoked (plugin Skills keep their "plugin:" prefix) → number of calls. */
  calls: Record<string, number>;
}

/** Claude Code stores transcripts per launch folder, with every non-alphanumeric character turned into "-". */
export const encodeProjectDir = (path: string): string => resolve(path).replace(/[^a-zA-Z0-9]/g, "-");

function claudeHome(): string {
  return process.env.CLAUDE_CONFIG_DIR ?? join(userHome(), ".claude");
}

/**
 * Counts Skill tool calls in this PC's Claude Code transcripts for one project (sessions started in the
 * project or a subfolder). Reads local files only and sends nothing anywhere.
 */
export function skillUsage(projectRoot: string, days = 30, now = Date.now()): Usage {
  const sinceMs = now - days * 86_400_000;
  const root = resolve(projectRoot);
  const prefix = encodeProjectDir(root);
  const base = join(claudeHome(), "projects");
  const usage: Usage = { source: "claude-code", since: new Date(sinceMs).toISOString(), sessions: 0, calls: {} };
  if (!existsSync(base)) return usage;
  const inside = (cwd: unknown) => typeof cwd === "string" && (resolve(cwd) === root || resolve(cwd).startsWith(root + sep));
  for (const dir of readdirSync(base)) {
    if (dir !== prefix && !dir.startsWith(prefix + "-")) continue;
    for (const name of readdirSync(join(base, dir))) {
      if (!name.endsWith(".jsonl")) continue;
      const file = join(base, dir, name);
      if (statSync(file).mtimeMs < sinceMs) continue;
      let counted = false;
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (!line.includes('"Skill"') && counted) continue;
        let o: { type?: string; timestamp?: string; cwd?: string; message?: { content?: unknown } };
        try { o = JSON.parse(line); } catch { continue; }
        if (!inside(o.cwd) || !o.timestamp || Date.parse(o.timestamp) < sinceMs) continue;
        if (!counted) { usage.sessions++; counted = true; }
        const content = Array.isArray(o.message?.content) ? o.message!.content as { type?: string; name?: string; input?: { skill?: string } }[] : [];
        for (const part of content) {
          if (part?.type === "tool_use" && part.name === "Skill" && typeof part.input?.skill === "string") {
            usage.calls[part.input.skill] = (usage.calls[part.input.skill] ?? 0) + 1;
          }
        }
      }
    }
  }
  return usage;
}

/** Calls for a Veyrix Skill ID: the plain name plus any "plugin:id" form. */
export function callsFor(u: Usage, id: string): number {
  return Object.entries(u.calls).reduce((n, [k, v]) => n + (k === id || k.endsWith(`:${id}`) ? v : 0), 0);
}
