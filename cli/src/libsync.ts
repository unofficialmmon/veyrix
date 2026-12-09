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
  if (existsSync(dest)) throw new VeyrixError("LIBRARY_EXISTS", `폴더가 이미 있습니다: ${dest}`, "그 폴더를 보관함으로 쓰거나, 다른 곳으로 옮긴 뒤 다시 시도하세요.");
  mkdirSync(dirname(dest), { recursive: true });
  git(dirname(dest), ["clone", "--quiet", url, dest], "보관함 받기", 600_000);
  if (!isLibrary(dest)) {
    throw new VeyrixError("LIBRARY_INVALID", `받았지만 ${dest}에 skills/ 폴더가 없습니다`, "주소가 veyrix 저장소를 가리키는지 확인하세요.");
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

/** Library paths Veyrix commits: selections, `library add/update`, and `eval` results. */
const VEYRIX_PREFIXES = ["projects/", "skills/", "sources/", "evals/results/"];
const VEYRIX_FILES = ["global.json", "catalog/quality.json"];
const isVeyrixWrite = (f: string): boolean => VEYRIX_FILES.includes(f) || VEYRIX_PREFIXES.some((p) => f.startsWith(p));

export interface SyncResult {
  pulled: number;
  pushed: number;
  /** Preview only: remote commits a real sync would pull, local commits and pending selections it would push. */
  incoming?: number;
  outgoing?: number;
  preview?: true;
}

/** Veyrix's own commit subjects; only these are replayed onto the remote automatically. */
const VEYRIX_SUBJECT = /^veyrix: /;

/**
 * Fetch, then fast-forward (or replay Veyrix's own commits) and push local commits.
 * A preview only fetches and counts: it commits, pulls and pushes nothing.
 */
export function syncLibrary(lib: string, opts: { preview?: boolean } = {}): SyncResult {
  const pendingSpec = ["projects", "global.json"];
  if (opts.preview) {
    git(lib, ["fetch", "--quiet", "origin"], "보관함 업데이트 확인");
    const st = libraryStatus(lib, true);
    const pending = changedPaths(lib, pendingSpec).length;
    return { pulled: 0, pushed: 0, incoming: st.behind, outgoing: st.ahead + (pending ? 1 : 0), preview: true };
  }
  // Selections saved while a commit could not be made (for example, no Git identity yet) are committed first.
  const pending = changedPaths(lib, pendingSpec).map((p) => join(lib, ...p.split("/")));
  commitLibraryFiles(lib, true, pending, "veyrix: record pending project selections");
  git(lib, ["fetch", "--quiet", "origin"], "보관함 업데이트 확인");
  const before = libraryStatus(lib, true);
  let pulled = 0;
  if (before.behind > 0) {
    const modified = runGit(lib, ["diff", "--name-only", "HEAD"]).out.split("\n").filter(Boolean);
    if (modified.length) {
      throw new VeyrixError("LIBRARY_DIRTY", `보관함에 커밋하지 않은 변경이 있어 원격 변경을 받을 수 없습니다: ${modified.slice(0, 5).join(", ")}`,
        `${lib}에서 그 변경을 커밋하거나 되돌린 뒤 다시 동기화하세요.`);
    }
    if (before.ahead > 0) {
      // Local commits Veyrix made itself (by subject) that touch only what Veyrix commits (selections,
      // registered Skills and their sources, evaluation results) are replayed on top of the remote.
      // Anything else, or a conflict, is left for the user.
      const touched = runGit(lib, ["diff", "--name-only", "@{upstream}...HEAD"]).out.split("\n").filter(Boolean);
      const subjects = runGit(lib, ["log", "--format=%s", "@{upstream}..HEAD"]).out.split("\n").filter(Boolean);
      const onlyVeyrix = touched.length > 0 && touched.every(isVeyrixWrite) && subjects.every((t) => VEYRIX_SUBJECT.test(t));
      const rebased = onlyVeyrix && runGit(lib, ["rebase", "--quiet", "@{upstream}"]).ok;
      if (!rebased) {
        if (onlyVeyrix) runGit(lib, ["rebase", "--abort"]);
        throw new VeyrixError("LIBRARY_DIVERGED", "이 PC와 원격 보관함 양쪽에 새 커밋이 있습니다", `${lib}에서 git pull --rebase로 해결한 뒤 다시 동기화하세요.`);
      }
    } else {
      git(lib, ["merge", "--ff-only", "--quiet", "@{upstream}"], "보관함 업데이트");
    }
    pulled = before.behind;
  }
  const ahead = before.behind > 0 && before.ahead > 0 ? libraryStatus(lib, true).ahead : before.ahead;
  let pushed = 0;
  if (ahead > 0) {
    git(lib, ["push", "--quiet", "origin", "HEAD"], "보관함 변경 올리기");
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
  // A removed path is staged only if Git knew it; an untracked file that is already gone has nothing to record.
  const rels = files.map((f) => toPosix(relative(lib, f)))
    .filter((r) => existsSync(join(lib, r)) || runGit(lib, ["ls-files", "--error-unmatch", "--", r]).ok);
  if (!rels.length) return false;
  git(lib, ["add", "--", ...rels], "보관함에 변경 기록");
  const staged = runGit(lib, ["diff", "--cached", "--quiet", "--", ...rels]);
  if (staged.ok) return false;
  git(lib, ["commit", "--quiet", "-m", message, "--", ...rels], "보관함에 커밋");
  return true;
}

export const projectsDir = (lib: string): string => join(lib, "projects");
