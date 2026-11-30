import { readlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { agentById, type AgentId } from "./agents.js";
import { withCompanions } from "./catalog.js";
import { entryAt, listFiles, sha256 } from "./fsutil.js";
import { INSTRUCTION_PATHS } from "./instructions.js";
import { readSkill, VeyrixError } from "./library.js";
import { userHome, type LinkMode, type Mode } from "./platform.js";
import { excludeFile, trackedPaths } from "./project.js";
import { readState, type State } from "./state.js";

export interface PlanInput {
  root: string;
  library: string;
  skills: string[];
  agents: AgentId[];
  mode: Mode;
  linkMode: LinkMode;
  /**
   * Share mode: Skill copies are committed with the project. Their exclude lines are dropped, and a
   * Skill folder that already matches the library byte for byte (for example from a teammate's
   * commit) is taken as Veyrix's own instead of a conflict.
   */
  shared?: boolean;
  /**
   * "global": the root is the user's home and the Skills are for every project. There is no Git exclude,
   * conflicts always stop (other tools install Skills in the same folders), and `extraFiles` may write
   * the rendered instruction copies. Default "project"; the home folder is never a project.
   */
  scope?: "project" | "global";
  /** Global scope only: rendered files outside Skill folders, home-relative path → content. */
  extraFiles?: Record<string, string>;
}

export type Op =
  | { kind: "write"; path: string; source: string; sha: string; change: "create" | "update" | "replace"; data?: string }
  | { kind: "delete"; path: string }
  | { kind: "deleteTree"; path: string }
  | { kind: "link"; path: string; target: string; junction: boolean }
  | { kind: "unlink"; path: string };

export interface Conflict {
  path: string;
  reason: "unowned" | "modified";
  resolution: "overwrite" | "blocked";
}

export interface Plan {
  root: string;
  input: PlanInput;
  prev: State | null;
  next: State | null;
  ops: Op[];
  conflicts: Conflict[];
  blocked: boolean;
  noop: boolean;
  excludePath: string | null;
  notes: string[];
}

/** The only places Veyrix writes inside a project, besides `.veyrix/`. */
export const MANAGED_PREFIXES = [".agents/skills/", ".claude/skills/", ".zcode/skills/"] as const;

const rootOf = (p: string): string => p.split("/").slice(0, 3).join("/");
const under = (p: string, dir: string): boolean => p === dir || p.startsWith(dir + "/");

/** Computes every change needed to make the project match the input. Writes nothing. */
export function plan(input: PlanInput): Plan {
  const root = resolve(input.root);
  const global = input.scope === "global";
  if (!global && root === resolve(userHome())) {
    throw new VeyrixError("HOME_NOT_PROJECT", "Your home folder is not a project", "Run veyrix2 inside a project folder. For Skills in every project, use veyrix2 global.");
  }
  if (!global && input.extraFiles) throw new VeyrixError("USAGE", "extraFiles is for the global scope only", "This is a Veyrix bug; nothing was written.");
  const abs = (p: string) => join(root, ...p.split("/"));
  const prev = readState(root);
  const prevFiles = prev?.files ?? {};
  const prevLinks = prev?.links ?? {};
  const { skills, added: companions } = withCompanions(input.library, input.skills);
  const agents = [...new Set(input.agents)].sort() as AgentId[];

  // Desired files and links.
  const wantFiles = new Map<string, { source: string; sha: string; data?: string }>();
  const wantLinks = new Map<string, string>();
  const roots = new Set<string>();
  for (const id of skills) {
    const skill = readSkill(input.library, id);
    const base = `.agents/skills/${id}`;
    roots.add(base);
    for (const f of skill.files) wantFiles.set(`${base}/${f.rel}`, { source: f.source, sha: f.sha });
    for (const agentId of agents) {
      const linkRoot = agentById(agentId).projectLink;
      if (!linkRoot) continue;
      const lp = `${linkRoot}/${id}`;
      if (input.linkMode === "copy") {
        roots.add(lp);
        for (const f of skill.files) wantFiles.set(`${lp}/${f.rel}`, { source: f.source, sha: f.sha });
      } else {
        wantLinks.set(lp, input.linkMode === "junction" ? abs(base) : `../../${base}`);
      }
    }
  }

  for (const [p, data] of Object.entries(input.extraFiles ?? {})) wantFiles.set(p, { source: "", sha: sha256(data), data });

  const ops: Op[] = [];
  const conflicts: Conflict[] = [];
  const conflict = (path: string, reason: Conflict["reason"]) =>
    conflicts.push({ path, reason, resolution: input.mode === "personal" && !global ? "overwrite" : "blocked" });
  const ownsUnder = (dir: string) => Object.keys(prevFiles).some((p) => under(p, dir));

  // Folders we are about to fill that someone else already created are replaced as a whole.
  const replacedTrees = new Set<string>();
  const adopted = new Set<string>();
  const sameAsLibrary = (r: string): boolean => {
    const onDisk = listFiles(abs(r));
    const wanted = [...wantFiles.keys()].filter((p) => under(p, r)).map((p) => p.slice(r.length + 1)).sort();
    if (onDisk.join("\n") !== wanted.join("\n")) return false;
    return onDisk.every((rel) => { const e = entryAt(abs(`${r}/${rel}`)); return e.type === "file" && e.sha === wantFiles.get(`${r}/${rel}`)!.sha; });
  };
  for (const r of roots) {
    const e = entryAt(abs(r));
    if (e.type === "missing") continue;
    if (e.type === "dir" && ownsUnder(r)) continue;
    if (input.shared && e.type === "dir" && r.startsWith(".agents/skills/") && sameAsLibrary(r)) { adopted.add(r); continue; }
    if (e.type === "link" && prevLinks[r] !== undefined) { // owned link from an earlier link mode → copies
      ops.push({ kind: "unlink", path: r });
      replacedTrees.add(r);
      continue;
    }
    conflict(r, "unowned");
    ops.push({ kind: "deleteTree", path: r });
    replacedTrees.add(r);
  }
  const inReplaced = (p: string) => [...replacedTrees].some((t) => under(p, t));

  // Owned files no longer wanted, and unknown files inside folders we own.
  // Only Skill folders are owned as a whole; instruction copies are single files.
  const ownedRoots = new Set(Object.keys(prevFiles).filter((p) => MANAGED_PREFIXES.some((m) => p.startsWith(m))).map(rootOf));
  for (const r of ownedRoots) {
    if (inReplaced(r) || entryAt(abs(r)).type !== "dir") continue;
    for (const rel of listFiles(abs(r))) {
      const p = `${r}/${rel}`;
      if (!(p in prevFiles) && !wantFiles.has(p)) {
        conflict(p, "unowned");
        ops.push({ kind: "delete", path: p });
      }
    }
  }
  for (const [p, sha] of Object.entries(prevFiles)) {
    if (wantFiles.has(p) || inReplaced(p)) continue;
    const e = entryAt(abs(p));
    if (e.type === "missing") continue;
    if (!(e.type === "file" && e.sha === sha)) conflict(p, "modified");
    ops.push(e.type === "dir" ? { kind: "deleteTree", path: p } : { kind: "delete", path: p });
  }

  // Wanted files.
  for (const [p, w] of wantFiles) {
    if ([...adopted].some((t) => under(p, t))) continue; // identical to the library; nothing to write
    if (inReplaced(p)) {
      ops.push({ kind: "write", path: p, ...w, change: "create" });
      continue;
    }
    const e = entryAt(abs(p));
    const owned = prevFiles[p];
    if (e.type === "missing") ops.push({ kind: "write", path: p, ...w, change: "create" });
    else if (e.type === "file") {
      if (owned === undefined) { conflict(p, "unowned"); ops.push({ kind: "write", path: p, ...w, change: "replace" }); }
      else if (e.sha !== owned) { conflict(p, "modified"); ops.push({ kind: "write", path: p, ...w, change: "replace" }); }
      else if (e.sha !== w.sha) ops.push({ kind: "write", path: p, ...w, change: "update" });
    } else {
      conflict(p, "unowned");
      ops.push({ kind: e.type === "dir" ? "deleteTree" : "unlink", path: p }, { kind: "write", path: p, ...w, change: "create" });
    }
  }

  // Links.
  const junction = input.linkMode === "junction";
  // Compare where targets point, not their spelling: Windows rewrites "../x" as "..\\x" and junctions store absolute paths.
  const sameTarget = (lp: string, a: string, b: string) => resolve(dirname(abs(lp)), a) === resolve(dirname(abs(lp)), b);
  for (const [lp, target] of wantLinks) {
    const e = entryAt(abs(lp));
    const owned = prevLinks[lp];
    if (e.type === "missing") { ops.push({ kind: "link", path: lp, target, junction }); continue; }
    if (e.type === "link") {
      const current = readlinkSync(abs(lp));
      if (owned === undefined) conflict(lp, "unowned");
      else if (!sameTarget(lp, current, owned)) conflict(lp, "modified");
      else if (sameTarget(lp, current, target)) continue;
      ops.push({ kind: "unlink", path: lp }, { kind: "link", path: lp, target, junction });
      continue;
    }
    if (e.type === "dir" && ownsUnder(lp)) { ops.push({ kind: "link", path: lp, target, junction }); continue; } // copy → link
    conflict(lp, "unowned");
    ops.push({ kind: e.type === "dir" ? "deleteTree" : "delete", path: lp }, { kind: "link", path: lp, target, junction });
  }
  for (const [lp, target] of Object.entries(prevLinks)) {
    if (wantLinks.has(lp) || roots.has(lp)) continue;
    const e = entryAt(abs(lp));
    if (e.type === "missing") continue;
    if (e.type === "link" && sameTarget(lp, readlinkSync(abs(lp)), target)) ops.push({ kind: "unlink", path: lp });
    else { conflict(lp, "modified"); ops.push({ kind: e.type === "dir" ? "deleteTree" : e.type === "link" ? "unlink" : "delete", path: lp }); }
  }

  const allowed = (p: string) => MANAGED_PREFIXES.some((m) => p.startsWith(m)) || (global && INSTRUCTION_PATHS.includes(p));
  for (const op of ops) {
    if (!allowed(op.path) || op.path.split("/").includes("..")) {
      throw new VeyrixError("PATH_OUTSIDE", `Refusing to change ${op.path}`, "This is a Veyrix bug; nothing was written.");
    }
  }

  const linkPaths = [...wantLinks.keys(), ...[...roots].filter((r) => !r.startsWith(".agents/"))];
  const exclude = skills.length && !global
    ? [...new Set([...(input.shared ? [] : skills.map((id) => `/.agents/skills/${id}/`)), ...linkPaths.map((p) => `/${p}`), "/.veyrix/"])].sort()
    : [];
  const next: State | null = skills.length || (global && wantFiles.size)
    ? {
        schema: 1, tool: "veyrix2", mode: input.mode, linkMode: input.linkMode, agents, skills,
        files: Object.fromEntries([...wantFiles].map(([p, w]) => [p, w.sha])),
        links: Object.fromEntries(wantLinks), exclude, ...(input.shared ? { shared: true as const } : {}),
      }
    : null;

  const excludePath = global ? null : excludeFile(root);
  const notes: string[] = [];
  if (companions.length) notes.push(`Added required companion Skill(s): ${companions.join(", ")}.`);
  if (global) { /* the home folder is not managed with Git exclude */ }
  else if (!excludePath) notes.push("Not a Git repository: nothing to exclude from Git.");
  else {
    const tracked = trackedPaths(root, [...roots, ...wantLinks.keys()]);
    if (tracked.length && !input.shared) notes.push(`Git already tracks ${tracked.length} file(s) here; exclude rules do not untrack them. Use share mode or untrack them yourself.`);
  }

  const blocked = conflicts.some((c) => c.resolution === "blocked");
  const noop = ops.length === 0 && JSON.stringify(next) === JSON.stringify(prev);
  return { root, input, prev, next, ops, conflicts, blocked, noop, excludePath, notes };
}
