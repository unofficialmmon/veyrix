import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readlinkSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { apply, undo } from "../src/apply.js";
import { BEGIN } from "../src/exclude.js";
import { plan, type PlanInput } from "../src/plan.js";
import { readState } from "../src/state.js";
import { git, inventory, sandbox, write, type Sandbox } from "./helpers.js";

/** Link target with "/" separators (Windows stores "..\\x"). */
const target = (p: string) => readlinkSync(p).replace(/\\/g, "/");

const SKILLS = {
  "spring-boot": { "SKILL.md": "---\nname: spring-boot\ndescription: Spring Boot guidance.\n---\nBody\n", "references/web.md": "web notes\n" },
  "java-style": { "SKILL.md": "---\nname: java-style\ndescription: Java style.\n---\nStyle\n" },
};

let sb: Sandbox;
const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  root: sb.project, library: sb.library, skills: ["spring-boot", "java-style"], agents: ["claude", "codex"],
  mode: "work", linkMode: "symlink", ...over,
});
const excludeText = () => readFileSync(join(sb.project, ".git", "info", "exclude"), "utf8");

beforeEach(() => { sb = sandbox(SKILLS); });
afterEach(() => sb.cleanup());

describe("apply", () => {
  it("deploys exact bytes, links Claude Code, hides files from Git and records ownership", () => {
    const before = inventory(sb.project);
    const r = apply(plan(input()));
    assert.equal(r.applied, true);
    const after = inventory(sb.project);
    assert.equal(after[".agents/skills/spring-boot/SKILL.md"], SKILLS["spring-boot"]["SKILL.md"]);
    assert.equal(after[".agents/skills/spring-boot/references/web.md"], "web notes\n");
    assert.equal(target(join(sb.project, ".claude/skills/spring-boot")), "../../.agents/skills/spring-boot");
    assert.equal(readFileSync(join(sb.project, ".claude/skills/spring-boot/SKILL.md"), "utf8"), SKILLS["spring-boot"]["SKILL.md"]);
    assert.equal(existsSync(join(sb.project, ".zcode")), false, "ZCode was not selected");
    for (const k of ["AGENTS.md", "CLAUDE.md"]) assert.equal(after[k], before[k], `${k} unchanged`);
    assert.match(excludeText(), new RegExp(BEGIN.replace(/[()]/g, "\\$&")));
    assert.equal(git(sb.project, "status", "--porcelain", "--untracked-files=all").split("\n").filter((l) => l.includes(".agents") || l.includes(".claude/skills") || l.includes(".veyrix")).length, 0, "Veyrix files are invisible to Git");
    const st = readState(sb.project)!;
    assert.deepEqual(st.skills, ["java-style", "spring-boot"]);
    assert.deepEqual(Object.keys(st.links).sort(), [".claude/skills/java-style", ".claude/skills/spring-boot"]);
  });

  it("is a no-op the second time", () => {
    apply(plan(input()));
    const after = inventory(sb.project);
    const p = plan(input());
    assert.equal(p.noop, true);
    assert.equal(apply(p).applied, false);
    assert.deepEqual(inventory(sb.project), after);
  });

  it("removes a deselected Skill, its link, its folder and its exclude line", () => {
    apply(plan(input()));
    apply(plan(input({ skills: ["spring-boot"] })));
    assert.equal(existsSync(join(sb.project, ".agents/skills/java-style")), false);
    assert.equal(existsSync(join(sb.project, ".claude/skills/java-style")), false);
    assert.doesNotMatch(excludeText(), /java-style/);
    assert.ok(existsSync(join(sb.project, ".agents/skills/spring-boot/SKILL.md")));
  });

  it("removing everything leaves only the user's files and an empty exclude block", () => {
    const before = inventory(sb.project);
    const exBefore = excludeText();
    apply(plan(input()));
    apply(plan(input({ skills: [] })));
    assert.deepEqual(inventory(sb.project), before);
    assert.equal(excludeText(), exBefore);
  });

  it("leaves a user's .claude folder in place when its own links go away", () => {
    write(join(sb.project, ".claude/settings.json"), "{}\n");
    apply(plan(input()));
    apply(plan(input({ skills: [] })));
    assert.deepEqual(readdirSync(join(sb.project, ".claude")), ["settings.json"]);
  });

  it("keeps user lines in .git/info/exclude", () => {
    write(join(sb.project, ".git/info/exclude"), "# mine\n*.local\n");
    apply(plan(input()));
    assert.ok(excludeText().startsWith("# mine\n*.local\n"));
    apply(plan(input({ skills: [] })));
    assert.equal(excludeText(), "# mine\n*.local\n");
  });
});

