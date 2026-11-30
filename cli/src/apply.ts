import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, symlinkSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { withBlock } from "./exclude.js";
import { entryAt, pruneEmptyDirs, sha256, writeFileAtomic, writeJson, readJson } from "./fsutil.js";
import { VeyrixError } from "./library.js";
import type { Plan } from "./plan.js";
import { veyrixHome } from "./platform.js";
import { STATE_DIR, readState, type State } from "./state.js";

type Backup =
  | { path: string; type: "file"; file: string }
  | { path: string; type: "tree"; file: string }
  | { path: string; type: "link"; target: string };

/** Everything needed to reverse one apply. Stored in ~/.veyrix/backups/<project>/<time>/record.json. */
interface UndoRecord {
  schema: 1;
  root: string;
  status: "started" | "complete";
  createdFiles: string[];
  createdLinks: string[];
  backups: Backup[];
  excludePath: string | null;
  prevExclude: string | null;
  prevState: State | null;
  appliedState: State | null;
}

const projectId = (root: string) => sha256(root).slice(0, 16);
const backupsDir = (root: string) => join(veyrixHome(), "backups", projectId(root));
/** Junctions store absolute targets; relative targets are directory symlinks. */
const linkType = (junction: boolean) => (junction ? "junction" : "dir");
const isAbsoluteTarget = (t: string) => /^([a-zA-Z]:[\\/]|\\\\|\/)/.test(t);

export interface ApplyResult {
  applied: boolean;
  record: string | null;
  changes: number;
}

/** Applies a plan: backs up whatever it replaces, then writes. Rolls back on failure. */
export function apply(plan: Plan): ApplyResult {
  if (plan.blocked) {
    if (plan.input.scope === "global") {
      throw new VeyrixError("BLOCKED", `${plan.conflicts.length} path(s) in your home folder are not Veyrix's`, "Veyrix never replaces files other tools installed there. Move or remove them yourself, or leave that Skill or agent out.");
    }
    throw new VeyrixError("BLOCKED", `${plan.conflicts.length} conflict(s) stop this change on a work PC`, "Remove the conflicting Skill from the selection, or mark this project as personal.");
  }
  if (plan.noop) return { applied: false, record: null, changes: 0 };
  const root = plan.root;
  const abs = (p: string) => join(root, ...p.split("/"));
  if (JSON.stringify(readState(root)) !== JSON.stringify(plan.prev)) {
    throw new VeyrixError("CHANGED", "The project changed after the preview", "Run the command again to see a fresh preview.");
  }

  const dir = join(backupsDir(root), new Date().toISOString().replace(/[:.]/g, "-"));
  mkdirSync(join(dir, "files"), { recursive: true });
  const record: UndoRecord = {
    schema: 1, root, status: "started", createdFiles: [], createdLinks: [], backups: [],
    excludePath: plan.excludePath,
    prevExclude: plan.excludePath && existsSync(plan.excludePath) ? readFileSync(plan.excludePath, "utf8") : null,
    prevState: plan.prev, appliedState: plan.next,
  };

  // Back up every existing path an operation removes or replaces. A replaced tree covers its children.
  const covered: string[] = [];
  const backup = (p: string) => {
    if (covered.some((c) => p === c || p.startsWith(c + "/"))) return;
    const e = entryAt(abs(p));
    if (e.type === "missing") return;
    const file = String(record.backups.length);
    if (e.type === "link") record.backups.push({ path: p, type: "link", target: readlinkSync(abs(p)) });
    else if (e.type === "dir") { cpSync(abs(p), join(dir, "files", file), { recursive: true, verbatimSymlinks: true }); record.backups.push({ path: p, type: "tree", file }); }
    else { cpSync(abs(p), join(dir, "files", file)); record.backups.push({ path: p, type: "file", file }); }
    covered.push(p);
  };
  for (const op of plan.ops) if (op.kind !== "link") backup(op.path);
  writeJson(join(dir, "record.json"), record);

  try {
    for (const op of plan.ops) {
      const target = abs(op.path);
      const stop = root; // rmdir removes only empty folders, so folders holding user files stay
      if (op.kind === "deleteTree") { rmSync(target, { recursive: true, force: true }); pruneEmptyDirs(dirname(target), stop); }
      else if (op.kind === "delete" || op.kind === "unlink") { if (entryAt(target).type !== "missing") unlinkSync(target); pruneEmptyDirs(dirname(target), stop); }
    }
    for (const op of plan.ops) {
      if (op.kind === "write") {
        const existed = entryAt(abs(op.path)).type !== "missing";
        writeFileAtomic(abs(op.path), op.data !== undefined ? Buffer.from(op.data, "utf8") : readFileSync(op.source));
        if (!existed) record.createdFiles.push(op.path);
      }
    }
    for (const op of plan.ops) {
      if (op.kind === "link") {
        mkdirSync(dirname(abs(op.path)), { recursive: true });
        symlinkSync(op.target, abs(op.path), linkType(op.junction));
        record.createdLinks.push(op.path);
      }
    }
    if (plan.excludePath) {
      const current = record.prevExclude ?? "";
      const updated = withBlock(current, plan.next?.exclude ?? []);
      if (updated !== current) writeFileAtomic(plan.excludePath, updated);
    }
    writeState(root, plan.next);
    record.status = "complete";
    writeJson(join(dir, "record.json"), record);
  } catch (e) {
    let rolledBack = true;
    try { reverse(record, dir); } catch { rolledBack = false; }
    throw new VeyrixError("APPLY_FAILED", `Apply stopped: ${(e as Error).message}`,
      rolledBack ? `Changes were rolled back. Backups stay in ${dir}.`
        : `Rolling back also failed; the project may be half-changed. Restore the files listed in ${join(dir, "record.json")} from ${join(dir, "files")}.`);
  }
  return { applied: true, record: dir, changes: plan.ops.length };
}

