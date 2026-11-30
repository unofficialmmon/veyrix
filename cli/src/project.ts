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
