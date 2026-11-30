import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, it } from "node:test";
import React from "react";
import { render } from "ink-testing-library";
import { main } from "../src/cli.js";
import { writeMachine } from "../src/machine.js";
import { projectFor, readSelection, writeSelection } from "../src/selection.js";
import { readShared } from "../src/share.js";
import { readState } from "../src/state.js";
import { status } from "../src/status.js";
import { App } from "../src/ui/App.js";
import { git, inventory, sandbox, write, type Sandbox } from "./helpers.js";

const SKILLS = {
  "team-skill": { "SKILL.md": "---\nname: team-skill\ndescription: Shared by the team.\n---\nBody\n", "ref.md": "notes\n" },
  "solo-skill": { "SKILL.md": "---\nname: solo-skill\ndescription: Personal.\n---\n" },
};
const tick = () => new Promise((r) => setTimeout(r, 40));
let sb: Sandbox;
let key: string;
const run = (...args: string[]) => {
  const lines: string[] = [];
  const code = main([...args, "--project", sb.project], (s) => lines.push(s));
  return { code, text: lines.join("\n") };
};
const statusLines = (dir: string) => git(dir, "status", "--porcelain", "--untracked-files=all").split("\n").filter(Boolean).map((l) => l.slice(3));

beforeEach(() => {
  sb = sandbox(SKILLS);
  writeMachine({ agents: ["claude", "codex"], mode: "work", library: sb.library });
  git(sb.project, "add", "AGENTS.md", "CLAUDE.md");
  git(sb.project, "commit", "-q", "-m", "init");
  key = projectFor(sb.project).key;
  writeSelection(sb.library, { key, kits: [], skills: ["team-skill"], agentsOff: [] });
  assert.equal(run("sync", "--yes").code, 0);
});
afterEach(() => sb.cleanup());

