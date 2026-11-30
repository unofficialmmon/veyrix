import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { render } from "ink-testing-library";
import { sha256 } from "../src/fsutil.js";
import { readGlobal } from "../src/global.js";
import { writeMachine } from "../src/machine.js";
import { App } from "../src/ui/App.js";
import { sandbox, write, type Sandbox } from "./helpers.js";

const TEMPLATE = "# Global Agent Instructions\n";
const KEYS = { down: "\u001B[B", enter: "\r", esc: "\u001B" };
const tick = () => new Promise((r) => setTimeout(r, 40));
const press = async (app: ReturnType<typeof render>, ...keys: string[]) => { for (const k of keys) { app.stdin.write(k); await tick(); } };
const frame = (app: ReturnType<typeof render>) => app.lastFrame() ?? "";

let sb: Sandbox;
beforeEach(() => {
  sb = sandbox({ "verify-first": { "SKILL.md": "---\nname: verify-first\ndescription: Verify before claiming.\n---\n" } });
  write(join(sb.library, "instructions", "global", "AGENTS.md"), TEMPLATE);
  write(join(sb.library, "catalog", "instructions.json"), JSON.stringify({ schema: 1, files: { "instructions/global/AGENTS.md": sha256(TEMPLATE) } }));
  writeMachine({ agents: ["claude"], mode: "personal", library: sb.library });
});
afterEach(() => sb.cleanup());

describe("global screen", () => {
  it("opens with g from a project, previews, applies, saves and undoes", async () => {
    const app = render(<App cwd={sb.project} />);
    await tick();
    await press(app, "g");
    assert.match(frame(app), /전역 · 모든 프로젝트에 쓰는 Skill과 지침/);
    await press(app, KEYS.down, " ", KEYS.enter); // rows: search, Claude Code instructions
    assert.match(frame(app), /\+ ~\/\.claude\/rules\/veyrix-global\.md 지침 추가/);
    await press(app, KEYS.enter);
    assert.match(frame(app), /✓ 전역 적용 완료/);
    assert.ok(existsSync(join(sb.home, ".claude", "rules", "veyrix-global.md")));
    assert.deepEqual(readGlobal(sb.library)?.instructions, ["claude"]);
    await press(app, "z");
    assert.match(frame(app), /마지막 전역 변경을 되돌렸습니다/);
    assert.equal(existsSync(join(sb.home, ".claude", "rules", "veyrix-global.md")), false);
    await press(app, KEYS.esc);
    assert.match(frame(app), /g 전역/, "Esc returns to the project screen");
    app.unmount();
  });

  it("opens directly on the global screen in the home folder and stops on a user file", async () => {
    write(join(sb.home, ".claude", "rules", "veyrix-global.md"), "my rules\n");
    const app = render(<App cwd={sb.home} />);
    await tick();
    assert.match(frame(app), /전역 · 모든 프로젝트/);
    await press(app, KEYS.down, " ", KEYS.enter, KEYS.enter);
    assert.match(frame(app), /Veyrix가 만들지 않음 → 멈춤/);
    assert.match(frame(app), /바꾸지 않습니다/);
    assert.equal(readFileSync(join(sb.home, ".claude", "rules", "veyrix-global.md"), "utf8"), "my rules\n");
    app.unmount();
  });

  it("migrates the v1 global state from the screen", async () => {
    const files = {};
    const manifest = { profile: "global-core", instruction_hosts: ["claude-code"] };
    const lock = JSON.stringify({ schema: 2, skills: [], files, manifest });
    write(join(sb.home, ".agents", "veyrix", "veyrix.lock.json"), lock);
    write(join(sb.home, ".agents", "veyrix", "managed.json"), JSON.stringify({ schema: 2, lock_sha256: sha256(lock), files, routes: {} }));
    const app = render(<App cwd={sb.home} />);
    await tick();
    assert.match(frame(app), /m을 눌러 이관하세요/);
    await press(app, "m");
    assert.match(frame(app), /v1 전역 상태 이관/);
    await press(app, KEYS.enter);
    assert.match(frame(app), /v1 전역 상태를 이관했습니다/);
    assert.equal(existsSync(join(sb.home, ".agents", "veyrix")), false);
    assert.deepEqual(readGlobal(sb.library)?.instructions, ["claude"]);
    app.unmount();
  });
});
