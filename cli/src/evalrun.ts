import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readJson, writeFileAtomic } from "./fsutil.js";
import { VeyrixError } from "./library.js";

/**
 * Behavioral (T2) evaluation with `claude plugin eval`: the same cases run with the Skill (a temporary
 * plugin that holds only that Skill) and without it, and the score difference decides the verdict.
 * Cases live in the library at evals/cases/<skill>/<scenario>/case.yaml; each scenario's starting
 * repository is evals/fixtures/<skill>/<scenario>/. Runs spend the user's model calls.
 */
export const CASES_DIR = "evals/cases";
const FIXTURES_DIR = "evals/fixtures";
const SUMMARY = "evals/results/summary.json";
const QUALITY = "catalog/quality.json";
/** A score difference smaller than this is treated as noise. */
export const MIN_DELTA = 0.15;

export interface EvalPlan {
  skill: string;
  cases: string[];
  runs: number;
  /** Agent runs: cases × runs × 2 arms (with and without the Skill). Judges come on top. */
  agentRuns: number;
  maxCostUsd: number;
  model: string | null;
  /** Forced activation: both arms get "Use the <id> skill for this task." before the task text. */
  force: boolean;
}

export function planEval(library: string, skill: string, opts: { runs?: number; maxCostUsd?: number; model?: string; force?: boolean } = {}): EvalPlan {
  if (!existsSync(join(library, "skills", skill, "SKILL.md"))) throw new VeyrixError("UNKNOWN_SKILL", `보관함에 없는 Skill입니다: ${skill}`, "veyrix2 library list로 ID를 확인하세요.");
  const dir = join(library, ...CASES_DIR.split("/"), skill);
  const cases = existsSync(dir) ? readdirSync(dir).filter((c) => existsSync(join(dir, c, "case.yaml"))).sort() : [];
  if (!cases.length) throw new VeyrixError("NO_EVAL_CASES", `${skill}의 평가 사례가 없습니다`, `${CASES_DIR}/${skill}/<시나리오>/case.yaml을 먼저 만드세요 (evals/README.md 참고).`);
  for (const c of cases) {
    if (!existsSync(join(library, ...FIXTURES_DIR.split("/"), skill, c))) throw new VeyrixError("NO_FIXTURE", `시작 저장소가 없습니다: ${FIXTURES_DIR}/${skill}/${c}`, "시나리오마다 시작 저장소 폴더를 만드세요.");
  }
  const runs = opts.runs ?? 1;
  if (!Number.isInteger(runs) || runs < 1 || runs > 10) throw new VeyrixError("USAGE", "--runs는 1에서 10 사이의 정수여야 합니다", "예: --runs 2");
  const maxCostUsd = opts.maxCostUsd ?? 5;
  if (!(maxCostUsd > 0)) throw new VeyrixError("USAGE", "--max-cost-usd는 0보다 커야 합니다", "예: --max-cost-usd 5");
  return { skill, cases, runs, agentRuns: cases.length * runs * 2, maxCostUsd, model: opts.model ?? null, force: !!opts.force };
}