describe("share", () => {
  it("previews, then writes veyrix.json and makes only the copies visible to Git", () => {
    const before = inventory(sb.project);
    const preview = run("share");
    assert.equal(preview.code, 0);
    assert.match(preview.text, /--yes/);
    assert.deepEqual(inventory(sb.project), before, "preview writes nothing");

    assert.equal(run("share", "--yes").code, 0);
    assert.deepEqual(readShared(sb.project), { schema: 1, kits: [], skills: ["team-skill"] });
    const visible = statusLines(sb.project);
    assert.ok(visible.includes("veyrix.json"));
    assert.ok(visible.includes(".agents/skills/team-skill/SKILL.md"));
    assert.ok(!visible.some((p) => p.startsWith(".claude") || p.startsWith(".veyrix")), visible.join(","));
    const exclude = readFileSync(join(sb.project, ".git/info/exclude"), "utf8");
    assert.doesNotMatch(exclude, /\/\.agents\/skills\//);
    assert.match(exclude, /\/\.claude\/skills\/team-skill/);
    assert.equal(readState(sb.project)!.shared, true);
    assert.equal(status(sb.project).shared, true);
  });

  it("a teammate's PC takes identical committed copies without conflicts, even on a work PC", () => {
    run("share", "--yes");
    git(sb.project, "add", "veyrix.json", ".agents/skills");
    git(sb.project, "commit", "-q", "-m", "share skills");
    const remote = join(sb.base, "team.git");
    git(sb.base, "clone", "-q", "--bare", sb.project, remote);

    const pc2 = join(sb.base, "pc2");
    const clone = join(pc2, "order-api");
    git(sb.base, "clone", "-q", pathToFileURL(remote).href, clone);
    assert.ok(existsSync(join(clone, ".agents/skills/team-skill/SKILL.md")), "without Veyrix the copies are already there");

    process.env.VEYRIX_HOME = join(pc2, ".veyrix");
    process.env.VEYRIX_USER_HOME = pc2;
    writeMachine({ agents: ["claude", "codex"], mode: "work", library: sb.library });
    const before = readFileSync(join(clone, ".agents/skills/team-skill/SKILL.md"), "utf8");
    const lines: string[] = [];
    assert.equal(main(["sync", "--yes", "--project", clone], (s) => lines.push(s)), 0, lines.join("\n"));
    assert.equal(readFileSync(join(clone, ".agents/skills/team-skill/SKILL.md"), "utf8"), before);
    assert.ok(existsSync(join(clone, ".claude/skills/team-skill/SKILL.md")), "link created on this PC");
    assert.equal(readState(clone)!.shared, true);
    assert.deepEqual(statusLines(clone), [], "nothing to commit on the teammate's PC");
  });

  it("a teammate whose library has different bytes stops on a work PC", () => {
    run("share", "--yes");
    const otherLib = join(sb.base, "other-lib");
    cpSync(sb.library, otherLib, { recursive: true });
    write(join(otherLib, "skills/team-skill/SKILL.md"), "---\nname: team-skill\ndescription: Newer.\n---\nChanged\n");
    const pc2 = join(sb.base, "pc2");
    const clone = join(pc2, "order-api");
    git(sb.project, "add", "veyrix.json", ".agents/skills");
    git(sb.project, "commit", "-q", "-m", "share");
    git(sb.base, "clone", "-q", sb.project, clone);
    process.env.VEYRIX_HOME = join(pc2, ".veyrix");
    process.env.VEYRIX_USER_HOME = pc2;
    writeMachine({ agents: ["codex"], mode: "work", library: otherLib });
    const lines: string[] = [];
    assert.equal(main(["sync", "--yes", "--project", clone], (s) => lines.push(s)), 3, lines.join("\n"));
    assert.equal(readState(clone), null, "nothing written");
  });
});

describe("unshare", () => {
  beforeEach(() => {
    run("share", "--yes");
    git(sb.project, "add", "veyrix.json", ".agents/skills");
    git(sb.project, "commit", "-q", "-m", "share");
  });

  it("moves the selection back to the library and hides the copies again; committed copies stay tracked", () => {
    writeSelection(sb.library, { key, kits: [], skills: [], agentsOff: [] });
    assert.equal(run("unshare", "--yes").code, 0);
    assert.equal(existsSync(join(sb.project, "veyrix.json")), false);
    assert.deepEqual(readSelection(sb.library, key)!.skills, ["team-skill"]);
    assert.match(readFileSync(join(sb.project, ".git/info/exclude"), "utf8"), /\/\.agents\/skills\/team-skill\//);
    assert.notEqual(git(sb.project, "ls-files", ".agents/skills").trim(), "", "still tracked without --untrack");
    assert.equal(readState(sb.project)!.shared, undefined);
  });

  it("--untrack removes the copies from Git's index but keeps the files", () => {
    assert.equal(run("unshare", "--untrack", "--yes").code, 0);
    assert.equal(git(sb.project, "ls-files", ".agents/skills", "veyrix.json").trim(), "");
    assert.ok(existsSync(join(sb.project, ".agents/skills/team-skill/SKILL.md")));
    assert.ok(git(sb.project, "status", "--porcelain").includes("D  veyrix.json"));
  });
});

describe("share on screen", () => {
  it("turns sharing on with t, shows it on the home screen, and turns it off again", async () => {
    writeMachine({ agents: ["codex"], mode: "personal", library: sb.library });
    const app = render(<App cwd={sb.project} />);
    const press = async (...k: string[]) => { for (const x of k) { app.stdin.write(x); await tick(); } };
    assert.doesNotMatch(app.lastFrame() ?? "", /팀 공유 중/);
    await press("t");
    assert.match(app.lastFrame() ?? "", /팀과 공유하기/);
    await press("\r");
    assert.match(app.lastFrame() ?? "", /공유 모드로 바꿨습니다/);
    assert.match(app.lastFrame() ?? "", /팀 공유 중/);
    assert.ok(readShared(sb.project));
    await press("t");
    assert.match(app.lastFrame() ?? "", /팀 공유 끄기/);
    await press("u");
    assert.match(app.lastFrame() ?? "", /\[x\] 이미 커밋된 사본을 Git 추적에서 빼기/);
    await press("\r");
    assert.match(app.lastFrame() ?? "", /공유를 껐습니다/);
    assert.equal(readShared(sb.project), null);
    app.unmount();
  });
});
