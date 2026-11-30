import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { detectAgents } from "../src/agents.js";
import { BEGIN, END, withBlock } from "../src/exclude.js";
import { defaultLinkMode } from "../src/platform.js";
import { projectKey } from "../src/project.js";
import { frontmatterField } from "../src/frontmatter.js";
import { sandbox } from "./helpers.js";

describe("projectKey", () => {
  it("gives the same key for every remote form of one repository", () => {
    for (const url of [
      "git@github.com:Me/Order-API.git",
      "https://github.com/me/order-api.git",
      "https://user@github.com/me/order-api",
      "ssh://git@github.com:22/me/order-api.git",
      "https://github.com/me/order-api/",
    ]) assert.equal(projectKey(url), "github.com/me/order-api", url);
  });
  it("resolves SSH host aliases so every PC gets the same key", () => {
    const aliases: Record<string, string> = { mmon: "github.com", work: "github.com" };
    const resolve = (h: string) => aliases[h] ?? h;
    assert.equal(projectKey("git@mmon:unofficialmmon/veyrix.git", resolve), "github.com/unofficialmmon/veyrix");
    assert.equal(projectKey("ssh://git@work:22/unofficialmmon/veyrix.git", resolve), "github.com/unofficialmmon/veyrix");
    assert.equal(projectKey("https://github.com/unofficialmmon/veyrix", resolve), "github.com/unofficialmmon/veyrix");
    assert.equal(projectKey("git@unknown:me/app.git"), "unknown/me/app", "without a resolver the alias stays");
  });
});

describe("withBlock", () => {
  it("appends, replaces and removes only its own block", () => {
    const one = withBlock("a\nb", ["/x/"]);
    assert.equal(one, `a\nb\n${BEGIN}\n/x/\n${END}\n`);
    const two = withBlock(one + "c\n", ["/y/"]);
    assert.equal(two, `a\nb\n${BEGIN}\n/y/\n${END}\nc\n`);
    assert.equal(withBlock(two, []), "a\nb\nc\n");
    assert.equal(withBlock("", []), "");
  });
});

describe("platform", () => {
  it("defaults to junctions on Windows and symlinks elsewhere", () => {
    assert.equal(defaultLinkMode("win32"), "junction");
    assert.equal(defaultLinkMode("darwin"), "symlink");
    assert.equal(defaultLinkMode("linux"), "symlink");
  });
});

describe("detectAgents", () => {
  it("reports only folders that exist", () => {
    const sb = sandbox({});
    try {
      mkdirSync(join(sb.home, ".claude"));
      mkdirSync(join(sb.home, ".config", "opencode"), { recursive: true });
      const found = Object.fromEntries(detectAgents(sb.home).map((a) => [a.id, a.detected]));
      assert.deepEqual(found, { claude: true, codex: false, pi: false, opencode: true, zcode: false, antigravity: false });
    } finally { sb.cleanup(); }
  });
});

describe("cli", () => {
  const cli = join(fileURLToPath(import.meta.url), "..", "..", "src", "cli.js");
  const run = (args: string[], env: Record<string, string>) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", env: { ...process.env, ...env } });

  it("previews without writing, applies with --yes, and returns 3 when blocked", () => {
    const sb = sandbox({ "a-skill": { "SKILL.md": "---\nname: a-skill\ndescription: d\n---\n" } });
    try {
      const env = { VEYRIX_HOME: join(sb.home, ".veyrix"), VEYRIX_USER_HOME: sb.home };
      const base = ["apply", "--library", sb.library, "--skill", "a-skill", "--agent", "claude", "--project", sb.project, "--json"];
      const preview = run(base, env);
      assert.equal(preview.status, 0, preview.stderr);
      assert.equal(JSON.parse(preview.stdout).preview, true);
      assert.equal(spawnSync("git", ["status", "--porcelain"], { cwd: sb.project, encoding: "utf8" }).stdout.includes(".agents"), false);
      const applied = run([...base, "--yes"], env);
      assert.equal(applied.status, 0, applied.stdout);
      assert.equal(JSON.parse(applied.stdout).applied, true);
      const bad = run(["apply", "--library", sb.library, "--skill", "a-skill", "--agent", "cursor", "--project", sb.project], env);
      assert.equal(bad.status, 2);
      assert.equal(JSON.parse(bad.stdout).code, "USAGE");
      // A hand-made folder where the Claude Code link goes: the default (work) mode stops with 3 and writes nothing.
      run(["apply", "--library", sb.library, "--project", sb.project, "--yes"], env); // remove everything first
      mkdirSync(join(sb.project, ".claude", "skills", "a-skill"), { recursive: true });
      const blocked = run([...base, "--yes"], env);
      assert.equal(blocked.status, 3, blocked.stdout);
      assert.equal(JSON.parse(blocked.stdout).blocked, true);
      assert.equal(spawnSync("git", ["status", "--porcelain", "--untracked-files=all"], { cwd: sb.project, encoding: "utf8" }).stdout.includes(".agents/skills/a-skill"), false);
    } finally { sb.cleanup(); }
  });
});

describe("frontmatterField", () => {
  it("reads plain, quoted and block-scalar descriptions", () => {
    assert.equal(frontmatterField("name: a\ndescription: Plain text.", "description"), "Plain text.");
    assert.equal(frontmatterField('description: "Quoted."', "description"), "Quoted.");
    assert.equal(frontmatterField("description: |\n  Line one\n  line two\nname: x", "description"), "Line one\nline two");
    assert.equal(frontmatterField("description: >-\n  Folded\n  text\n", "description"), "Folded text");
    assert.equal(frontmatterField("name: x", "description"), null);
  });
});