/** A temporary plugin that holds only this Skill (real files, no links) and its cases with a fixture scaffold. */
export function buildEvalPlugin(library: string, plan: EvalPlan): string {
  const root = mkdtempSync(join(tmpdir(), `veyrix-eval-${plan.skill}-`));
  mkdirSync(join(root, ".claude-plugin"));
  writeFileSync(join(root, ".claude-plugin", "plugin.json"), JSON.stringify({ name: `veyrix-eval-${plan.skill}`, version: "0.0.0", description: `Veyrix T2 evaluation of ${plan.skill}` }, null, 2) + "\n");
  cpSync(join(library, "skills", plan.skill), join(root, "skills", plan.skill), { recursive: true, dereference: true });
  for (const c of plan.cases) {
    const caseDir = join(root, "evals", c);
    cpSync(join(library, ...CASES_DIR.split("/"), plan.skill, c), caseDir, { recursive: true });
    if (plan.force) {
      // The prompt is a JSON-quoted YAML scalar; prefix the same sentence for both arms.
      const file = join(caseDir, "case.yaml");
      const text = readFileSync(file, "utf8");
      const forced = text.replace(/^(\s*prompt:\s*")/m, `$1Use the ${plan.skill} skill for this task. `);
      if (forced === text) throw new VeyrixError("CASE_FORMAT", `${CASES_DIR}/${plan.skill}/${c}/case.yaml에서 prompt를 찾지 못했습니다`, "prompt를 큰따옴표 문자열로 쓰세요.");
      writeFileSync(file, forced);
    }
    const fixture = join(library, ...FIXTURES_DIR.split("/"), plan.skill, c);
    // claude plugin eval runs `bash scaffold.sh` in the run's empty workspace with an isolated HOME.
    writeFileSync(join(caseDir, "scaffold.sh"), [
      "set -eu",
      `cp -R ${shellQuote(fixture)}/. .`,
      "rm -f TASK.txt",
      "git init -q",
      "git add -A",
      "git -c user.name=veyrix-eval -c user.email=eval@example.invalid commit -q -m fixture",
      "",
    ].join("\n"));
  }
  return root;
}

const shellQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

interface Run { graders: { name: string; passed: boolean; withOnly?: boolean }[]; error?: string | null; turns?: number }

/** The parts of claude plugin eval's aggregate JSON that the verdict uses. */
interface Aggregate {
  costUsd?: number;
  partial?: boolean;
  partialReason?: string;
  claudeVersion?: string;
  suite?: { modelOverride?: string };
  cases: { name: string; aggregates: { score: number; scoreWithout?: number; delta?: number }; arms: { with: Run[]; without?: Run[] } }[];
  aggregates?: { meanDelta?: number };
}

export interface EvalOutcome {
  skill: string;
  forced?: boolean;
  behavior: "IMPROVED" | "NO_CLEAR_GAIN" | "WORSE" | null;
  /** Why no verdict was recorded, when behavior is null. */
  reason: string | null;
  meanDelta: number | null;
  /** Share of with-Skill runs in which the agent actually invoked the Skill. */
  firedRate: number;
  costUsd: number;
  cases: { name: string; with: number; without: number | null; delta: number | null }[];
}

export function verdictOf(skill: string, agg: Aggregate): EvalOutcome {
  const withRuns = agg.cases.flatMap((c) => c.arms.with);
  const fired = withRuns.filter((r) => r.graders.some((g) => g.withOnly && g.name === "skill-fired" && g.passed)).length;
  const firedRate = withRuns.length ? fired / withRuns.length : 0;
  const deltas = agg.cases.map((c) => c.aggregates.delta).filter((d): d is number => typeof d === "number");
  const meanDelta = typeof agg.aggregates?.meanDelta === "number" ? agg.aggregates.meanDelta : deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : null;
  const base = {
    skill, meanDelta, firedRate, costUsd: agg.costUsd ?? 0,
    cases: agg.cases.map((c) => ({ name: c.name, with: c.aggregates.score, without: c.aggregates.scoreWithout ?? null, delta: c.aggregates.delta ?? null })),
  };
  if (agg.partial) return { ...base, behavior: null, reason: `실행이 중간에 멈췄습니다 (${agg.partialReason ?? "partial"})` };
  // A refused or crashed run still gets judged (negative rubric items can pass on an empty trace), so any
  // run error makes the comparison meaningless.
  const failed = agg.cases.flatMap((c) => [...c.arms.with, ...(c.arms.without ?? [])]).filter((r) => r.error);
  if (failed.length) return { ...base, behavior: null, reason: `실행 ${failed.length}회가 오류로 끝났습니다: ${String(failed[0]!.error).slice(0, 200)}` };
  if (meanDelta === null) return { ...base, behavior: null, reason: "Skill 없는 조건의 결과가 없습니다 (ablation이 꺼짐)" };
  if (fired === 0) return { ...base, behavior: null, reason: "Skill을 켠 실행에서 에이전트가 Skill을 한 번도 쓰지 않았습니다" };
  const behavior = meanDelta >= MIN_DELTA ? "IMPROVED" : meanDelta <= -MIN_DELTA ? "WORSE" : "NO_CLEAR_GAIN";
  return { ...base, behavior, reason: null };
}

/** Runs claude plugin eval on the temporary plugin. Progress goes to the terminal. Returns the aggregate JSON. */
export function runEval(library: string, plan: EvalPlan, claude: string[] = ["claude"]): { aggregate: Aggregate; exitCode: number } {
  const plugin = buildEvalPlugin(library, plan);
  const out = join(plugin, "result.json");
  try {
    const args = ["plugin", "eval", plugin, "--json", out, "--no-publish", "--trust-plugin", "--scaffold",
      "--allow-tools", "Bash", "Edit", "Write", "--ablation", "with-without", "--threshold", "0",
      "--runs", String(plan.runs), "--max-cost-usd", String(plan.maxCostUsd), ...(plan.model ? ["--model", plan.model] : [])];
    const r = spawnSync(claude[0]!, [...claude.slice(1), ...args], { stdio: ["ignore", "inherit", "inherit"] });
    if (r.error) throw new VeyrixError("CLAUDE_MISSING", `claude를 실행하지 못했습니다: ${r.error.message}`, "Claude Code CLI를 설치하고 로그인한 뒤 다시 시도하세요.");
    const aggregate = readJson<Aggregate>(out);
    if (!aggregate || !Array.isArray(aggregate.cases)) throw new VeyrixError("EVAL_FAILED", `claude plugin eval이 결과를 남기지 않았습니다 (종료 코드 ${r.status})`, "위 출력에서 원인을 확인하세요.");
    return { aggregate, exitCode: r.status ?? 1 };
  } finally {
    rmSync(plugin, { recursive: true, force: true });
  }
}

/** Today's date in the local time zone (the user's calendar day, not UTC). */
function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Python-compatible canonical JSON (sorted keys, two-space indent), as tools/check_catalog.py writes it. */
function canonical(value: unknown): string {
  const sort = (v: unknown): unknown => Array.isArray(v) ? v.map(sort) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sort((v as Record<string, unknown>)[k])])) : v;
  return JSON.stringify(sort(value), null, 2) + "\n";
}

