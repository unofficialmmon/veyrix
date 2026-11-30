import { resolve } from "node:path";
import { agentById } from "./agents.js";
import { withCompanions } from "./catalog.js";
import { readKits, suggest } from "./kits.js";
import { libraryExists, readMachine } from "./machine.js";
import { userHome } from "./platform.js";
import { projectFor, selectedSkills } from "./selection.js";
import { effectiveSelection } from "./share.js";
import { readState } from "./state.js";

export interface Status {
  machine: ReturnType<typeof readMachine>;
  project: { root: string; key: string } | null;
  suggested: { kit: string; reason: string }[];
  saved: { kits: string[]; skills: string[] } | null;
  shared: boolean;
  applied: string[];
  wanted: string[];
  next: string;
}

/** The same facts the home screen shows, for pipes, scripts and CI. Read-only. */
export function status(cwd: string): Status {
  const machine = readMachine();
  if (!machine) {
    return { machine, project: null, suggested: [], saved: null, shared: false, applied: [], wanted: [], next: "veyrix2 setup" };
  }
  const project = projectFor(cwd);
  if (resolve(project.root) === resolve(userHome())) {
    return { machine, project: { root: project.root, key: project.key }, suggested: [], saved: null, shared: false, applied: [], wanted: [], next: "veyrix2 global  (your home folder is not a project)" };
  }
  const applied = readState(project.root)?.skills ?? [];
  if (!libraryExists(machine.library)) {
    return { machine, project, suggested: [], saved: null, shared: false, applied, wanted: [], next: "veyrix2 setup  (library folder not found)" };
  }
  const kits = readKits(machine.library);
  const suggestions = suggest(project.root, kits).filter((s) => s.matched);
  const eff = effectiveSelection(machine.library, project);
  const saved = eff.saved ? { kits: eff.kits, skills: eff.skills } : null;
  const kitIds = saved ? saved.kits : suggestions.map((s) => s.kit.id);
  const wanted = withCompanions(machine.library, selectedSkills(kitIds, saved?.skills ?? [], kits)).skills;
  const inSync = [...applied].sort().join(",") === wanted.join(",");
  return {
    machine, project: { root: project.root, key: project.key },
    suggested: suggestions.map((s) => ({ kit: s.kit.id, reason: s.reason })),
    saved, shared: eff.shared,
    applied, wanted,
    next: inSync ? "nothing to do" : "veyrix2   (open in a terminal to review and apply)",
  };
}

export function statusText(s: Status): string {
  if (!s.machine) return "This PC is not set up yet.\nNext: veyrix2 setup";
  const lines = [
    `PC         ${s.machine.mode === "personal" ? "personal" : "work"} · agents: ${s.machine.agents.map((a) => agentById(a).name).join(", ") || "none"}`,
    `Library    ${s.machine.library}`,
  ];
  if (s.project) lines.push(`Project    ${s.project.key}  (${s.project.root})${s.shared ? "  [shared: veyrix.json]" : ""}`);
  if (s.suggested.length) lines.push(`Suggested  ${s.suggested.map((x) => `${x.kit} [${x.reason}]`).join(", ")}`);
  lines.push(`Selected   ${s.wanted.length ? s.wanted.join(", ") : "none"}${s.saved ? "" : "  (not saved yet)"}`);
  lines.push(`Applied    ${s.applied.length ? s.applied.join(", ") : "none"}`);
  lines.push(`Next       ${s.next}`);
  return lines.join("\n");
}
