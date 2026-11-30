import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { isAgentId, type AgentId } from "./agents.js";
import { readJson, writeJson } from "./fsutil.js";
import { VeyrixError } from "./library.js";
import { defaultLinkMode, veyrixHome, type LinkMode, type Mode } from "./platform.js";

/** Settings for this PC only. Never synced: agents, paths and protection level differ per PC. */
export interface Machine {
  schema: 1;
  agents: AgentId[];
  mode: Mode;
  library: string;
  linkMode: LinkMode;
  /** "git" when Veyrix cloned the library and may commit and push selections; "none" for a folder you manage. */
  sync?: "git" | "none";
  /** Show Skill call counts from this PC's Claude Code transcripts on the project screen (opt-in). */
  usage?: boolean;
}

export const machinePath = (): string => join(veyrixHome(), "machine.json");

/** Where the veyrix repository is cloned by default. */
export const defaultLibrary = (): string => join(veyrixHome(), "repo");

/** A library is a folder with `skills/<id>/` (and optionally `kits/`). */
export function isLibrary(dir: string): boolean {
  try {
    return statSync(join(dir, "skills")).isDirectory();
  } catch {
    return false;
  }
}

export function readMachine(): Machine | null {
  const m = readJson<Machine>(machinePath());
  if (m === null) return null;
  const ok = m.schema === 1 && Array.isArray(m.agents) && m.agents.every((a) => isAgentId(a))
    && (m.mode === "personal" || m.mode === "work") && typeof m.library === "string"
    && ["symlink", "junction", "copy"].includes(m.linkMode) && (m.sync === undefined || m.sync === "git" || m.sync === "none") && (m.usage === undefined || typeof m.usage === "boolean");
  if (!ok) throw new VeyrixError("MACHINE_INVALID", `Unreadable PC settings: ${machinePath()}`, "Run veyrix2 setup to write them again.");
  return m;
}

export function writeMachine(m: Omit<Machine, "schema" | "linkMode"> & { linkMode?: LinkMode }): Machine {
  const value: Machine = { schema: 1, agents: m.agents, mode: m.mode, library: m.library, linkMode: m.linkMode ?? defaultLinkMode(), sync: m.sync ?? "none", ...(m.usage ? { usage: true } : {}) };
  writeJson(machinePath(), value);
  return value;
}

export const libraryExists = (dir: string): boolean => existsSync(dir) && isLibrary(dir);

export const isManaged = (m: Machine): boolean => m.sync === "git";
