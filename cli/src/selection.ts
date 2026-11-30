import { basename, join } from "node:path";
import { isAgentId, type AgentId } from "./agents.js";
import { readJson, writeJson } from "./fsutil.js";
import type { Kit } from "./kits.js";
import { SKILL_ID, VeyrixError } from "./library.js";
import { gitRemote, gitRoot, projectKey, resolveSshHost } from "./project.js";

/** What one project turns on. Stored in the library so every PC sees the same choice. */
export interface Selection {
  schema: 1;
  key: string;
  kits: string[];
  skills: string[];
  /** Agents turned off for this project only. Missing means "follow this PC". */
  agentsOff: AgentId[];
}

export interface ProjectRef {
  root: string;
  key: string;
  name: string;
}

/** Finds the project for a folder: the Git root and a key that is the same on every PC. */
export function projectFor(dir: string): ProjectRef {
  const root = gitRoot(dir) ?? dir;
  const remote = gitRoot(dir) ? gitRemote(root) : null;
  const key = remote ? projectKey(remote, resolveSshHost) : `local/${basename(root).toLowerCase()}`;
  return { root, key, name: basename(root) };
}

export const selectionPath = (library: string, key: string): string =>
  join(library, "projects", `${key.replace(/[^a-z0-9._-]+/gi, "__")}.json`);

export function readSelection(library: string, key: string): Selection | null {
  const s = readJson<Selection>(selectionPath(library, key));
  if (s === null) return null;
  const ok = s.schema === 1 && s.key === key && Array.isArray(s.kits) && Array.isArray(s.skills)
    && s.skills.every((x) => SKILL_ID.test(x)) && Array.isArray(s.agentsOff) && s.agentsOff.every((a) => isAgentId(a));
  if (!ok) throw new VeyrixError("SELECTION_INVALID", `Unreadable project selection for ${key}`, "Fix or delete the file in the library's projects/ folder.");
  return s;
}

export function writeSelection(library: string, sel: Omit<Selection, "schema">): Selection {
  const value: Selection = { schema: 1, key: sel.key, kits: [...sel.kits].sort(), skills: [...sel.skills].sort(), agentsOff: [...sel.agentsOff].sort() };
  writeJson(selectionPath(library, sel.key), value);
  return value;
}

/** All Skill IDs a selection turns on: kit Skills plus individually added ones. */
export function selectedSkills(kitIds: Iterable<string>, added: Iterable<string>, kits: Kit[]): string[] {
  const on = new Set<string>(added);
  const wanted = new Set(kitIds);
  for (const k of kits) if (wanted.has(k.id)) k.skills.forEach((s) => on.add(s));
  return [...on].sort();
}