describe("protection level", () => {
  it("work PC: a user-made Skill with the same name blocks everything and writes nothing", () => {
    write(join(sb.project, ".agents/skills/java-style/SKILL.md"), "my own java-style\n");
    const before = inventory(sb.project);
    const p = plan(input());
    assert.equal(p.blocked, true);
    assert.deepEqual(p.conflicts.map((c) => [c.path, c.reason]), [[".agents/skills/java-style", "unowned"]]);
    assert.throws(() => apply(p), /충돌/);
    assert.deepEqual(inventory(sb.project), before);
  });

  it("personal PC: backs up the user-made Skill, overwrites it, and undo restores it", () => {
    write(join(sb.project, ".agents/skills/java-style/SKILL.md"), "my own java-style\n");
    write(join(sb.project, ".agents/skills/java-style/notes.md"), "extra\n");
    const before = inventory(sb.project);
    const p = plan(input({ mode: "personal" }));
    assert.equal(p.blocked, false);
    apply(p);
    assert.equal(readFileSync(join(sb.project, ".agents/skills/java-style/SKILL.md"), "utf8"), SKILLS["java-style"]["SKILL.md"]);
    assert.equal(existsSync(join(sb.project, ".agents/skills/java-style/notes.md")), false);
    assert.equal(undo(sb.project).undone, true);
    assert.deepEqual(inventory(sb.project), before);
  });

  it("work PC: an owned file edited by hand blocks; personal PC overwrites it", () => {
    apply(plan(input()));
    write(join(sb.project, ".agents/skills/spring-boot/SKILL.md"), "edited by hand\n");
    const p = plan(input());
    assert.deepEqual(p.conflicts.map((c) => [c.path, c.reason, c.resolution]), [[".agents/skills/spring-boot/SKILL.md", "modified", "blocked"]]);
    const fixed = plan(input({ mode: "personal" }));
    apply(fixed);
    assert.equal(readFileSync(join(sb.project, ".agents/skills/spring-boot/SKILL.md"), "utf8"), SKILLS["spring-boot"]["SKILL.md"]);
  });

  it("work PC: a user file inside a managed folder blocks removal of that Skill", () => {
    apply(plan(input()));
    write(join(sb.project, ".agents/skills/java-style/mine.md"), "keep me\n");
    const p = plan(input({ skills: ["spring-boot"] }));
    assert.equal(p.blocked, true);
    assert.deepEqual(p.conflicts.map((c) => c.path), [".agents/skills/java-style/mine.md"]);
  });

  it("work PC: a user-made folder where a Claude Code link goes blocks", () => {
    write(join(sb.project, ".claude/skills/spring-boot/SKILL.md"), "mine\n");
    const p = plan(input());
    assert.deepEqual(p.conflicts.map((c) => [c.path, c.reason]), [[".claude/skills/spring-boot", "unowned"]]);
  });
});

describe("agents and link modes", () => {
  it("ZCode gets no link (it reads .agents/skills), and an owned link from an earlier version is removed", () => {
    apply(plan(input({ agents: ["claude", "zcode"] })));
    assert.equal(existsSync(join(sb.project, ".zcode")), false, "no duplicate .zcode/skills entry");
    // A link an earlier Veyrix wrote and recorded as its own.
    symlinkSync("../../.agents/skills/java-style", join(sb.project, ".agents", "..", ".zcode-tmp"), "dir");
    mkdirSync(join(sb.project, ".zcode", "skills"), { recursive: true });
    renameSync(join(sb.project, ".zcode-tmp"), join(sb.project, ".zcode", "skills", "java-style"));
    const st = readState(sb.project)!;
    writeFileSync(join(sb.project, ".veyrix", "state.json"), JSON.stringify({ ...st, links: { ...st.links, ".zcode/skills/java-style": "../../.agents/skills/java-style" } }));
    const p = plan(input({ agents: ["claude", "zcode"] }));
    assert.deepEqual(p.ops.map((o) => [o.kind, o.path]), [["unlink", ".zcode/skills/java-style"]]);
    apply(p);
    assert.equal(existsSync(join(sb.project, ".zcode")), false);
    apply(plan(input({ agents: ["codex"] })));
    // Links go away, and so do folders left empty; Codex still reads .agents/skills.
    assert.equal(existsSync(join(sb.project, ".claude")), false);
    assert.equal(existsSync(join(sb.project, ".zcode")), false);
    assert.ok(existsSync(join(sb.project, ".agents/skills/java-style/SKILL.md")), "Codex reads .agents/skills directly");
  });

  it("junction mode on Windows links with absolute targets and stays a no-op", { skip: process.platform !== "win32" }, () => {
    apply(plan(input({ linkMode: "junction" })));
    const link = join(sb.project, ".claude/skills/spring-boot");
    assert.equal(readFileSync(join(link, "SKILL.md"), "utf8"), SKILLS["spring-boot"]["SKILL.md"]);
    assert.equal(plan(input({ linkMode: "junction" })).noop, true);
    apply(plan(input({ linkMode: "junction", skills: ["java-style"] })));
    assert.equal(existsSync(link), false);
    assert.equal(undo(sb.project).undone, true);
    assert.equal(readFileSync(join(link, "SKILL.md"), "utf8"), SKILLS["spring-boot"]["SKILL.md"]);
  });

  it("copy mode writes owned copies instead of links, and switching back replaces them", () => {
    apply(plan(input({ linkMode: "copy" })));
    assert.equal(readFileSync(join(sb.project, ".claude/skills/spring-boot/references/web.md"), "utf8"), "web notes\n");
    assert.match(excludeText(), /\/\.claude\/skills\/spring-boot/);
    apply(plan(input({ linkMode: "symlink" })));
    assert.equal(target(join(sb.project, ".claude/skills/spring-boot")), "../../.agents/skills/spring-boot");
    apply(plan(input({ linkMode: "copy" })));
    assert.equal(readFileSync(join(sb.project, ".claude/skills/spring-boot/SKILL.md"), "utf8"), SKILLS["spring-boot"]["SKILL.md"]);
    assert.equal(readFileSync(join(sb.project, ".agents/skills/spring-boot/SKILL.md"), "utf8"), SKILLS["spring-boot"]["SKILL.md"], "copies did not write through the old link");
  });
});

