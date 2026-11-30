import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { render } from "ink-testing-library";
import { main } from "../src/cli.js";
import { readKits } from "../src/kits.js";
import { writeMachine, readMachine } from "../src/machine.js";
import { applyMigration, planMigration } from "../src/migrate.js";
import { plan } from "../src/plan.js";
import { projectFor, readSelection } from "../src/selection.js";
import { readShared } from "../src/share.js";
import { importV1Catalog, outdatedSkills, readSource, updateSkill } from "../src/source.js";
import { readState } from "../src/state.js";
import { App } from "../src/ui/App.js";
import { git, inventory, sandbox, write, type Sandbox } from "./helpers.js";

const SKILLS: Record<string, Record<string, string>> = {
  "kotlin-patterns": { "SKILL.md": "---\nname: kotlin-patterns\ndescription: Kotlin.\n---\n" },
  "edge-to-edge": { "SKILL.md": "---\nname: edge-to-edge\ndescription: Edge.\n---\n", "ref.md": "r\n" },
  "jpa-patterns": { "SKILL.md": "---\nname: jpa-patterns\ndescription: JPA.\n---\n" },
  "security-review": { "SKILL.md": "---\nname: security-review\ndescription: Security.\n---\n" },
};
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const tick = () => new Promise((r) => setTimeout(r, 40));
let sb: Sandbox;

/** Writes v1 state the way the Python v1 CLI does: copies, Claude Code links, Pi wrappers, lock and receipt. */
function makeV1(root: string, opts: { routes?: Record<string, string[]>; hosts?: string[] } = {}) {
  const skills = Object.keys(SKILLS).sort();
  const files: Record<string, string> = {};
  for (const id of skills) for (const [rel, body] of Object.entries(SKILLS[id]!)) {
    const p = `.agents/skills/${id}/${rel}`;
    write(join(root, p), body);
    files[p] = sha(body);
  }
  for (const w of ["audit", "setup", "sync"]) { const p = `.pi/prompts/veyrix-${w}.md`; const body = `v1 ${w} wrapper\n`; write(join(root, p), body); files[p] = sha(body); }
  const links: Record<string, string> = {};
  mkdirSync(join(root, ".claude/skills"), { recursive: true });
  for (const id of skills) { links[`.claude/skills/${id}`] = `../../.agents/skills/${id}`; symlinkSync(`../../.agents/skills/${id}`, join(root, `.claude/skills/${id}`), "dir"); }
  const manifest = { schema: 1, profile: "kotlin-android", addons: ["jpa", "engineering-quality"], hosts: opts.hosts ?? ["claude-code", "pi"], target: "skills-only", repository: "https://github.com/unofficialmmon/veyrix.git", accept_limitations: [] };
  write(join(root, "veyrix.yml"), JSON.stringify(manifest, null, 2) + "\n");
  const lock = JSON.stringify({ schema: 2, commit: "9402904a".padEnd(40, "0"), skills, files, links, manifest, routes: {}, definitions: [], limitations: [], repository: manifest.repository, catalog_sha256: "x" }, null, 2) + "\n";
  write(join(root, "veyrix.lock.json"), lock);
  write(join(root, ".agents/veyrix/managed.json"), JSON.stringify({ schema: 2, lock_sha256: sha(lock), files, links, routes: opts.routes ?? {} }, null, 2) + "\n");
}

beforeEach(() => {
  sb = sandbox(SKILLS);
  write(join(sb.library, "kits", "kotlin-android.json"), JSON.stringify({ schema: 1, id: "kotlin-android", title: "K", skills: ["edge-to-edge", "kotlin-patterns"], match: [{ file: ["build.gradle.kts"] }], source: "profiles/kotlin-android.json" }));
  write(join(sb.library, "kits", "jpa.json"), JSON.stringify({ schema: 1, id: "jpa", title: "J", skills: ["jpa-patterns"], match: [{ file: ["pom.xml"] }], source: "addons/jpa.json" }));
  write(join(sb.library, "kits", "quality.json"), JSON.stringify({ schema: 1, id: "quality", title: "Q", skills: ["security-review", "regression-proof"], match: [{ file: ["x"] }], source: "addons/engineering-quality.json" }));
  writeMachine({ agents: ["claude", "codex", "pi"], mode: "work", library: sb.library });
  makeV1(sb.project);
});
afterEach(() => sb.cleanup());

const project = () => projectFor(sb.project);

