import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";

export interface Sandbox {
  base: string;
  library: string;
  project: string;
  home: string;
  cleanup(): void;
}

/** A disposable library, Git project and fake HOME. VEYRIX_HOME/VEYRIX_USER_HOME point into it. */
export function sandbox(skills: Record<string, Record<string, string>>): Sandbox {
  const base = mkdtempSync(join(tmpdir(), "veyrix2-test-"));
  const library = join(base, "library");
  for (const [id, files] of Object.entries(skills)) {
    for (const [rel, body] of Object.entries(files)) write(join(library, "skills", id, rel), body);
  }
  const project = join(base, "project");
  mkdirSync(project);
  git(project, "init", "-q");
  git(project, "remote", "add", "origin", "git@github.com:me/order-api.git");
  write(join(project, "AGENTS.md"), "User-owned project instructions.\n");
  write(join(project, "CLAUDE.md"), "@AGENTS.md\n");
  const home = join(base, "home");
  mkdirSync(home);
  const ident = { GIT_AUTHOR_NAME: "veyrix-test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_NAME: "veyrix-test", GIT_COMMITTER_EMAIL: "test@example.invalid" };
  const before: Record<string, string | undefined> = { VEYRIX_HOME: process.env.VEYRIX_HOME, VEYRIX_USER_HOME: process.env.VEYRIX_USER_HOME };
  for (const k of Object.keys(ident)) before[k] = process.env[k];
  process.env.VEYRIX_HOME = join(home, ".veyrix");
  process.env.VEYRIX_USER_HOME = home;
  Object.assign(process.env, ident);
  return {
    base, library, project, home,
    cleanup() {
      for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      rmSync(base, { recursive: true, force: true });
    },
  };
}

export function write(path: string, body: string): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
}

export function git(cwd: string, ...args: string[]): string {
  const r = spawnSync("git", ["-c", "core.autocrlf=false", ...args], { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout;
}

/** Every file and link below `root` (except .git) → content or "-> target". The before/after fingerprint. */
export function inventory(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (dir === root && name === ".git") continue;
      const full = join(dir, name);
      const st = lstatSync(full);
      const rel = relative(root, full).split(sep).join("/");
      if (st.isSymbolicLink()) out[rel] = `-> ${readlinkSync(full)}`;
      else if (st.isDirectory()) { if (!readdirSync(full).length) out[rel + "/"] = "(empty dir)"; walk(full); }
      else out[rel] = readFileSync(full, "utf8");
    }
  };
  walk(root);
  return out;
}
