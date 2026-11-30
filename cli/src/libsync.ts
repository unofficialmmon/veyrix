import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { git, runGit } from "./gitlib.js";
import { VeyrixError } from "./library.js";
import { isLibrary } from "./machine.js";
import { toPosix } from "./fsutil.js";

/**
 * A library is "managed" when Veyrix cloned it (machine.sync === "git"). Only managed libraries get
 * automatic commits; a folder the user points at (for example a development checkout) is never committed.
 */
export interface LibraryStatus {
  managed: boolean;
  branch: string | null;
  /** Local commits not pushed yet. */
  ahead: number;
  /** Remote commits not pulled yet (as of the last fetch). */
  behind: number;
  /** Uncommitted paths in the library, other than ours. */
  dirty: string[];
  remote: string | null;
}

export function cloneLibrary(url: string, dest: string): void {
  if (existsSync(dest)) throw new VeyrixError("LIBRARY_EXISTS", `Folder already exists: ${dest}`, "Use it as the library, or move it away and try again.");
  mkdirSync(dirname(dest), { recursive: true });
  git(dirname(dest), ["clone", "--quiet", url, dest], "Downloading the library", 600_000);
  if (!isLibrary(dest)) {
    throw new VeyrixError("LIBRARY_INVALID", `Downloaded, but there is no skills/ folder in ${dest}`, "Check that the address points at the veyrix repository.");
  }
}

/**
 * Changed paths from `git status --porcelain -z`. The NUL-separated form keeps each entry's leading
 * status columns intact (runGit trims output) and needs no unquoting.
 */
function changedPaths(lib: string, pathspec: string[] = []): string[] {
  const raw = spawnSync("git", ["status", "--porcelain", "-z", "--", ...pathspec], { cwd: lib, encoding: "utf8" }).stdout ?? "";
  const out: string[] = [];
  const parts = raw.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]!;
    if (entry.length < 4) continue;
    out.push(entry.slice(3));
    if (entry[0] === "R" || entry[0] === "C") i++; // renames carry the old path as the next entry
  }
  return out;
}

export function libraryStatus(lib: string, managed: boolean): LibraryStatus {
  const branch = runGit(lib, ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (!branch.ok) return { managed, branch: null, ahead: 0, behind: 0, dirty: [], remote: null };
  const remote = runGit(lib, ["remote", "get-url", "origin"]);
  const counts = runGit(lib, ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"]);
  const [ahead, behind] = counts.ok ? counts.out.split(/\s+/).map(Number) : [0, 0];
  const dirty = changedPaths(lib);
  return { managed, branch: branch.out, ahead: ahead ?? 0, behind: behind ?? 0, dirty, remote: remote.ok ? remote.out : null };
}

export interface SyncResult {
  pulled: number;
  pushed: number;
}

/** Fetch, fast-forward only, then push local commits. Never merges or rebases on its own. */
export function syncLibrary(lib: string): SyncResult {
  // Selections saved while a commit could not be made (for example, no Git identity yet) are committed first.
  const pending = changedPaths(lib, ["projects", "global.json"]).map((p) => join(lib, ...p.split("/")));
  commitLibraryFiles(lib, true, pending, "veyrix: record pending project selections");
  git(lib, ["fetch", "--quiet", "origin"], "Checking the library for updates");
  const before = libraryStatus(lib, true);
  let pulled = 0;
  if (before.behind > 0) {
    if (before.ahead > 0) {
      // Local commits that only record project selections replay cleanly on top of the remote: each file
      // belongs to one project. Anything else, or a conflict, is left for the user.
      const touched = runGit(lib, ["diff", "--name-only", "@{upstream}...HEAD"]).out.split("\n").filter(Boolean);
      const onlySelections = touched.length > 0 && touched.every((f) => f.startsWith("projects/") || f === "global.json");
      const rebased = onlySelections && runGit(lib, ["rebase", "--quiet", "@{upstream}"]).ok;
      if (!rebased) {
        if (onlySelections) runGit(lib, ["rebase", "--abort"]);
        throw new VeyrixError("LIBRARY_DIVERGED", "This PC and the remote library both have new commits", `Resolve it in ${lib} with git pull --rebase, then sync again.`);
      }
    } else {
      git(lib, ["merge", "--ff-only", "--quiet", "@{upstream}"], "Updating the library");
    }
    pulled = before.behind;
  }
  const ahead = before.behind > 0 && before.ahead > 0 ? libraryStatus(lib, true).ahead : before.ahead;
  let pushed = 0;
  if (ahead > 0) {
    git(lib, ["push", "--quiet", "origin", "HEAD"], "Uploading library changes");
    pushed = ahead;
  }
  return { pulled, pushed };
}

/**
 * Commits only the given library files. Other uncommitted changes in the library stay untouched.
 * Returns false (and commits nothing) for an unmanaged library or when nothing changed.
 */
export function commitLibraryFiles(lib: string, managed: boolean, files: string[], message: string): boolean {
  if (!managed || !files.length) return false;
  const rels = files.map((f) => toPosix(relative(lib, f)));
  git(lib, ["add", "--", ...rels], "Recording the change in the library");
  const staged = runGit(lib, ["diff", "--cached", "--quiet", "--", ...rels]);
  if (staged.ok) return false;
  git(lib, ["commit", "--quiet", "-m", message, "--", ...rels], "Committing to the library");
  return true;
}

export const projectsDir = (lib: string): string => join(lib, "projects");