describe("planMigration", () => {
  it("reproduces the v1 Skill set exactly with kits only where all their Skills were selected", () => {
    const mp = planMigration(readMachine()!, project(), readKits(sb.library));
    assert.deepEqual(mp.selection.kits, ["jpa", "kotlin-android"]);
    assert.deepEqual(mp.selection.skills, ["security-review"], "quality kit has a Skill v1 did not select, so it is not used");
    assert.deepEqual(mp.selection.agentsOff, ["codex"], "v1 served Claude Code and Pi");
    assert.equal(Object.keys(mp.owned.files).length, 5);
    assert.equal(Object.keys(mp.owned.links).length, 4);
    assert.deepEqual(mp.retire, [".agents/veyrix/managed.json", ".pi/prompts/veyrix-audit.md", ".pi/prompts/veyrix-setup.md", ".pi/prompts/veyrix-sync.md", "veyrix.lock.json", "veyrix.yml"]);
    assert.equal(mp.share, false, "nothing committed");
  });

  it("defaults to share mode when v1 Skill files are committed", () => {
    git(sb.project, "add", ".agents/skills");
    git(sb.project, "commit", "-q", "-m", "v1 skills");
    assert.equal(planMigration(readMachine()!, project(), readKits(sb.library)).share, true);
  });

  it("refuses a tampered v1 lock and OMO routes", () => {
    write(join(sb.project, "veyrix.lock.json"), readFileSync(join(sb.project, "veyrix.lock.json"), "utf8").replace("kotlin-patterns", "kotlin-patternz"));
    assert.throws(() => planMigration(readMachine()!, project(), readKits(sb.library)), /veyrix\.lock\.json이 Veyrix v1 밖에서 바뀌었습니다/);
    sb.cleanup(); sb = sandbox(SKILLS); writeMachine({ agents: ["claude"], mode: "work", library: sb.library });
    makeV1(sb.project, { routes: { fixer: ["kotlin-patterns"] } });
    assert.throws(() => planMigration(readMachine()!, project(), []), /OpenCode\/OMO/);
  });
});

describe("applyMigration", () => {
  it("takes over unchanged files, keeps Skill bytes, retires v1 files after a backup, and leaves nothing to apply", () => {
    const before = inventory(sb.project);
    const m = readMachine()!;
    const mp = planMigration(m, project(), readKits(sb.library));
    const r = applyMigration(m, project(), mp);
    const after = inventory(sb.project);
    for (const [p, v] of Object.entries(before)) if (p.startsWith(".agents/skills/") || p.startsWith(".claude/skills/")) assert.equal(after[p], v, p);
    for (const p of mp.retire) assert.equal(existsSync(join(sb.project, p)), false, p);
    assert.equal(existsSync(join(sb.project, ".pi")), false, "empty .pi folder pruned");
    assert.ok(existsSync(join(r.backup, "veyrix.lock.json")) && existsSync(join(r.backup, ".pi/prompts/veyrix-sync.md")));
    assert.deepEqual(readSelection(sb.library, project().key)!.skills, ["security-review"]);
    const st = readState(sb.project)!;
    assert.deepEqual(st.skills, Object.keys(SKILLS).sort());
    const p = plan({ root: sb.project, library: sb.library, skills: Object.keys(SKILLS), agents: ["claude", "pi"], mode: "work", linkMode: "symlink" });
    assert.deepEqual(p.ops, [], "no file changes needed");
    assert.deepEqual(p.conflicts, []);
  });

  it("does not take over a file edited since v1 wrote it; a work PC then stops", () => {
    write(join(sb.project, ".agents/skills/jpa-patterns/SKILL.md"), "edited by hand\n");
    const m = readMachine()!;
    const mp = planMigration(m, project(), readKits(sb.library));
    assert.deepEqual(mp.changed, [".agents/skills/jpa-patterns/SKILL.md"]);
    applyMigration(m, project(), mp);
    const p = plan({ root: sb.project, library: sb.library, skills: Object.keys(SKILLS), agents: ["claude", "pi"], mode: "work", linkMode: "symlink" });
    assert.equal(p.blocked, true);
    assert.equal(readFileSync(join(sb.project, ".agents/skills/jpa-patterns/SKILL.md"), "utf8"), "edited by hand\n");
  });
});

