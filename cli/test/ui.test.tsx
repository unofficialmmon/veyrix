import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { render } from "ink-testing-library";
import { apply } from "../src/apply.js";
import { listSkills, searchSkills } from "../src/catalog.js";
import { plan } from "../src/plan.js";
import { readKits, suggest } from "../src/kits.js";
import { readMachine, writeMachine } from "../src/machine.js";
import { readSelection, selectionPath, writeSelection } from "../src/selection.js";
import { status, statusText } from "../src/status.js";
import { App, Item, tildify } from "../src/ui/App.js";
import { main } from "../src/cli.js";
import { git, sandbox, write, type Sandbox } from "./helpers.js";

const SKILLS = {
  "spring-boot": { "SKILL.md": "---\nname: spring-boot\ndescription: Spring Boot guidance.\n---\n" },
  "java-style": { "SKILL.md": "---\nname: java-style\ndescription: Java style rules.\n---\n" },
  "jpa-patterns": { "SKILL.md": "---\nname: jpa-patterns\ndescription: JPA entity patterns.\n---\n" },
  "systematic-debugging": { "SKILL.md": "---\nname: systematic-debugging\ndescription: Find the root cause before fixing.\n---\n" },
  "vitest": { "SKILL.md": "---\nname: vitest\ndescription: Unit tests with Vitest.\n---\n" },
};
const KEYS = { down: "\u001B[B", up: "\u001B[A", enter: "\r", esc: "\u001B", backspace: "\u007F" };
const tick = () => new Promise((r) => setTimeout(r, 40));

let sb: Sandbox;
async function press(app: ReturnType<typeof render>, ...keys: string[]) {
  for (const k of keys) { app.stdin.write(k); await tick(); }
}
const frame = (app: ReturnType<typeof render>) => app.lastFrame() ?? "";

beforeEach(() => {
  sb = sandbox(SKILLS);
  write(join(sb.library, "kits", "spring-maven.json"), JSON.stringify({ schema: 1, id: "spring-maven", title: "Spring", skills: ["java-style", "spring-boot"], match: [{ file: ["pom.xml"], contains: "spring-boot" }] }));
  write(join(sb.library, "kits", "jpa.json"), JSON.stringify({ schema: 1, id: "jpa", title: "JPA", skills: ["jpa-patterns"], match: [{ file: ["pom.xml"], contains: "spring-boot-starter-data-jpa" }] }));
  write(join(sb.library, "kits", "vitest.json"), JSON.stringify({ schema: 1, id: "vitest", title: "Vitest", skills: ["vitest"], match: [{ file: ["package.json"], contains: "\"vitest\"" }] }));
  write(join(sb.library, "catalog", "quality.json"), JSON.stringify({ skills: { "systematic-debugging": { behavior: "NO_CLEAR_GAIN" } } }));
  write(join(sb.project, "pom.xml"), "<project><artifactId>spring-boot-starter-web</artifactId><artifactId>spring-boot-starter-data-jpa</artifactId></project>\n");
  mkdirSync(join(sb.home, ".claude"));
  mkdirSync(join(sb.home, ".codex"));
});
afterEach(() => sb.cleanup());

describe("first run", () => {
  it("walks through PC setup, saves machine.json, then opens the project with suggested kits", async () => {
    const app = render(<App cwd={sb.project} />);
    assert.match(frame(app), /Veyrix 설정 \(1\/3\)/);
    assert.match(frame(app), /\[x\] Claude Code/);
    assert.match(frame(app), /\[ \] ZCode/);
    await press(app, KEYS.enter);                       // agents → protection
    assert.match(frame(app), /보호 수준/);
    await press(app, KEYS.down, KEYS.enter);            // work PC → library
    assert.match(frame(app), /보관함/);
    await press(app, KEYS.enter);                       // default folder does not exist and no address yet
    assert.match(frame(app), /저장소 주소를 입력하세요/);
    assert.equal(readMachine(), null, "nothing saved yet");
    await press(app, KEYS.down, sb.library, KEYS.enter);
    assert.match(frame(app), /이 PC 설정 완료/);
    const m = readMachine()!;
    assert.deepEqual(m.agents, ["claude", "codex"]);
    assert.equal(m.mode, "work");
    assert.equal(m.library, sb.library);
    await press(app, KEYS.enter);
    const home = frame(app);
    assert.match(home, /project/);
    assert.match(home, /\[x\] spring-maven\s+근거 pom\.xml: spring-boot/);
    assert.match(home, /\[x\] jpa\s+근거 pom\.xml: spring-boot-starter-data-jpa/);
    assert.doesNotMatch(home, /vitest/, "kits without evidence stay hidden");
    assert.match(home, /모든 키트 보기 \(1개 더\)/);
    assert.equal(existsSync(join(sb.project, ".agents")), false, "nothing written before confirming");
    app.unmount();
  });
});

