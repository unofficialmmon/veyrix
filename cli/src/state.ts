import { join } from "node:path";
import type { AgentId } from "./agents.js";
import { readJson } from "./fsutil.js";
import { VeyrixError } from "./library.js";
import type { LinkMode, Mode } from "./platform.js";

/** What Veyrix owns in one project on this PC. Kept in `.veyrix/state.json`, never committed. */
export interface State {
  schema: 1;
  tool: "veyrix2";
  mode: Mode;
  linkMode: LinkMode;
  agents: AgentId[];
  skills: string[];
  /** Owned files: project-relative POSIX path → SHA-256 of the bytes Veyrix wrote. */
  files: Record<string, string>;
  /** Owned links: project-relative POSIX path → target as written. */
  links: Record<string, string>;
  /** Lines of the Veyrix block in `.git/info/exclude`. */
  exclude: string[];
  /** Present when the project is in share mode (Skill copies committed with the project). */
  shared?: true;
}

export const STATE_DIR = ".veyrix";
export const STATE_REL = `${STATE_DIR}/state.json`;

export function readState(root: string): State | null {
  const s = readJson<State>(join(root, STATE_DIR, "state.json"));
  if (s === null) return null;
  const ok = s.schema === 1 && s.tool === "veyrix2" && typeof s.files === "object" && typeof s.links === "object"
    && Array.isArray(s.skills) && Array.isArray(s.agents) && Array.isArray(s.exclude);
  if (!ok) throw new VeyrixError("STATE_INVALID", `소유 기록을 읽을 수 없습니다: ${STATE_REL}`, "백업에서 파일을 복원하거나, 프로젝트의 Veyrix 파일을 직접 지우세요.");
  return s;
}
