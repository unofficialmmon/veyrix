import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { userHome } from "./platform.js";
import { gitWorktrees } from "./project.js";

export interface Usage {
  /** Only Claude Code records which Skill a session invoked; other agents are not counted. */
  source: "claude-code";
  since: string;
  sessions: number;
  /**
   * Folders whose sessions were counted: the project and every worktree of its repository that Git lists now.
   * A worktree already removed is not listed, so sessions started there are not counted.
   */
  worktrees: string[];
  /** Skill name as invoked (plugin Skills keep their "plugin:" prefix) → number of calls. */
  calls: Record<string, number>;
}

/** Claude Code stores transcripts per launch folder, with every non-alphanumeric character turned into "-". */
export const encodeProjectDir = (path: string): string => resolve(path).replace(/[^a-zA-Z0-9]/g, "-");

/** Both spellings of a path: as given and with links/short names resolved (macOS /private/var, Windows 8.3 names). */
function spellings(path: string): string[] {
  const out = [resolve(path)];
  // Resolve the nearest existing ancestor, so a deleted subfolder still maps to its real parent.
  let head = resolve(path);
  const tail: string[] = [];
  for (;;) {
    try { out.push(join(realpathSync.native(head), ...tail)); break; } catch { /* keep walking up */ }
    const parent = dirname(head);
    if (parent === head) break;
    tail.unshift(basename(head));
    head = parent;
  }
  const norm = (p: string) => (process.platform === "win32" ? p.toLowerCase() : p);
  return [...new Set(out.map(norm))];
}

/** The first `cwd` recorded in a transcript, from its first 64 KB. */
function firstCwd(file: string): string | null {
  const buf = Buffer.alloc(65536);
  const fd = openSync(file, "r");
  try {
    const n = readSync(fd, buf, 0, buf.length, 0);
    const m = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(buf.subarray(0, n).toString("utf8"));
    return m ? JSON.parse(`"${m[1]}"`) as string : null;
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

function claudeHome(): string {
  return process.env.CLAUDE_CONFIG_DIR ?? join(userHome(), ".claude");
}

/**
 * Counts Skill tool calls in this PC's Claude Code transcripts for one project (sessions started in the
 * project, in another worktree of the same repository, or in a subfolder of either). Worktrees come from
 * `git worktree list`; one that was already removed is unknown, and its sessions are not counted.
 * Reads local files only and sends nothing anywhere.
 */
export function skillUsage(projectRoot: string, days = 30, now = Date.now()): Usage {
  const sinceMs = now - days * 86_400_000;
  const listed = gitWorktrees(projectRoot);
  const worktrees = listed.length ? listed : [resolve(projectRoot)];
  const roots = [...new Set([projectRoot, ...worktrees].flatMap(spellings))];
  const prefixes = [...new Set([resolve(projectRoot), ...worktrees, ...roots].map(encodeProjectDir))];
  const base = join(claudeHome(), "projects");
  const usage: Usage = { source: "claude-code", since: new Date(sinceMs).toISOString(), sessions: 0, worktrees, calls: {} };
  if (!existsSync(base)) return usage;
  const inside = (cwd: unknown) => typeof cwd === "string"
    && spellings(cwd).some((c) => roots.some((r) => c === r || c.startsWith(r + sep)));
  for (const dir of readdirSync(base)) {
    // Fast path: folder named after the project. Otherwise (symlinks, short names, case) check each file's cwd.
    const named = prefixes.some((p) => dir.toLowerCase() === p.toLowerCase() || dir.toLowerCase().startsWith(p.toLowerCase() + "-"));
    let names: string[];
    try { names = readdirSync(join(base, dir)); } catch { continue; }
    for (const name of names) {
      if (!name.endsWith(".jsonl")) continue;
      const file = join(base, dir, name);
      if (statSync(file).mtimeMs < sinceMs) continue;
      if (!named && !inside(firstCwd(file))) continue;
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