describe("project screen", () => {
  beforeEach(() => { writeMachine({ agents: ["claude", "codex"], mode: "personal", library: sb.library }); });

  it("applies after confirmation, saves the selection, and undo restores the project", async () => {
    const app = render(<App cwd={sb.project} />);
    assert.match(frame(app), /처음 여는 프로젝트/);
    await press(app, KEYS.enter);                       // Enter on a kit row → review
    const review = frame(app);
    for (const id of ["java-style", "spring-boot", "jpa-patterns"]) assert.match(review, new RegExp(`\\+ ${id}`));
    assert.equal(existsSync(join(sb.project, ".agents")), false, "review writes nothing");
    await press(app, KEYS.enter);
    assert.match(frame(app), /적용 완료/);
    assert.ok(existsSync(join(sb.project, ".agents/skills/spring-boot/SKILL.md")));
    assert.ok(existsSync(join(sb.project, ".claude/skills/jpa-patterns/SKILL.md")));
    const saved = readSelection(sb.library, "github.com/me/order-api")!;
    assert.deepEqual(saved.kits, ["jpa", "spring-maven"]);
    await press(app, "z");
    assert.match(frame(app), /되돌렸습니다/);
    assert.equal(existsSync(join(sb.project, ".agents")), false);
    app.unmount();
  });

  it("finds and adds a Skill, and remembers it next time", async () => {
    const app = render(<App cwd={sb.project} />);
    await press(app, "s", "debug");
    const found = frame(app);
    assert.match(found, /systematic-debugging/);
    assert.match(found, /효과 없음/, "shows the evaluation verdict");
    assert.doesNotMatch(found, /vitest/);
    await press(app, KEYS.enter, KEYS.esc);
    assert.match(frame(app), /\[x\] systematic-debugging\s+직접 추가/);
    await press(app, KEYS.up, KEYS.up, KEYS.up, KEYS.enter, KEYS.enter); // move to a kit row, review, apply
    assert.match(frame(app), /적용 완료/);
    app.unmount();

    const again = render(<App cwd={sb.project} />);
    const home = frame(again);
    assert.doesNotMatch(home, /처음 여는 프로젝트/);
    assert.match(home, /systematic-debugging/);
    assert.match(home, /적용됨/);
    again.unmount();
  });

  it("turns an agent off for this project only", async () => {
    const app = render(<App cwd={sb.project} />);
    await press(app, "a", " ", KEYS.esc);               // Claude Code off
    await press(app, KEYS.up, KEYS.up, KEYS.up, KEYS.up, KEYS.enter, KEYS.enter);
    assert.match(frame(app), /적용 완료/);
    assert.equal(existsSync(join(sb.project, ".claude")), false);
    assert.ok(existsSync(join(sb.project, ".agents/skills/spring-boot/SKILL.md")));
    assert.deepEqual(readSelection(sb.library, "github.com/me/order-api")!.agentsOff, ["claude"]);
    assert.deepEqual(readMachine()!.agents, ["claude", "codex"], "the PC setting is unchanged");
    app.unmount();
  });
});

describe("agents per project", () => {
  beforeEach(() => { writeMachine({ agents: ["claude", "codex"], mode: "personal", library: sb.library }); });
  const applyWith = (agents: ("claude" | "codex")[]) => apply(plan({ root: sb.project, library: sb.library, skills: ["java-style", "jpa-patterns", "spring-boot"], agents, mode: "personal", linkMode: "symlink" }));

  it("status names the agents turned off here and reports an agent change as not applied", () => {
    writeSelection(sb.library, { key: "github.com/me/order-api", kits: ["jpa", "spring-maven"], skills: [], agentsOff: ["claude"] });
    applyWith(["codex"]);
    let s = status(sb.project);
    assert.deepEqual(s.agents, { wanted: ["codex"], off: ["claude"], applied: ["codex"] });
    assert.equal(s.next, "할 일 없음");
    assert.match(statusText(s), /에이전트\s+Codex\s+\(이 프로젝트에서 끔: Claude Code\)/);
    writeSelection(sb.library, { key: "github.com/me/order-api", kits: ["jpa", "spring-maven"], skills: [], agentsOff: [] });
    s = status(sb.project);
    assert.notEqual(s.next, "할 일 없음", "Claude Code is selected but has no links yet");
    assert.match(statusText(s), /에이전트\s+Claude Code, Codex\s+· 적용된 에이전트: Codex/);
  });

  it("the home screen stops saying 적용됨 after an agent toggle until Enter applies it", async () => {
    writeSelection(sb.library, { key: "github.com/me/order-api", kits: ["jpa", "spring-maven"], skills: [], agentsOff: ["claude"] });
    applyWith(["codex"]);
    const app = render(<App cwd={sb.project} />);
    assert.match(frame(app), /적용됨/);
    await press(app, "a");
    assert.match(frame(app), /Enter로 확인하고 적용해야 저장됩니다/);
    await press(app, " ", KEYS.esc);                    // Claude Code back on, not saved yet
    assert.match(frame(app), /아직 적용 안 됨/);
    assert.deepEqual(readSelection(sb.library, "github.com/me/order-api")!.agentsOff, ["claude"], "nothing saved by the toggle");
    await press(app, KEYS.up, KEYS.up, KEYS.up, KEYS.up, KEYS.enter, KEYS.enter);
    assert.match(frame(app), /적용 완료/);
    assert.deepEqual(readSelection(sb.library, "github.com/me/order-api")!.agentsOff, []);
    assert.ok(existsSync(join(sb.project, ".claude/skills/spring-boot/SKILL.md")));
    await press(app, KEYS.enter);
    assert.match(frame(app), /적용됨/);
    app.unmount();
  });
});

