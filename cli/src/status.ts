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
    return { machine, project: { root: project.root, key: project.key }, suggested: [], saved: null, shared: false, applied: [], wanted: [], next: "veyrix2 global  (홈 폴더는 프로젝트가 아닙니다)" };
  }
  const applied = readState(project.root)?.skills ?? [];
  if (!libraryExists(machine.library)) {
    return { machine, project, suggested: [], saved: null, shared: false, applied, wanted: [], next: "veyrix2 setup  (보관함 폴더를 찾을 수 없음)" };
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
    next: inSync ? "할 일 없음" : "veyrix2   (터미널에서 열어 확인 후 적용)",
  };
}

export function statusText(s: Status): string {
  if (!s.machine) return "이 PC는 아직 설정되지 않았습니다.\n다음: veyrix2 setup";
  const lines = [
    `PC         ${s.machine.mode === "personal" ? "개인 PC" : "업무 PC"} · 에이전트: ${s.machine.agents.map((a) => agentById(a).name).join(", ") || "없음"}`,
    `보관함     ${s.machine.library}`,
  ];
  if (s.project) lines.push(`프로젝트   ${s.project.key}  (${s.project.root})${s.shared ? "  [공유: veyrix.json]" : ""}`);
  if (s.suggested.length) lines.push(`추천       ${s.suggested.map((x) => `${x.kit} [${x.reason}]`).join(", ")}`);
  lines.push(`선택       ${s.wanted.length ? s.wanted.join(", ") : "없음"}${s.saved ? "" : "  (아직 저장 안 됨)"}`);
  lines.push(`적용됨     ${s.applied.length ? s.applied.join(", ") : "없음"}`);
  lines.push(`다음       ${s.next}`);
  return lines.join("\n");
}
