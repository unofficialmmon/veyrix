import { resolve } from "node:path";
import { agentById, type AgentId } from "./agents.js";
import { withCompanions } from "./catalog.js";
import { readKits, suggest } from "./kits.js";
import { libraryExists, readMachine } from "./machine.js";
import { userHome } from "./platform.js";
import { isLocalKey, projectFor, selectedSkills } from "./selection.js";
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
  /** Agents for this project: the PC's agents minus the ones turned off here, and the ones last applied. */
  agents: { wanted: AgentId[]; off: AgentId[]; applied: AgentId[] };
  /** The folder-name key whose selection would move to this project's key on the next confirm. */
  movedFrom: string | null;
  next: string;
}

const NO_AGENTS = { wanted: [], off: [], applied: [] };

/** The same facts the home screen shows, for pipes, scripts and CI. Read-only. */
export function status(cwd: string): Status {
  const machine = readMachine();
  if (!machine) {
    return { machine, project: null, suggested: [], saved: null, shared: false, applied: [], wanted: [], agents: NO_AGENTS, movedFrom: null, next: "veyrix2 setup" };
  }
  const project = projectFor(cwd);
  if (resolve(project.root) === resolve(userHome())) {
    return { machine, project: { root: project.root, key: project.key }, suggested: [], saved: null, shared: false, applied: [], wanted: [], agents: NO_AGENTS, movedFrom: null, next: "veyrix2 global  (홈 폴더는 프로젝트가 아닙니다)" };
  }
  const state = readState(project.root);
  const applied = state?.skills ?? [];
  if (!libraryExists(machine.library)) {
    return { machine, project, suggested: [], saved: null, shared: false, applied, wanted: [], agents: { ...NO_AGENTS, applied: state?.agents ?? [] }, movedFrom: null, next: "veyrix2 setup  (보관함 폴더를 찾을 수 없음)" };
  }
  const kits = readKits(machine.library);
  const suggestions = suggest(project.root, kits).filter((s) => s.matched);
  const eff = effectiveSelection(machine.library, project);
  const saved = eff.saved ? { kits: eff.kits, skills: eff.skills } : null;
  const chosen = eff.saved || eff.movedFrom;
  const kitIds = chosen ? eff.kits : suggestions.map((s) => s.kit.id);
  const wanted = withCompanions(machine.library, selectedSkills(kitIds, chosen ? eff.skills : [], kits)).skills;
  const agents = {
    wanted: machine.agents.filter((a) => !eff.agentsOff.includes(a)).sort(),
    off: machine.agents.filter((a) => eff.agentsOff.includes(a)).sort(),
    applied: [...(state?.agents ?? [])].sort(),
  };
  const sameSkills = [...applied].sort().join(",") === wanted.join(",");
  // Without a state file nothing is linked yet, so only the Skills decide.
  const sameAgents = !state || agents.applied.join(",") === agents.wanted.join(",");
  const next = eff.movedFrom
    ? `veyrix2   (열어 확인하면 ${eff.movedFrom}의 선택을 이 키로 옮깁니다)`
    : sameSkills && sameAgents ? "할 일 없음" : "veyrix2   (터미널에서 열어 확인 후 적용)";
  return {
    machine, project: { root: project.root, key: project.key },
    suggested: suggestions.map((s) => ({ kit: s.kit.id, reason: s.reason })),
    saved, shared: eff.shared,
    applied, wanted, agents, movedFrom: eff.movedFrom,
    next,
  };
}

const names = (ids: AgentId[]): string => ids.map((a) => agentById(a).name).join(", ");

export function statusText(s: Status): string {
  if (!s.machine) return "이 PC는 아직 설정되지 않았습니다.\n다음: veyrix2 setup";
  const lines = [
    `PC         ${s.machine.mode === "personal" ? "개인 PC" : "업무 PC"} · 에이전트: ${names(s.machine.agents) || "없음"}`,
    `보관함     ${s.machine.library}`,
  ];
  if (s.project) {
    const local = isLocalKey(s.project.key) ? "  (Git 원격 없음: 다른 PC에서는 같은 폴더 이름으로만 찾습니다)" : "";
    lines.push(`프로젝트   ${s.project.key}  (${s.project.root})${s.shared ? "  [공유: veyrix.json]" : ""}${local}`);
  }
  if (s.suggested.length) lines.push(`추천       ${s.suggested.map((x) => `${x.kit} [${x.reason}]`).join(", ")}`);
  const unsaved = s.movedFrom && !s.saved ? `  (${s.movedFrom}에 저장된 선택)` : s.saved ? "" : "  (아직 저장 안 됨)";
  lines.push(`선택       ${s.wanted.length ? s.wanted.join(", ") : "없음"}${unsaved}`);
  lines.push(`적용됨     ${s.applied.length ? s.applied.join(", ") : "없음"}`);
  if (s.project && (s.agents.wanted.length || s.agents.off.length || s.agents.applied.length)) {
    const off = s.agents.off.length ? `  (이 프로젝트에서 끔: ${names(s.agents.off)})` : "";
    const applied = s.applied.length && s.agents.applied.join(",") !== s.agents.wanted.join(",") ? `  · 적용된 에이전트: ${names(s.agents.applied) || "없음"}` : "";
    lines.push(`에이전트   ${names(s.agents.wanted) || "없음"}${off}${applied}`);
  }
  lines.push(`다음       ${s.next}`);
  return lines.join("\n");
}