describe("project without a Git remote", () => {
  beforeEach(() => {
    writeMachine({ agents: ["claude", "codex"], mode: "personal", library: sb.library });
    git(sb.project, "remote", "remove", "origin");
  });

  it("uses the folder name, then moves that selection to the remote key on the next confirm", async () => {
    assert.match(statusText(status(sb.project)), /local\/project .*Git 원격 없음/);
    writeSelection(sb.library, { key: "local/project", kits: ["spring-maven"], skills: ["vitest"], agentsOff: ["claude"] });
    apply(plan({ root: sb.project, library: sb.library, skills: ["java-style", "spring-boot", "vitest"], agents: ["codex"], mode: "personal", linkMode: "symlink" }));
    assert.equal(status(sb.project).next, "할 일 없음");

    git(sb.project, "remote", "add", "origin", "git@github.com:me/order-api.git");
    const s = status(sb.project);
    assert.equal(s.movedFrom, "local/project");
    assert.deepEqual(s.wanted, ["java-style", "spring-boot", "vitest"], "the old selection, not fresh suggestions");
    assert.match(s.next, /local\/project의 선택을 이 키로 옮깁니다/);
    const lines: string[] = [];
    assert.equal(main(["sync", "--project", sb.project, "--yes"], (x) => lines.push(x)), 0);
    assert.match(lines.at(-1)!, /local\/project의 선택을 이 키로 옮깁니다/);
    assert.equal(existsSync(selectionPath(sb.library, "github.com/me/order-api")), false, "sync does not move it");

    const app = render(<App cwd={sb.project} />);
    const home = frame(app);
    assert.match(home, /Git 원격이 생겨 키가 바뀌었습니다/);
    assert.doesNotMatch(home, /처음 여는 프로젝트/);
    assert.match(home, /\[x\] spring-maven/);
    assert.doesNotMatch(home, /\[x\] jpa/, "suggestions do not replace the moved selection");
    await press(app, KEYS.enter, KEYS.enter);
    assert.match(frame(app), /적용 완료/);
    app.unmount();
    assert.deepEqual(readSelection(sb.library, "github.com/me/order-api"), { schema: 1, key: "github.com/me/order-api", kits: ["spring-maven"], skills: ["vitest"], agentsOff: ["claude"] });
    assert.equal(existsSync(selectionPath(sb.library, "local/project")), false, "the old entry is removed");
    assert.equal(existsSync(join(sb.project, ".claude")), false, "Claude Code stays off");
    assert.equal(status(sb.project).next, "할 일 없음");
  });

  it("leaves an existing remote-key selection alone", () => {
    writeSelection(sb.library, { key: "local/project", kits: [], skills: ["vitest"], agentsOff: [] });
    git(sb.project, "remote", "add", "origin", "git@github.com:me/order-api.git");
    writeSelection(sb.library, { key: "github.com/me/order-api", kits: ["jpa"], skills: [], agentsOff: [] });
    const s = status(sb.project);
    assert.equal(s.movedFrom, null);
    assert.deepEqual(s.saved, { kits: ["jpa"], skills: [] });
  });
});