/**
 * Saves the raw result and, when there is a verdict, records it in evals/results/summary.json and the
 * matching behavior fields of catalog/quality.json (what `check_catalog.py --write-quality` would compute).
 * Returns the library files written.
 */
export function recordEval(library: string, outcome: EvalOutcome, aggregate: unknown, date = localDate()): string[] {
  const evidence = `evals/results/${date}-plugin-eval-${outcome.skill}${outcome.forced ? "-forced" : ""}.json`;
  const written = [join(library, ...evidence.split("/"))];
  writeFileAtomic(written[0]!, canonical({ outcome, aggregate }));
  if (!outcome.behavior) return written;
  const summaryPath = join(library, ...SUMMARY.split("/"));
  const summary = readJson<{ schema: 1; skills: Record<string, Record<string, unknown>> }>(summaryPath) ?? { schema: 1, skills: {} };
  summary.skills[outcome.skill] = {
    behavior: outcome.behavior, evidence, method: `claude plugin eval (with/without${outcome.forced ? ", Skill named in the task" : ""})`, date,
    mean_delta: outcome.meanDelta, fired_rate: outcome.firedRate, cost_usd: outcome.costUsd,
  };
  writeFileAtomic(summaryPath, canonical(summary));
  written.push(summaryPath);
  const qualityPath = join(library, ...QUALITY.split("/"));
  const quality = readJson<{ skills?: Record<string, Record<string, unknown>> }>(qualityPath);
  const entry = quality?.skills?.[outcome.skill];
  if (quality && entry) {
    entry.behavior = outcome.behavior;
    entry.behavior_evidence = evidence;
    writeFileAtomic(qualityPath, canonical(quality));
    written.push(qualityPath);
  }
  return written;
}
