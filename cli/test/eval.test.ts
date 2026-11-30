import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { listSkills } from "../src/catalog.js";
import { buildEvalPlugin, planEval, recordEval, runEval, verdictOf } from "../src/evalrun.js";
import { sandbox, write, type Sandbox } from "./helpers.js";

let sb: Sandbox;
const CASE = "schema_version: \"1.1\"\nname: demo-s1\ncontext:\n  scaffold_script: scaffold.sh\nexecution:\n  prompt: \"Fix it.\"\ngraders:\n  - name: skill-fired\n    type: tool_used\n    tool: Skill\n";
beforeEach(() => {
  sb = sandbox({ demo: { "SKILL.md": "---\nname: demo\ndescription: Demo.\n---\n" } });
  write(join(sb.library, "evals", "cases", "demo", "S1", "case.yaml"), CASE);
  write(join(sb.library, "evals", "fixtures", "demo", "S1", "app.py"), "print('hi')\n");
  write(join(sb.library, "evals", "results", "summary.json"), JSON.stringify({ schema: 1, skills: {} }));
  write(join(sb.library, "catalog", "quality.json"), JSON.stringify({ schema: 1, skills: { demo: { static: "PASS", warnings: [] } } }));
});
afterEach(() => sb.cleanup());

/** A run result shaped like claude plugin eval's aggregate JSON. */
function aggregate(withScore: number, withoutScore: number, fired: boolean, extra: Record<string, unknown> = {}) {
  return {
    costUsd: 1.25, ...extra,
    cases: [{ name: "demo-s1", aggregates: { score: withScore, scoreWithout: withoutScore, delta: withScore - withoutScore },
      arms: { with: [{ graders: [{ name: "skill-fired", passed: fired, withOnly: true }, { name: "rubric-1", passed: true }] }], without: [{ graders: [] as { name: string; passed: boolean }[] }] } }],
    aggregates: { meanDelta: withScore - withoutScore },
  };
}