describe("protection level on screen", () => {
  it("work PC: a user-made Skill blocks Enter; x leaves it out and keeps the user's files", async () => {
    writeMachine({ agents: ["codex"], mode: "work", library: sb.library });
    write(join(sb.project, ".agents/skills/java-style/SKILL.md"), "my own java-style\n");
    const app = render(<App cwd={sb.project} />);
    await press(app, KEYS.enter);
    assert.match(frame(app), /\.agents\/skills\/java-style: Veyrix가 만들지 않음 → 멈춤/);
    await press(app, KEYS.enter);
    assert.match(frame(app), /업무 PC 모드라 멈췄습니다/);
    assert.equal(existsSync(join(sb.project, ".agents/skills/spring-boot")), false);
    await press(app, "x");
    assert.match(frame(app), /java-style 빠짐/);
    await press(app, KEYS.enter);
    assert.match(frame(app), /적용 완료/);
    assert.equal(readFileSync(join(sb.project, ".agents/skills/java-style/SKILL.md"), "utf8"), "my own java-style\n");
    assert.ok(existsSync(join(sb.project, ".agents/skills/spring-boot/SKILL.md")));
    app.unmount();
  });

  it("personal PC: shows back-up-then-overwrite for the same conflict", async () => {
    writeMachine({ agents: ["codex"], mode: "personal", library: sb.library });
    write(join(sb.project, ".agents/skills/java-style/SKILL.md"), "my own java-style\n");
    const app = render(<App cwd={sb.project} />);
    await press(app, KEYS.enter);
    assert.match(frame(app), /java-style: Veyrix가 만들지 않음 → 백업 후 덮어씀/);
    assert.match(frame(app), /\[개인 PC\]/);
    app.unmount();
  });
});

describe("status without a terminal", () => {
  it("reports setup first, then suggestions and what is applied", () => {
    assert.match(statusText(status(sb.project)), /veyrix2 setup/);
    writeMachine({ agents: ["claude"], mode: "work", library: sb.library });
    const s = status(sb.project);
    assert.equal(s.project?.key, "github.com/me/order-api");
    assert.deepEqual(s.suggested.map((x) => x.kit), ["jpa", "spring-maven"]);
    assert.deepEqual(s.wanted, ["java-style", "jpa-patterns", "spring-boot"]);
    assert.deepEqual(s.applied, []);
    assert.equal(existsSync(selectionPath(sb.library, "github.com/me/order-api")), false, "status writes nothing");
  });
});

describe("required companions count as applied", () => {
  it("status and the home screen treat a deployed companion as part of the selection", async () => {
    write(join(sb.library, "catalog", "additions.json"), JSON.stringify({ skills: { "jpa-patterns": { required_skills: ["systematic-debugging"] } } }));
    writeMachine({ agents: ["codex"], mode: "personal", library: sb.library });
    const s0 = status(sb.project);
    assert.deepEqual(s0.wanted, ["java-style", "jpa-patterns", "spring-boot", "systematic-debugging"]);
    const p = plan({ root: sb.project, library: sb.library, skills: s0.wanted.filter((id) => id !== "systematic-debugging"), agents: ["codex"], mode: "personal", linkMode: "symlink" });
    apply(p);
    assert.equal(status(sb.project).next, "할 일 없음");
    const app = render(<App cwd={sb.project} />);
    await tick();
    assert.match(frame(app), /적용됨/);
    app.unmount();
  });
});

describe("kits and catalog", () => {
  it("suggests only kits whose files and contents match, reading root files only", () => {
    write(join(sb.project, "web", "package.json"), "{\"devDependencies\":{\"vitest\":\"1\"}}");
    const result = Object.fromEntries(suggest(sb.project, readKits(sb.library)).map((s) => [s.kit.id, s.matched]));
    assert.deepEqual(result, { jpa: true, "spring-maven": true, vitest: false });
  });

  it("search matches every word in the ID or description", () => {
    const all = listSkills(sb.library);
    assert.deepEqual(searchSkills(all, "root cause").map((s) => s.id), ["systematic-debugging"]);
    assert.equal(searchSkills(all, "").length, Object.keys(SKILLS).length);
  });

  const repo = join(fileURLToPath(import.meta.url), "..", "..", "..", "..");
  it("every kit in the real repository reads and names existing Skills",
    { skip: existsSync(join(repo, "kits")) ? false : "compiled tests copied outside the repository" }, () => {
    const kits = readKits(repo);
    assert.ok(kits.length >= 20, `found ${kits.length} kits`);
    const ids = new Set(readdirSync(join(repo, "skills")));
    for (const k of kits) for (const s of k.skills) assert.ok(ids.has(s), `${k.id} → ${s}`);
  });
});

describe("layout", () => {
  it("keeps the label whole when the description is very long", () => {
    const app = render(<Item selected mark="[x]" on label="Claude Code" desc={"/very/long/path/".repeat(30)} />);
    assert.match(frame(app), /\[x\] Claude Code/);
    assert.equal(frame(app).split("\n").length, 1, "one line, description truncated");
    app.unmount();
  });

  it("shows home paths with ~", () => {
    assert.equal(tildify("/Users/me/.claude", "/Users/me"), "~/.claude");
    assert.equal(tildify("C:\\Users\\me\\.claude", "C:\\Users\\me"), "~\\.claude");
    assert.equal(tildify("/opt/other", "/Users/me"), "/opt/other");
  });
});
