import { cpSync, existsSync, mkdirSync, readFileSync, readlinkSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { agentById, isAgentId, type AgentId } from "./agents.js";
import { entryAt, pruneEmptyDirs, readJson, sha256, writeJson } from "./fsutil.js";
import { INSTRUCTION_TARGETS, relocated, renderInstructions } from "./instructions.js";
import { VeyrixError } from "./library.js";
import { commitLibraryFiles } from "./libsync.js";
import { isManaged, type Machine } from "./machine.js";
import { plan, type Plan } from "./plan.js";
import { userHome, veyrixHome } from "./platform.js";
import { STATE_DIR, readState, type State } from "./state.js";

/**
 * The global scope: Skills and instructions for every project, deployed under the user's home.
 * The selection lives in the library (`global.json`) so it follows the user to every PC; the ownership
 * record is `~/.veyrix/state.json` (the home folder's `.veyrix/state.json`; the home folder is never a project).
 */
export const GLOBAL_FILE = "global.json";

export interface GlobalSelection {
  schema: 1;
  /** Skills deployed to ~/.agents/skills (Codex, Pi, OpenCode read it) and linked for Claude Code and ZCode. */
  skills: string[];
  /** Agents that get a rendered copy of the global instructions. */
  instructions: AgentId[];
}

export const globalPath = (library: string): string => join(library, GLOBAL_FILE);

export function readGlobal(library: string): GlobalSelection | null {
  const g = readJson<GlobalSelection>(globalPath(library));
  if (g === null) return null;
  if (g.schema !== 1 || !Array.isArray(g.skills) || !Array.isArray(g.instructions) || !g.instructions.every((a) => isAgentId(a))) {
    throw new VeyrixError("GLOBAL_INVALID", `Unreadable ${GLOBAL_FILE} in the library`, "Fix or remove the file, then try again.");
  }
  return g;
}

export function writeGlobal(library: string, sel: Omit<GlobalSelection, "schema">): GlobalSelection {
  const g: GlobalSelection = { schema: 1, skills: [...new Set(sel.skills)].sort(), instructions: [...new Set(sel.instructions)].sort() as AgentId[] };
  writeJson(globalPath(library), g);
  return g;
}

/** Saves the selection and commits it in a managed library. Returns whether a commit was made, or why not. */
export function saveGlobal(m: Machine, sel: Omit<GlobalSelection, "schema">): { committed: boolean; commitError?: string } {
  writeGlobal(m.library, sel);
  try {
    return { committed: commitLibraryFiles(m.library, isManaged(m), [globalPath(m.library)], "veyrix: select global skills") };
  } catch (e) {
    return { committed: false, commitError: e instanceof VeyrixError ? `${e.message}. ${e.nextAction}` : (e as Error).message };
  }
}

const V1_DIR = ".agents/veyrix";

/** Plans the global scope for this PC: the saved (or given) selection, limited to the agents this PC uses. */
export function globalPlan(m: Machine, sel: Omit<GlobalSelection, "schema"> | null = readGlobal(m.library)): Plan {
  const home = userHome();
  if (existsSync(join(home, ...V1_DIR.split("/"), "managed.json"))) {
    throw new VeyrixError("V1_GLOBAL", "Veyrix v1 still manages your global Skills and instructions", "Move them first: veyrix2 global migrate");
  }
  const skills = sel?.skills ?? [];
  const instructionAgents = (sel?.instructions ?? []).filter((a) => m.agents.includes(a) && INSTRUCTION_TARGETS[a]);
  for (const a of new Set<AgentId>([...instructionAgents, ...(skills.length ? m.agents.filter((x) => agentById(x).projectLink) : [])])) {
    const v = relocated(a, home);
    if (v) throw new VeyrixError("RELOCATED", `${v} moves ${agentById(a).name}'s user folder away from ~/${agentById(a).home.join("/")}`, `Veyrix 2 writes only the default folders. Unset ${v}, or turn ${agentById(a).name} off for this PC.`);
  }
  const p = plan({
    root: home, scope: "global", library: m.library, skills, agents: m.agents, mode: m.mode, linkMode: m.linkMode,
    extraFiles: renderInstructions(m.library, home, instructionAgents),
  });
  if (skills.length && m.agents.includes("antigravity")) p.notes.push("Antigravity's personal Skill folder is not supported yet; it sees global Skills only through projects.");
  const skipped = (sel?.instructions ?? []).filter((a) => !instructionAgents.includes(a));
  if (skipped.length) p.notes.push(`Instructions not written for ${skipped.map((a) => agentById(a).name).join(", ")}: ${skipped.includes("codex") ? "Codex is not an instruction target; " : ""}agents off on this PC are skipped.`);
  if (instructionAgents.includes("claude")) p.notes.push("Claude Code also loads ~/.claude/CLAUDE.md; keep the baseline in one place to avoid duplicates.");
  return p;
}

/* ---------- v1 global state → Veyrix 2 ---------- */

interface V1GlobalLock { skills: string[]; files: Record<string, string>; links?: Record<string, string>; manifest?: { addons?: string[]; instruction_hosts?: string[] } }
interface V1GlobalReceipt { lock_sha256: string; files: Record<string, string>; links?: Record<string, string> }

const V1_HOSTS: Record<string, AgentId> = { "claude-code": "claude", zcode: "zcode", pi: "pi", opencode: "opencode", antigravity: "antigravity" };

export interface GlobalMigration {
  selection: { skills: string[]; instructions: AgentId[] };
  /** v1-owned files and links still exactly as v1 wrote them: Veyrix 2 takes them over. */
  owned: { files: Record<string, string>; links: Record<string, string> };
  /** v1-owned paths changed since v1 wrote them: left alone and reported. */
  changed: string[];
  /** v1 state files that are backed up, then removed. */
  retire: string[];
}

/** Reads the v1 global state. Writes nothing. Null when there is none. */
export function planGlobalMigration(): GlobalMigration | null {
  const home = userHome();
  const dir = join(home, ...V1_DIR.split("/"));
  const lockPath = join(dir, "veyrix.lock.json");
  const receiptPath = join(dir, "managed.json");
  if (!existsSync(lockPath) && !existsSync(receiptPath)) return null;
  if (!existsSync(lockPath) || !existsSync(receiptPath)) {
    throw new VeyrixError("V1_INCOMPLETE", "The v1 global lock and ownership record must both exist", "Repair it with the v1 CLI (veyrix --global sync) first.");
  }
  if (readState(home)) throw new VeyrixError("ALREADY_V2", "Veyrix 2 already manages your global scope", "Remove ~/.agents/veyrix with the v1 CLI, or restore the v2 state from a backup.");
  const lockRaw = readFileSync(lockPath);
  const receipt = readJson<V1GlobalReceipt>(receiptPath)!;
  if (receipt.lock_sha256 !== sha256(lockRaw)) {
    throw new VeyrixError("V1_LOCK_MODIFIED", "~/.agents/veyrix/veyrix.lock.json changed outside Veyrix v1", "Restore it, or run the v1 CLI (veyrix --global sync) first.");
  }
  const lock = JSON.parse(lockRaw.toString("utf8")) as V1GlobalLock;
  if (!Array.isArray(lock.skills) || typeof receipt.files !== "object") {
    throw new VeyrixError("V1_INVALID", "Unreadable v1 global state", "Check it with the v1 CLI (veyrix --global audit).");
  }
  const owned = { files: {} as Record<string, string>, links: {} as Record<string, string> };
  const changed: string[] = [];
  for (const [rel, sha] of Object.entries(receipt.files)) {
    const e = entryAt(join(home, ...rel.split("/")));
    if (e.type === "file" && e.sha === sha) owned.files[rel] = sha;
    else if (e.type !== "missing") changed.push(rel);
  }
  for (const [rel, target] of Object.entries(receipt.links ?? {})) {
    const abs = join(home, ...rel.split("/"));
    if (entryAt(abs).type === "link" && readlinkSync(abs) === target) owned.links[rel] = target;
    else if (entryAt(abs).type !== "missing") changed.push(rel);
  }
  const hosts = lock.manifest?.instruction_hosts ?? [];
  const unknown = hosts.filter((h) => !V1_HOSTS[h]);
  if (unknown.length) throw new VeyrixError("V1_UNKNOWN_HOST", `Unknown v1 instruction host(s): ${unknown.join(", ")}`, "Remove them with the v1 CLI first.");
  const retire = ["veyrix.yml", "veyrix.lock.json", "managed.json"].map((f) => `${V1_DIR}/${f}`).filter((p) => existsSync(join(home, ...p.split("/"))));
  return {
    selection: { skills: [...lock.skills].sort(), instructions: hosts.map((h) => V1_HOSTS[h]!).sort() },
    owned, changed: changed.sort(), retire,
  };
}

export interface GlobalMigrationResult {
  backup: string;
  committed: boolean;
  commitError?: string;
}

/**
 * Takes over the unchanged v1-owned files, saves the selection to the library and retires the v1 state
 * after a backup. It changes no Skill or instruction file; `veyrix2 global sync` then renders them.
 */
export function applyGlobalMigration(m: Machine, mg: GlobalMigration): GlobalMigrationResult {
  const home = userHome();
  if (readState(home)) throw new VeyrixError("ALREADY_V2", "Veyrix 2 already manages your global scope", "Use veyrix2 global sync.");
  const backup = join(veyrixHome(), "backups", "global", `migrate-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  for (const p of mg.retire) {
    const to = join(backup, ...p.split("/"));
    mkdirSync(dirname(to), { recursive: true });
    cpSync(join(home, ...p.split("/")), to);
  }
  const ownedSkills = [...new Set(Object.keys(mg.owned.files).filter((p) => p.startsWith(".agents/skills/")).map((p) => p.split("/")[2]!))].sort();
  const state: State = { schema: 1, tool: "veyrix2", mode: m.mode, linkMode: m.linkMode, agents: m.agents, skills: ownedSkills, files: mg.owned.files, links: mg.owned.links, exclude: [] };
  if (Object.keys(mg.owned.files).length || Object.keys(mg.owned.links).length) writeJson(join(home, STATE_DIR, "state.json"), state);
  const saved = saveGlobal(m, mg.selection);
  for (const p of mg.retire) {
    const abs = join(home, ...p.split("/"));
    rmSync(abs, { force: true });
    pruneEmptyDirs(dirname(abs), home);
  }
  return { backup, ...saved };
}