describe("veyrix2 eval", () => {
  it("plans cases × runs × 2 arms and refuses a Skill without cases or fixtures", () => {
    const p = planEval(sb.library, "demo", { runs: 2 });
    assert.deepEqual([p.cases, p.agentRuns, p.maxCostUsd], [["S1"], 4, 5]);
    write(join(sb.library, "skills", "bare", "SKILL.md"), "---\nname: bare\ndescription: d\n---\n");
    assert.throws(() => planEval(sb.library, "bare"), /평가 사례가 없습니다/);
    write(join(sb.library, "evals", "cases", "demo", "S2", "case.yaml"), CASE);
    assert.throws(() => planEval(sb.library, "demo"), /시작 저장소가 없습니다/);
  });

  it("--force names the Skill in both arms' task text and records a separate result", () => {
    const p = planEval(sb.library, "demo", { force: true });
    const root = buildEvalPlugin(sb.library, p);
    try {
      assert.match(readFileSync(join(root, "evals", "S1", "case.yaml"), "utf8"), /prompt: "Use the demo skill for this task\. Fix it\."/);
    } finally { rmSync(root, { recursive: true, force: true }); }
    const written = recordEval(sb.library, { ...verdictOf("demo", aggregate(0.9, 0.5, true)), forced: true }, {}, "2026-12-01");
    assert.match(written[0]!, /2026-12-01-plugin-eval-demo-forced\.json$/);
    const summary = JSON.parse(readFileSync(join(sb.library, "evals", "results", "summary.json"), "utf8"));
    assert.match(summary.skills.demo.method, /Skill named in the task/);
  });

  it("shows the verdict of a registered Skill (no quality.json entry) from summary.json", () => {
    write(join(sb.library, "skills", "fresh", "SKILL.md"), "---\nname: fresh\ndescription: New.\n---\n");
    recordEval(sb.library, { ...verdictOf("fresh", aggregate(0.9, 0.5, true)), skill: "fresh" }, {}, "2026-12-01");
    assert.equal(listSkills(sb.library).find((s) => s.id === "fresh")?.evidence, "IMPROVED");
  });

  it("decides the verdict from the with/without difference, and records none when the Skill never fired or the run stopped", () => {
    assert.equal(verdictOf("demo", aggregate(0.9, 0.5, true)).behavior, "IMPROVED");
    assert.equal(verdictOf("demo", aggregate(0.6, 0.55, true)).behavior, "NO_CLEAR_GAIN");
    assert.equal(verdictOf("demo", aggregate(0.3, 0.8, true)).behavior, "WORSE");
    const notFired = verdictOf("demo", aggregate(0.9, 0.5, false));
    assert.equal(notFired.behavior, null);
    assert.match(notFired.reason!, /한 번도 쓰지 않았습니다/);
    assert.equal(verdictOf("demo", aggregate(0.9, 0.5, true, { partial: true, partialReason: "cost_ceiling" })).behavior, null);
    const refused = aggregate(0.9, 0.5, true);
    (refused.cases[0]!.arms.without[0] as Record<string, unknown>).error = "exit 1: Sandbox required but unavailable";
    const r = verdictOf("demo", refused);
    assert.equal(r.behavior, null);
    assert.match(r.reason!, /실행 1회가 오류로 끝났습니다: exit 1: Sandbox required/);
  });

  it("runs claude plugin eval on a temporary plugin with the fixture scaffold, then records summary and quality", () => {
    const fake = join(sb.base, "fake-claude.mjs");
    write(fake, `import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
const a = process.argv.slice(2);
const plugin = a[2];
const seen = {
  args: a,
  manifest: JSON.parse(readFileSync(join(plugin, ".claude-plugin", "plugin.json"), "utf8")).name,
  skill: existsSync(join(plugin, "skills", "demo", "SKILL.md")),
  caseFile: existsSync(join(plugin, "evals", "S1", "case.yaml")),
  scaffold: readFileSync(join(plugin, "evals", "S1", "scaffold.sh"), "utf8"),
};
writeFileSync(process.env.SEEN_FILE, JSON.stringify(seen));
writeFileSync(a[a.indexOf("--json") + 1], JSON.stringify(${JSON.stringify(aggregate(0.9, 0.5, true))}));
`);
    process.env.SEEN_FILE = join(sb.base, "seen.json");
    const p = planEval(sb.library, "demo", { runs: 1, maxCostUsd: 3 });
    const { aggregate: agg } = runEval(sb.library, p, [process.execPath, fake]);
    const seen = JSON.parse(readFileSync(process.env.SEEN_FILE, "utf8"));
    delete process.env.SEEN_FILE;
    assert.deepEqual(seen.args.slice(0, 2), ["plugin", "eval"]);
    for (const flag of ["--no-publish", "--trust-plugin", "--scaffold", "with-without"]) assert.ok(seen.args.includes(flag), flag);
    assert.equal(seen.args[seen.args.indexOf("--max-cost-usd") + 1], "3");
    assert.deepEqual([seen.manifest, seen.skill, seen.caseFile], ["veyrix-eval-demo", true, true]);
    assert.match(seen.scaffold, /cp -R '.*evals[\\/]fixtures[\\/]demo[\\/]S1'\/\. \./);
    assert.equal(existsSync(seen.args[2]), false, "temporary plugin removed");

    const written = recordEval(sb.library, verdictOf("demo", agg), agg, "2026-12-01");
    assert.equal(written.length, 3);
    const summary = JSON.parse(readFileSync(join(sb.library, "evals", "results", "summary.json"), "utf8"));
    assert.equal(summary.skills.demo.behavior, "IMPROVED");
    assert.equal(summary.skills.demo.evidence, "evals/results/2026-12-01-plugin-eval-demo.json");
    const quality = readFileSync(join(sb.library, "catalog", "quality.json"), "utf8");
    assert.deepEqual(JSON.parse(quality).skills.demo, { behavior: "IMPROVED", behavior_evidence: "evals/results/2026-12-01-plugin-eval-demo.json", static: "PASS", warnings: [] });
    assert.ok(quality.indexOf('"behavior"') < quality.indexOf('"static"'), "keys sorted like check_catalog.py");
  });
});