describe("undo", () => {
  it("reverses a removal", () => {
    apply(plan(input()));
    const full = inventory(sb.project);
    apply(plan(input({ skills: ["spring-boot"] })));
    assert.equal(undo(sb.project).undone, true);
    assert.deepEqual(inventory(sb.project), full);
  });

  it("refuses when the project changed after the last apply", () => {
    apply(plan(input()));
    apply(plan(input({ skills: ["spring-boot"] })));
    write(join(sb.project, ".veyrix/state.json"), readFileSync(join(sb.project, ".veyrix/state.json"), "utf8").replace('"work"', '"personal"'));
    assert.throws(() => undo(sb.project), /마지막 적용 뒤에 프로젝트가 바뀌었습니다/);
  });

  it("refuses and deletes nothing when a deployed file was edited after the apply", () => {
    apply(plan(input()));
    const edited = join(sb.project, ".agents/skills/spring-boot/SKILL.md");
    write(edited, "user edit\n");
    const before = inventory(sb.project);
    assert.throws(() => undo(sb.project), (e: Error & { code?: string }) => e.code === "UNDO_STALE" && /\.agents\/skills\/spring-boot\/SKILL\.md/.test(e.message));
    assert.deepEqual(inventory(sb.project), before, "nothing changed");
  });

  it("refuses when an owned link was replaced after the apply", () => {
    apply(plan(input()));
    const link = join(sb.project, ".claude/skills/java-style");
    rmSync(link);
    write(join(link, "SKILL.md"), "my own copy\n");
    assert.throws(() => undo(sb.project), (e: Error & { code?: string }) => e.code === "UNDO_STALE" && /\.claude\/skills\/java-style/.test(e.message));
    assert.equal(readFileSync(join(link, "SKILL.md"), "utf8"), "my own copy\n");
  });

  it("restores only the Veyrix block of .git/info/exclude and keeps lines the user added since", () => {
    apply(plan(input()));
    write(join(sb.project, ".git", "info", "exclude"), excludeText() + "/my-local-secret.env\n");
    assert.equal(undo(sb.project).undone, true);
    assert.match(excludeText(), /^\/my-local-secret\.env$/m);
    assert.equal(excludeText().includes(BEGIN), false);
  });

  it("keeps backups under VEYRIX_HOME, not in the project", () => {
    write(join(sb.project, ".agents/skills/java-style/SKILL.md"), "mine\n");
    apply(plan(input({ mode: "personal" })));
    const backups = join(sb.home, ".veyrix", "backups");
    assert.equal(readdirSync(backups).length, 1);
  });
});

describe("required companions", () => {
  it("deploys a Skill's required companion and says so", () => {
    write(join(sb.library, "skills", "lens", "SKILL.md"), "---\nname: lens\ndescription: A lens.\n---\n");
    write(join(sb.library, "catalog", "additions.json"), JSON.stringify({ skills: { lens: { required_skills: ["java-style"] } } }));
    const p = plan(input({ skills: ["lens"] }));
    assert.deepEqual(p.next!.skills, ["java-style", "lens"]);
    assert.match(p.notes.join(" "), /함께 필요한 Skill을 추가했습니다: java-style/);
  });
});

describe("input errors", () => {
  it("rejects a Skill missing from the library before writing anything", () => {
    const before = inventory(sb.project);
    assert.throws(() => plan(input({ skills: ["nope"] })), /보관함에 없는 Skill입니다: nope/);
    assert.throws(() => plan(input({ skills: ["../etc"] })), /올바르지 않은 Skill ID/);
    assert.deepEqual(inventory(sb.project), before);
  });
});
