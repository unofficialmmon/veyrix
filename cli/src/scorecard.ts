import { statSync } from "node:fs";
import { join } from "node:path";
import { listSkills, withCompanions } from "./catalog.js";
import { listFiles, readJson } from "./fsutil.js";
import { readKits } from "./kits.js";
import type { Machine } from "./machine.js";
import { selectedSkills, type ProjectRef } from "./selection.js";
import { effectiveSelection } from "./share.js";
import { readSource } from "./source.js";
import { callsFor, skillUsage, type Usage } from "./usage.js";

export interface ScoreRow {
  id: string;
  /** Static check from catalog/quality.json: PASS or WARN (with warnings). */
  static: string;
  warnings: string[];
  /** Behavioral evaluation verdict: IMPROVED, NO_CLEAR_GAIN, WORSE or NOT_RUN. */
  behavior: string;
  calls: number;
  limits: boolean;
  kb: number;
  updatable: boolean | null;
  descriptionChars: number;
}

export interface Scorecard {
  project: string;
  rows: ScoreRow[];
  usage: Usage;
  /** Characters of name + description that agents list for these Skills. */
  listingChars: number;
  /**
   * Rough Claude Code listing budget: about 1% of a 200k-token context, taken as ~8,000 characters.
   * An estimate for comparison, not a measured limit.
   */
  budgetCharsEstimate: number;
  unused: string[];
}

/** One table of what the project's selected Skills cost and what is known about their effect. */
export function scorecard(m: Machine, project: ProjectRef, days = 30): Scorecard {
  const kits = readKits(m.library);
  const sel = effectiveSelection(m.library, project);
  const ids = withCompanions(m.library, selectedSkills(sel.kits, sel.skills, kits)).skills;
  const info = new Map(listSkills(m.library).map((s) => [s.id, s]));
  const quality = readJson<{ skills?: Record<string, { static?: string; warnings?: string[]; behavior?: string }> }>(join(m.library, "catalog", "quality.json"))?.skills ?? {};
  const usage = skillUsage(project.root, days);
  const rows = ids.map((id): ScoreRow => {
    const dir = join(m.library, "skills", id);
    const bytes = listFiles(dir).reduce((n, f) => n + statSync(join(dir, ...f.split("/"))).size, 0);
    const desc = info.get(id)?.description ?? "";
    return {
      id, static: quality[id]?.static ?? "unknown", warnings: quality[id]?.warnings ?? [],
      behavior: quality[id]?.behavior ?? info.get(id)?.evidence ?? "NOT_RUN",
      calls: callsFor(usage, id), limits: info.get(id)?.status === "conditional",
      kb: Math.max(1, Math.round(bytes / 1024)), updatable: readSource(m.library, id)?.updatable ?? null,
      descriptionChars: desc.length,
    };
  });
  const listingChars = rows.reduce((n, r) => n + r.id.length + r.descriptionChars, 0);
  return {
    project: project.key, rows, usage, listingChars, budgetCharsEstimate: 8000,
    unused: usage.sessions >= 5 ? rows.filter((r) => r.calls === 0).map((r) => r.id) : [],
  };
}

export function scorecardText(s: Scorecard): string {
  const head = `${"Skill".padEnd(32)} ${"static".padEnd(7)} ${"effect".padEnd(14)} ${"calls".padStart(5)} ${"KB".padStart(6)}  notes`;
  const lines = [`Scorecard for ${s.project} (Claude Code calls since ${s.usage.since.slice(0, 10)}, ${s.usage.sessions} session(s))`, "", head];
  for (const r of s.rows) {
    const notes = [r.limits ? "limits" : "", r.updatable === false ? "not updatable" : "", r.warnings.length ? `warn: ${r.warnings[0]}` : ""].filter(Boolean).join("; ");
    lines.push(`${r.id.padEnd(32)} ${r.static.padEnd(7)} ${r.behavior.padEnd(14)} ${String(r.calls).padStart(5)} ${String(r.kb).padStart(6)}  ${notes}`);
  }
  lines.push("", `Listing text: ${s.listingChars} characters (rough Claude Code budget ~${s.budgetCharsEstimate}; estimate).`);
  if (s.unused.length) lines.push(`Not called in this period: ${s.unused.join(", ")}. Consider turning them off.`);
  else if (s.usage.sessions < 5) lines.push("Too few sessions to judge which Skills go unused.");
  return lines.join("\n");
}
