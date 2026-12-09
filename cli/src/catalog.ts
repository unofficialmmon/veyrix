import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { decodeSkillText, readJson } from "./fsutil.js";
import { SKILL_ID } from "./library.js";
import { frontmatterField, splitFrontmatter } from "./frontmatter.js";

export interface SkillInfo {
  id: string;
  description: string;
  /** `conditional` Skills carry limitations the user must read before enabling them. */
  status: "available" | "conditional" | "unknown";
  limitations: string[];
  /** Behavioral evaluation verdict: IMPROVED, NO_CLEAR_GAIN, WORSE or NOT_RUN. */
  evidence: string;
}

interface CatalogEntry { status?: string; limitations?: string[] }

function frontmatterDescription(path: string): string {
  try {
    const fm = splitFrontmatter(decodeSkillText(readFileSync(path)));
    return fm ? (frontmatterField(fm.head, "description") ?? "").replace(/\s+/g, " ") : "";
  } catch {
    return "";
  }
}

/** Every Skill in the library with what the search screen shows. */
export function listSkills(library: string): SkillInfo[] {
  const dir = join(library, "skills");
  if (!existsSync(dir)) return [];
  const entries: Record<string, CatalogEntry> = {};
  for (const f of ["skills.json", "additions.json"]) {
    const c = readJson<{ skills?: Record<string, CatalogEntry> }>(join(library, "catalog", f));
    Object.assign(entries, c?.skills ?? {});
  }
  const quality = readJson<{ skills?: Record<string, { behavior?: string }> }>(join(library, "catalog", "quality.json"))?.skills ?? {};
  // Skills registered with library add are not in quality.json; their verdict lives only in summary.json.
  const summary = readJson<{ skills?: Record<string, { behavior?: string }> }>(join(library, "evals", "results", "summary.json"))?.skills ?? {};
  return readdirSync(dir).filter((id) => SKILL_ID.test(id) && existsSync(join(dir, id, "SKILL.md"))).sort().map((id) => {
    const e = entries[id];
    const status = e?.status === "available" || e?.status === "conditional" ? e.status : "unknown";
    return {
      id,
      description: frontmatterDescription(join(dir, id, "SKILL.md")),
      status,
      limitations: status === "conditional" ? (e?.limitations ?? []) : [],
      evidence: quality[id]?.behavior ?? summary[id]?.behavior ?? "NOT_RUN",
    };
  });
}

/** Simple search: every word must appear in the ID or description. */
export function searchSkills(all: SkillInfo[], query: string): SkillInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return all;
  return all.filter((s) => words.every((w) => s.id.includes(w) || s.description.toLowerCase().includes(w)));
}

/**
 * The selected Skills plus the companions they need to work (catalog `required_skills`, e.g. UI Craft
 * lenses need `ui-craft`). The engine deploys this set, so every "is it applied?" check compares with it.
 */
export function withCompanions(library: string, selected: Iterable<string>): { skills: string[]; added: string[] } {
  const needs: Record<string, string[]> = {};
  for (const f of ["skills.json", "additions.json"]) {
    const c = readJson<{ skills?: Record<string, { required_skills?: string[] }> }>(join(library, "catalog", f));
    for (const [id, e] of Object.entries(c?.skills ?? {})) if (e.required_skills?.length) needs[id] = e.required_skills;
  }
  const chosen = new Set(selected);
  const added = new Set<string>();
  for (let grew = true; grew;) {
    grew = false;
    for (const id of [...chosen]) for (const dep of needs[id] ?? []) if (!chosen.has(dep)) { chosen.add(dep); added.add(dep); grew = true; }
  }
  return { skills: [...chosen].sort(), added: [...added].sort() };
}
