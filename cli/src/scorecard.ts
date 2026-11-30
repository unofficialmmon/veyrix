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
  // Korean headers are two columns per character, so the widths (7, 14, 5) are spelled out.
  const head = `${"Skill".padEnd(32)} 정적    효과            호출 ${"KB".padStart(6)}  참고`;
  const lines = [`스코어카드: ${s.project} (${s.usage.since.slice(0, 10)}부터 Claude Code 호출, 세션 ${s.usage.sessions}개)`, "", head];
  for (const r of s.rows) {
    const notes = [r.limits ? "제한" : "", r.updatable === false ? "업데이트 불가" : "", r.warnings.length ? `경고: ${r.warnings[0]}` : ""].filter(Boolean).join("; ");
    lines.push(`${r.id.padEnd(32)} ${r.static.padEnd(7)} ${r.behavior.padEnd(14)} ${String(r.calls).padStart(5)} ${String(r.kb).padStart(6)}  ${notes}`);
  }
  lines.push("", `목록 텍스트: ${s.listingChars}자 (Claude Code 예산은 대략 ~${s.budgetCharsEstimate}자, 추정치).`);
  if (s.unused.length) lines.push(`이 기간에 호출되지 않음: ${s.unused.join(", ")}. 끄는 것을 고려하세요.`);
  else if (s.usage.sessions < 5) lines.push("세션이 너무 적어 안 쓰는 Skill을 판단할 수 없습니다.");
  return lines.join("\n");
}
