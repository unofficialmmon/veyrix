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
  if (!SKILL_ID.test(id)) throw new VeyrixError("SKILL_ID", `Invalid Skill ID: ${id}`, "Use lowercase letters, digits and hyphens.");
  const dir = join(library, "skills", id);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw new VeyrixError("SKILL_MISSING", `Skill not in library: ${id}`, "Check the ID, or add the Skill to the library first.");
  }
  if (!existsSync(join(dir, "SKILL.md"))) {
    throw new VeyrixError("SKILL_INVALID", `Skill has no SKILL.md: ${id}`, "A Skill folder must contain SKILL.md.");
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
