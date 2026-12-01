import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { AgentId } from "./agents.js";
import { apply, type ApplyResult } from "./apply.js";
import { readJson, writeJson } from "./fsutil.js";
import { git } from "./gitlib.js";
import type { Kit } from "./kits.js";
import { SKILL_ID, VeyrixError } from "./library.js";
import { commitLibraryFiles } from "./libsync.js";
import { isManaged, type Machine } from "./machine.js";
import { plan, type Plan } from "./plan.js";
import { previousSelection, readSelection, selectedSkills, selectionPath, writeSelection, type ProjectRef } from "./selection.js";

/** The team's selection, committed with the project in share mode. */
export const SHARE_FILE = "veyrix.json";

export interface SharedSelection {
  schema: 1;
  kits: string[];
  skills: string[];
}

export function readShared(root: string): SharedSelection | null {
  const s = readJson<SharedSelection>(join(root, SHARE_FILE));
  if (s === null) return null;
  const ok = s.schema === 1 && Array.isArray(s.kits) && Array.isArray(s.skills)
    && [...s.kits, ...s.skills].every((x) => typeof x === "string" && SKILL_ID.test(x));
  if (!ok) throw new VeyrixError("SHARE_INVALID", `${SHARE_FILE}을 읽을 수 없습니다`, `프로젝트의 ${SHARE_FILE}을 고치세요. 공유를 끄려면 파일을 지우세요.`);
  return s;
}

/** Writes the team selection. Used when the selection changes while the project is shared. */
export function saveShared(root: string, sel: { kits: string[]; skills: string[] }): void {
  writeJson(join(root, SHARE_FILE), { schema: 1, kits: [...sel.kits].sort(), skills: [...sel.skills].sort() });
}

export interface Effective {
  kits: string[];
  skills: string[];
  /** Agents this person turned off for the project. Personal, so it stays in the library. */
  agentsOff: AgentId[];
  shared: boolean;
  saved: boolean;
  /**
   * The folder-name key (`local/<name>`) whose selection fills in for this project, because the project got
   * a Git remote after it was saved. Not saved under the new key until the user confirms on the project screen.
   */
  movedFrom: string | null;
}

/** The selection in force: the team file in share mode, otherwise this person's library entry. */
export function effectiveSelection(lib: string, project: ProjectRef): Effective {
  const team = readShared(project.root);
  const own = readSelection(lib, project.key);
  const prev = own ? null : previousSelection(lib, project);
  const movedFrom = prev ? prev.key : null;
  if (team) return { kits: team.kits, skills: team.skills, agentsOff: (own ?? prev)?.agentsOff ?? [], shared: true, saved: true, movedFrom };
  if (own) return { kits: own.kits, skills: own.skills, agentsOff: own.agentsOff, shared: false, saved: true, movedFrom: null };
  if (prev) return { kits: prev.kits, skills: prev.skills, agentsOff: prev.agentsOff, shared: false, saved: false, movedFrom };
  return { kits: [], skills: [], agentsOff: [], shared: false, saved: false, movedFrom: null };
}

export interface Choice {
  kits: string[];
  skills: string[];
  agentsOff: AgentId[];
}

function planFor(m: Machine, project: ProjectRef, kits: Kit[], c: Choice, shared: boolean): Plan {
  return plan({
    root: project.root, library: m.library, skills: selectedSkills(c.kits, c.skills, kits),
    agents: m.agents.filter((a) => !c.agentsOff.includes(a)), mode: m.mode, linkMode: m.linkMode, shared,
  });
}

export interface ShareResult {
  plan: Plan;
  applied: ApplyResult | null;
  untracked: string[];
}

/**
 * Turns share mode on: writes veyrix.json and makes the Skill copies visible to Git. Veyrix does not
 * commit the project; the user reviews and commits. Links and .veyrix/ stay local to this PC.
 */
export function shareProject(m: Machine, project: ProjectRef, kits: Kit[], c: Choice, dryRun: boolean): ShareResult {
  const p = planFor(m, project, kits, c, true);
  if (dryRun || p.blocked) return { plan: p, applied: null, untracked: [] };
  const applied = apply(p);
  saveShared(project.root, c);
  return { plan: p, applied, untracked: [] };
}

/**
 * Turns share mode off: moves the team selection into this person's library entry, deletes veyrix.json
 * and hides the copies from Git again. With `untrack`, also removes the copies and veyrix.json from
 * Git's index (files stay on disk); otherwise they remain tracked until the user removes them.
 */
export function unshareProject(m: Machine, project: ProjectRef, kits: Kit[], agentsOff: AgentId[], opts: { untrack: boolean; dryRun: boolean }): ShareResult {
  const team = readShared(project.root);
  if (!team) throw new VeyrixError("NOT_SHARED", "이 프로젝트는 공유 모드가 아닙니다", `${project.root}에 ${SHARE_FILE}이 없습니다.`);
  const c: Choice = { kits: team.kits, skills: team.skills, agentsOff };
  const p = planFor(m, project, kits, c, false);
  if (opts.dryRun || p.blocked) return { plan: p, applied: null, untracked: [] };
  const applied = apply(p);
  writeSelection(m.library, { key: project.key, kits: c.kits, skills: c.skills, agentsOff: c.agentsOff });
  commitLibraryFiles(m.library, isManaged(m), [selectionPath(m.library, project.key)], `veyrix: keep selection for ${project.key} after unsharing`);
  rmSync(join(project.root, SHARE_FILE), { force: true });
  const untracked: string[] = [];
  if (opts.untrack) {
    const paths = [SHARE_FILE, ...(p.next?.skills ?? []).map((id) => `.agents/skills/${id}`)];
    git(project.root, ["rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", ...paths], "Git 인덱스에서 사본 빼기");
    untracked.push(...paths);
  }
  return { plan: p, applied, untracked };
}

export const isShared = (root: string): boolean => existsSync(join(root, SHARE_FILE));
