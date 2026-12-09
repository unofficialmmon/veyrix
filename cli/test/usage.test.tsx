import assert from "node:assert/strict";
import { realpathSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { render } from "ink-testing-library";
import { main } from "../src/cli.js";
import { readMachine, writeMachine } from "../src/machine.js";
import { scorecard } from "../src/scorecard.js";
import { projectFor, writeSelection } from "../src/selection.js";
import { App } from "../src/ui/App.js";
import { callsFor, encodeProjectDir, skillUsage } from "../src/usage.js";
import { git, sandbox, write, type Sandbox } from "./helpers.js";

const SKILLS = {
  "java-style": { "SKILL.md": "---\nname: java-style\ndescription: Java style rules.\n---\n" },
  "spring-boot": { "SKILL.md": "---\nname: spring-boot\ndescription: Spring Boot.\n---\n" },
};
let sb: Sandbox;
const now = Date.parse("2026-11-30T12:00:00Z");
const recent = "2026-11-25T10:00:00.000Z";

function call(skill: string, cwd: string, timestamp = recent): string {
  return JSON.stringify({ type: "assistant", timestamp, cwd, message: { content: [{ type: "tool_use", name: "Skill", input: { skill } }] } });
}
function session(folder: string, name: string, lines: string[]) {
  write(join(sb.home, ".claude", "projects", folder, `${name}.jsonl`), lines.join("\n") + "\n");
}

beforeEach(() => {
  sb = sandbox(SKILLS);
  writeMachine({ agents: ["claude"], mode: "personal", library: sb.library });
  writeSelection(sb.library, { key: projectFor(sb.project).key, kits: [], skills: ["java-style", "spring-boot"], agentsOff: [] });
  write(join(sb.library, "catalog", "quality.json"), JSON.stringify({ skills: { "java-style": { static: "PASS", behavior: "NO_CLEAR_GAIN", warnings: [] } } }));
  const enc = encodeProjectDir(sb.project);
  session(enc, "a", [call("java-style", sb.project), call("superpowers:systematic-debugging", sb.project), call("java-style", sb.project, "2026-09-01T00:00:00.000Z")]);
  session(`${enc}-web`, "b", [call("java-style", join(sb.project, "web"))]);
  session(`${enc}-other`, "c", [call("spring-boot", `${sb.project}-other`)]);
});
afterEach(() => sb.cleanup());

describe("skillUsage", () => {
  it("counts calls in the project and its subfolders within the period only", () => {
    const u = skillUsage(sb.project, 30, now);
    assert.equal(u.sessions, 2);
    assert.deepEqual(u.calls, { "java-style": 2, "superpowers:systematic-debugging": 1 });
    assert.equal(callsFor(u, "systematic-debugging"), 1, "plugin prefix maps to the Skill ID");
    assert.equal(callsFor(u, "spring-boot"), 0, "a sibling folder with a similar name is not this project");
  });

  it("matches the project through a symlinked path as well", { skip: process.platform === "win32" ? "symlink setup differs on Windows" : false }, () => {
    const link = join(sb.base, "linked-project");
    symlinkSync(sb.project, link, "dir");
    session(encodeProjectDir(link), "d", [call("spring-boot", link)]);
    session(`${encodeProjectDir(link)}-gone`, "e", [call("spring-boot", join(link, "gone", "deeper"))]);
    assert.equal(callsFor(skillUsage(sb.project, 30, now), "spring-boot"), 2, "a deleted subfolder under the link still counts");
  });

  it("counts sessions from this repository's linked worktrees but not from other repositories", () => {
    const before = process.env.CLAUDE_CONFIG_DIR;
    process.env.CLAUDE_CONFIG_DIR = join(sb.home, ".claude");
    try {
      const commit = (dir: string) => git(dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "--allow-empty", "-m", "init");
      commit(sb.project);
      // Worktree tools such as Orca put worktrees in a folder of their own, not under the project.
      const wt = join(sb.base, "orca", "workspaces", "fix-login");
      git(sb.project, "worktree", "add", "-q", "-b", "fix-login", wt);
      session(encodeProjectDir(wt), "w", [call("spring-boot", wt)]);
      session(`${encodeProjectDir(wt)}-api`, "w2", [call("spring-boot", join(wt, "api"))]);
      // Another repository with its own worktree: never counted.
      const other = join(sb.base, "elsewhere");
      git(sb.base, "init", "-q", other);
      commit(other);
      const otherWt = join(sb.base, "orca", "workspaces", "other-task");
      git(other, "worktree", "add", "-q", "-b", "other-task", otherWt);
      session(encodeProjectDir(other), "x", [call("spring-boot", other)]);
      session(encodeProjectDir(otherWt), "y", [call("spring-boot", otherWt)]);

      const fromMain = skillUsage(sb.project, 30, now);
      assert.equal(fromMain.sessions, 4, "2 main-folder sessions + 2 worktree sessions");
      assert.equal(callsFor(fromMain, "spring-boot"), 2);
      assert.deepEqual(fromMain.worktrees.map((p) => realpathSync.native(p)), [sb.project, wt].map((p) => realpathSync.native(p)));
      const fromWorktree = skillUsage(wt, 30, now);
      assert.equal(fromWorktree.sessions, 4, "the same count from inside the worktree");
      assert.equal(callsFor(fromWorktree, "java-style"), 2);

      const text: string[] = [];
      assert.equal(main(["usage", "--days", "3650", "--project", wt], (x) => text.push(x)), 0);
      assert.match(text.join("\n"), /워크트리 1곳에서 시작한 세션도 셉니다\. 이미 지운 워크트리의 세션은 셀 수 없습니다/);

      // Known limit: Git no longer lists a removed worktree, so its sessions drop out.
      git(sb.project, "worktree", "remove", wt);
      assert.equal(callsFor(skillUsage(sb.project, 30, now), "spring-boot"), 0);
    } finally {
      if (before === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = before;
    }
  });

  it("returns nothing when there are no transcripts", () => {
    sb.cleanup(); sb = sandbox(SKILLS);
    assert.deepEqual(skillUsage(sb.project, 30, now).calls, {});
  });
});

describe("usage and scorecard commands", () => {
  const run = (...a: string[]) => { const out: string[] = []; const code = main([...a, "--project", sb.project], (s) => out.push(s)); return { code, text: out.join("\n") }; };

  it("prints calls per selected Skill and turns the screen display on and off", () => {
    const r = run("usage", "--days", "3650");
    assert.equal(r.code, 0);
    assert.match(r.text, /3\s+java-style/);
    assert.match(r.text, /0\s+spring-boot/);
    assert.match(r.text, /superpowers:systematic-debugging/);
    assert.equal(readMachine()!.usage, undefined);
    run("usage", "--enable");
    assert.equal(readMachine()!.usage, true);
    run("usage", "--disable");
    assert.equal(readMachine()!.usage, undefined);
  });

  it("scorecard joins quality, evaluation verdict, calls and size", () => {
    const s = scorecard(readMachine()!, projectFor(sb.project), 3650);
    const row = s.rows.find((r) => r.id === "java-style")!;
    assert.equal(row.static, "PASS");
    assert.equal(row.behavior, "NO_CLEAR_GAIN");
    assert.equal(row.calls, 3);
    assert.ok(s.listingChars > 0);
    assert.deepEqual(s.unused, [], "too few sessions to judge");
    assert.match(run("scorecard", "--days", "3650").text, /java-style\s+PASS\s+NO_CLEAR_GAIN\s+3/);
  });
});

describe("usage on screen", () => {
  it("shows calls next to Skills and suggests turning off unused ones after enough sessions", async () => {
    writeMachine({ ...readMachine()!, usage: true });
    const enc = encodeProjectDir(sb.project);
    const today = new Date(Date.now() - 86_400_000).toISOString();
    for (let i = 0; i < 5; i++) session(enc, `s${i}`, [call("java-style", sb.project, today)]);
    const app = render(<App cwd={sb.project} />);
    await new Promise((r) => setTimeout(r, 40));
    const home = app.lastFrame() ?? "";
    assert.match(home, /java-style\s+직접 추가\s+· 30일 7회/, "5 new sessions plus 2 recent calls from beforeEach");
    assert.match(home, /안 쓴 Skill 1개: spring-boot/);
    app.unmount();
  });

  it("shows no usage unless the PC opted in", async () => {
    const app = render(<App cwd={sb.project} />);
    await new Promise((r) => setTimeout(r, 40));
    assert.doesNotMatch(app.lastFrame() ?? "", /30일/);
    app.unmount();
  });
});
