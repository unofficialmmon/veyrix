import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { listFiles, sha256 } from "./fsutil.js";

export const SKILL_ID = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

export interface LibraryFile {
  rel: string;
  source: string;
  sha: string;
}

export interface LibrarySkill {
  id: string;
  files: LibraryFile[];
}

/** Reads one Skill from `<library>/skills/<id>/`. The bytes are deployed unchanged. */
export function readSkill(library: string, id: string): LibrarySkill {
  if (!SKILL_ID.test(id)) throw new VeyrixError("SKILL_ID", `올바르지 않은 Skill ID입니다: ${id}`, "소문자, 숫자, 하이픈만 쓰세요.");
  const dir = join(library, "skills", id);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw new VeyrixError("SKILL_MISSING", `보관함에 없는 Skill입니다: ${id}`, "ID를 확인하거나, 먼저 Skill을 보관함에 추가하세요.");
  }
  if (!existsSync(join(dir, "SKILL.md"))) {
    throw new VeyrixError("SKILL_INVALID", `SKILL.md가 없는 Skill입니다: ${id}`, "Skill 폴더에는 SKILL.md가 있어야 합니다.");
  }
  const files = listFiles(dir).map((rel) => {
    const source = join(dir, ...rel.split("/"));
    return { rel, source, sha: sha256(readFileSync(source)) };
  });
  return { id, files };
}

/** An error with a stable code and one next action for the user. */
export class VeyrixError extends Error {
  constructor(public code: string, message: string, public nextAction: string) {
    super(message);
  }
}