function writeState(root: string, state: State | null): void {
  const path = join(root, STATE_DIR, "state.json");
  if (state) writeJson(path, state);
  else { rmSync(path, { force: true }); pruneEmptyDirs(join(root, STATE_DIR), root); }
}

function reverse(record: UndoRecord, dir: string): void {
  const root = record.root;
  const abs = (p: string) => join(root, ...p.split("/"));
  for (const p of [...record.createdLinks, ...record.createdFiles].reverse()) {
    if (entryAt(abs(p)).type !== "missing") unlinkSync(abs(p));
    pruneEmptyDirs(dirname(abs(p)), root);
  }
  for (const b of record.backups) {
    const target = abs(b.path);
    if (entryAt(target).type !== "missing") rmSync(target, { recursive: true, force: true });
    mkdirSync(dirname(target), { recursive: true });
    if (b.type === "link") symlinkSync(b.target, target, linkType(process.platform === "win32" && isAbsoluteTarget(b.target)));
    else cpSync(join(dir, "files", b.file), target, { recursive: true, verbatimSymlinks: true });
  }
  if (record.excludePath) {
    if (record.prevExclude === null) rmSync(record.excludePath, { force: true });
    else writeFileAtomic(record.excludePath, record.prevExclude);
  }
  writeState(root, record.prevState);
}

export interface UndoResult {
  undone: boolean;
  record: string | null;
}

/** Reverses the most recent apply in this project, if nothing changed since. */
export function undo(root: string): UndoResult {
  const base = backupsDir(root);
  const candidates = existsSync(base) ? readdirSync(base).sort().reverse() : [];
  for (const name of candidates) {
    const dir = join(base, name);
    const record = readJson<UndoRecord>(join(dir, "record.json"));
    if (!record || record.status !== "complete") continue;
    if (JSON.stringify(readState(root)) !== JSON.stringify(record.appliedState)) {
      throw new VeyrixError("UNDO_STALE", "The project changed after the last apply", "Undo only reverses the most recent Veyrix change. Use sync to set the selection again.");
    }
    reverse(record, dir);
    renameSync(join(dir, "record.json"), join(dir, "undone.json"));
    return { undone: true, record: dir };
  }
  return { undone: false, record: null };
}
