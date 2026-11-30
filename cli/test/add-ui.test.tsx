import assert from "node:assert/strict";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, it } from "node:test";
import { render } from "ink-testing-library";
import { writeMachine } from "../src/machine.js";
import { readSource } from "../src/source.js";
import { App } from "../src/ui/App.js";
import { sourceOf } from "../src/ui/AddScreen.js";
import { git, sandbox, write, type Sandbox } from "./helpers.js";

const KEYS = { enter: "\r", esc: "\u001B", tab: "\t" };
const tick = () => new Promise((r) => setTimeout(r, 40));
const frame = (app: ReturnType<typeof render>) => app.lastFrame() ?? "";
const type = async (app: ReturnType<typeof render>, text: string) => { for (const ch of text) app.stdin.write(ch); await tick(); };
async function waitFor(app: ReturnType<typeof render>, re: RegExp, ms = 15000): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (re.test(frame(app))) return; await new Promise((r) => setTimeout(r, 50)); }
  assert.match(frame(app), re);
}

let sb: Sandbox;
let upstream: string;
beforeEach(() => {
  sb = sandbox({ "base-skill": { "SKILL.md": "---\nname: base-skill\ndescription: Base.\n---\n" } });
  writeMachine({ agents: ["claude"], mode: "personal", library: sb.library });
  upstream = join(sb.base, "upstream");
  mkdirSync(upstream);
  git(upstream, "init", "-q", "-b", "main");
  write(join(upstream, "LICENSE"), "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy...\n");
  write(join(upstream, "skills", "demo", "SKILL.md"), "---\nname: demo\ndescription: Demo Skill for tests. Use when testing.\n---\nBody\n");
  write(join(upstream, "skills", "evil", "SKILL.md"), "---\nname: evil\ndescription: Evil.\n---\nok​hidden\n");
  git(upstream, "add", "-A");
  git(upstream, "commit", "-q", "-m", "init");
});
afterEach(() => sb.cleanup());

describe("Skill registration screen", () => {
  it("reads 'source path' input like library add --path", () => {
    assert.deepEqual(sourceOf("git@host:o/r.git skills/x"), { url: "git@host:o/r.git", ref: null, path: "skills/x" });
    assert.deepEqual(sourceOf("o/r/skills/x@v1"), { url: "https://github.com/o/r.git", ref: "v1", path: "skills/x" });
  });

  it("registers a Skill from search with Tab, then puts it in the project selection", async () => {
    const app = render(<App cwd={sb.project} />);
    await tick();
    app.stdin.write("s"); await tick();
    await type(app, `${pathToFileURL(upstream).href} skills/demo`);
    assert.match(frame(app), /Tab을 누르면 보관함에 새 Skill을 등록합니다/);
    app.stdin.write(KEYS.tab); await tick();
    assert.match(frame(app), /보관함에 새 Skill 등록/);
    app.stdin.write(KEYS.enter);
    await waitFor(app, /보관함에 등록할 Skill/);
    assert.match(frame(app), /라이선스  MIT/);
    assert.equal(existsSync(join(sb.library, "skills", "demo")), false, "review writes nothing");
    app.stdin.write(KEYS.enter);
    await waitFor(app, /demo를 보관함에 등록하고 이 프로젝트 선택에 넣었습니다/);
    assert.ok(statSync(join(sb.library, "skills", "demo", "SKILL.md")).isFile());
    assert.match(readSource(sb.library, "demo")!.commit, /^[0-9a-f]{40}$/);
    app.stdin.write(KEYS.esc); await tick();
    assert.match(frame(app), /demo\s+직접 추가/);
    app.unmount();
  });

  it("registers from the global screen's search too", async () => {
    const app = render(<App cwd={sb.home} />);
    await tick();
    assert.match(frame(app), /전역 · 모든 프로젝트/);
    app.stdin.write("s"); await tick();
    await type(app, `${pathToFileURL(upstream).href} skills/demo`);
    app.stdin.write(KEYS.tab); await tick();
    app.stdin.write(KEYS.enter);
    await waitFor(app, /보관함에 등록할 Skill/);
    app.stdin.write(KEYS.enter);
    await waitFor(app, /demo를 보관함에 등록하고 전역 선택에 넣었습니다/);
    app.stdin.write(KEYS.esc); await tick();
    assert.match(frame(app), /\[x\] demo/);
    app.unmount();
  });

  it("stops on a blocking finding until that code is allowed explicitly", async () => {
    const app = render(<App cwd={sb.project} />);
    await tick();
    app.stdin.write("s"); await tick();
    await type(app, `${pathToFileURL(upstream).href} skills/evil`);
    app.stdin.write(KEYS.tab); await tick();
    app.stdin.write(KEYS.enter);
    await waitFor(app, /등록을 막는 항목/);
    assert.match(frame(app), /\[ 막음 \] hidden-unicode/);
    app.stdin.write(KEYS.enter); await tick();
    assert.match(frame(app), /등록을 막는 항목이 남아 있습니다: hidden-unicode/);
    assert.equal(existsSync(join(sb.library, "skills", "evil")), false);
    app.stdin.write(" "); await tick();
    assert.match(frame(app), /\[허용\] hidden-unicode/);
    app.stdin.write(KEYS.enter);
    await waitFor(app, /evil를 보관함에 등록하고/);
    assert.deepEqual(readSource(sb.library, "evil")!.allowed, ["hidden-unicode"]);
    app.unmount();
  });
});
