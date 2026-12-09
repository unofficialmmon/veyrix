import { spawnSync } from "node:child_process";
import { isAbsolute, resolve } from "node:path";

function git(cwd: string, args: string[]): string | null {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.status !== 0 || r.error) return null;
  return r.stdout.trim();
}

/** The repository root containing `dir`, or null outside Git. */
export function gitRoot(dir: string): string | null {
  const out = git(dir, ["rev-parse", "--show-toplevel"]);
  return out ? resolve(out) : null;
}

/**
 * Every working tree of the repository that contains `dir`, main first (`git worktree list`).
 * Worktrees already removed with `git worktree remove` are not listed. Empty outside Git.
 */
export function gitWorktrees(dir: string): string[] {
  const out = git(dir, ["worktree", "list", "--porcelain"]);
  if (!out) return [];
  return out.split("\n").filter((l) => l.startsWith("worktree ")).map((l) => resolve(l.slice("worktree ".length)));
}

/**
 * The main working tree when `root` is a linked worktree (`git worktree add`), otherwise `root`.
 * Only a linked worktree has a git dir that differs from the common dir; a submodule's git dir in
 * `.git/modules/` is its own common dir, so a submodule stays itself.
 */
export function mainWorktree(root: string): string {
  const dirs = git(root, ["rev-parse", "--git-dir", "--git-common-dir"])?.split("\n");
  if (dirs?.length !== 2 || resolve(root, dirs[0]!) === resolve(root, dirs[1]!)) return root;
  return gitWorktrees(root)[0] ?? root;
}

export function gitRemote(root: string): string | null {
  return git(root, ["remote", "get-url", "origin"]);
}

const sshHosts = new Map<string, string>();

/**
 * The real host behind an SSH alias (from ~/.ssh/config via `ssh -G`), so `git@work:me/app` and
 * `https://github.com/me/app` give the same key. Hosts with a dot are already real; failures keep the alias.
 */
export function resolveSshHost(host: string): string {
  if (host.includes(".") || host === "localhost") return host;
  if (!sshHosts.has(host)) {
    const r = spawnSync("ssh", ["-G", host], { encoding: "utf8", timeout: 5000 });
    const m = r.status === 0 ? /^hostname\s+(\S+)$/m.exec(r.stdout ?? "") : null;
    sshHosts.set(host, m ? m[1]! : host);
  }
  return sshHosts.get(host)!;
}

/**
 * Normalizes a remote URL to `host/owner/repo` so the same project gets the same key on every PC.
 * Handles `git@host:owner/repo.git`, `ssh://git@host/owner/repo` and `https://host/owner/repo.git`.
 * SSH hosts go through `resolveHost` (aliases → real host).
 */
export function projectKey(remote: string, resolveHost: (host: string) => string = (h) => h): string {
  let s = remote.trim();
  const scp = /^[\w.-]+@([^:/]+):(.+)$/.exec(s);
  if (scp) s = `${resolveHost(scp[1]!)}/${scp[2]}`;
  else if (/^ssh:\/\//i.test(s)) {
    const m = /^ssh:\/\/(?:[^@/]+@)?([^:/]+)(?::\d+)?\/(.+)$/i.exec(s);
    s = m ? `${resolveHost(m[1]!)}/${m[2]}` : s.replace(/^ssh:\/\//i, "");
  }
  else s = s.replace(/^[a-z+]+:\/\//i, "").replace(/^[^@/]+@/, "");
  s = s.replace(/:\d+\//, "/").replace(/\.git\/?$/, "").replace(/\/+$/, "");
  return s.toLowerCase();
}

/** Path of this clone's `info/exclude`, which Git never commits. Null outside Git. */
export function excludeFile(root: string): string | null {
  const out = git(root, ["rev-parse", "--git-path", "info/exclude"]);
  if (!out) return null;
  return isAbsolute(out) ? out : resolve(root, out);
}

/** Paths among `paths` that Git already tracks; exclude rules do not untrack them. */
export function trackedPaths(root: string, paths: string[]): string[] {
  if (!paths.length) return [];
  const out = git(root, ["ls-files", "--", ...paths]);
  return out ? out.split("\n").filter(Boolean) : [];
}