describe("migrate command", () => {
  it("previews, migrates with --yes, and refuses a second time", () => {
    const run = (...a: string[]) => { const out: string[] = []; const code = main([...a, "--project", sb.project], (s) => out.push(s)); return { code, text: out.join("\n") }; };
    const preview = run("migrate");
    assert.equal(preview.code, 0);
    assert.match(preview.text, /키트 \[jpa, kotlin-android\] \+ 개별 1개/);
    assert.ok(existsSync(join(sb.project, "veyrix.yml")), "preview writes nothing");
    const done = run("migrate", "--share", "--yes");
    assert.equal(done.code, 0, done.text);
    assert.match(done.text, /이관했습니다\./);
    assert.deepEqual(readShared(sb.project)?.kits, ["jpa", "kotlin-android"]);
    assert.equal(readState(sb.project)!.shared, true);
    assert.equal(run("migrate").code, 2);
  });
});

describe("migrate on screen", () => {
  it("shows the v1 notice, opens the migration with m, and keeps the Skill files", async () => {
    writeMachine({ agents: ["claude", "pi"], mode: "personal", library: sb.library });
    const before = inventory(join(sb.project, ".agents", "skills"));
    const app = render(<App cwd={sb.project} />);
    const press = async (...k: string[]) => { for (const x of k) { app.stdin.write(x); await tick(); } };
    assert.match(app.lastFrame() ?? "", /v1으로 관리하던 프로젝트/);
    assert.match(app.lastFrame() ?? "", /\[x\] kotlin-android/);
    await press("m");
    assert.match(app.lastFrame() ?? "", /v1에서 이관/);
    await press("\r");
    assert.match(app.lastFrame() ?? "", /이관했습니다/);
    assert.doesNotMatch(app.lastFrame() ?? "", /v1으로 관리하던/);
    assert.deepEqual(inventory(join(sb.project, ".agents", "skills")), before);
    app.unmount();
  });
});

describe("v1 errors on screen", () => {
  it("explains why a v1 project cannot be migrated", async () => {
    write(join(sb.project, "veyrix.lock.json"), readFileSync(join(sb.project, "veyrix.lock.json"), "utf8").replace("kotlin-patterns", "kotlin-patternz"));
    const app = render(<App cwd={sb.project} />);
    await tick();
    assert.match(app.lastFrame() ?? "", /v1 이관 불가: veyrix\.lock\.json이 Veyrix v1 밖에서 바뀌었습니다/);
    app.unmount();
  });
});

describe("v1 catalog import", () => {
  it("marks preserved upstream snapshots updatable and wrapped ones not", () => {
    write(join(sb.library, "catalog", "additions.json"), JSON.stringify({ skills: {
      "kotlin-patterns": { intake: { kind: "preserved" }, upstream: { source: "https://github.com/o/r", revision: "a".repeat(40), upstreamPath: "skills/kotlin-patterns", license: "MIT" } },
      "edge-to-edge": { intake: { kind: "wrapped" }, upstream: { source: "https://github.com/o/r", revision: "b".repeat(40), upstreamPath: "skills/edge" } },
    } }));
    write(join(sb.library, "catalog", "skills.json"), JSON.stringify({ skills: {
      "jpa-patterns": { upstream: { source: "https://github.com/x/y", sourceType: "external-adapted", revision: "c".repeat(40), upstreamPath: "jpa/SKILL.md" } },
      "security-review": { upstream: { source: "https://github.com/z/w", sourceType: "external", revision: "d".repeat(40), upstreamPath: "SKILL.md" } },
    } }));
    const r = importV1Catalog(sb.library);
    assert.deepEqual(r.written, ["edge-to-edge", "jpa-patterns", "kotlin-patterns", "security-review"]);
    assert.equal(r.updatable, 1);
    assert.equal(readSource(sb.library, "security-review")!.updatable, false, "v1 took only SKILL.md from the repository root");
    assert.equal(readSource(sb.library, "security-review")!.origin, "v1-catalog:single-file");
    assert.equal(readSource(sb.library, "kotlin-patterns")!.path, "skills/kotlin-patterns");
    assert.equal(readSource(sb.library, "jpa-patterns")!.path, "jpa");
    assert.throws(() => updateSkill(sb.library, "edge-to-edge"), /Veyrix가 감싸거나 고친 Skill입니다: edge-to-edge/);
    const out = outdatedSkills(sb.library).find((o) => o.id === "edge-to-edge")!;
    assert.match(out.error ?? "", /업데이트 불가/);
    assert.deepEqual(importV1Catalog(sb.library).written, [], "existing records are kept");
    assert.ok(readdirSync(join(sb.library, "sources")).length === 4);
  });
});
