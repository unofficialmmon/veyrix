import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, symlinkSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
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
      throw new VeyrixError("BLOCKED", `홈 폴더의 경로 ${plan.conflicts.length}개는 Veyrix가 만든 것이 아닙니다`, "Veyrix는 다른 도구가 설치한 파일을 바꾸지 않습니다. 직접 옮기거나 지우세요. 또는 해당 Skill·에이전트를 빼세요.");
    }
    throw new VeyrixError("BLOCKED", `충돌 ${plan.conflicts.length}건이 있어 업무 PC에서는 이 변경을 멈춥니다`, "충돌한 Skill을 선택에서 빼거나, 개인 PC 모드로 바꾸세요.");
  }
  if (plan.noop) return { applied: false, record: null, changes: 0 };
  const root = plan.root;
  const abs = (p: string) => join(root, ...p.split("/"));
  if (JSON.stringify(readState(root)) !== JSON.stringify(plan.prev)) {
    throw new VeyrixError("CHANGED", "미리보기 뒤에 프로젝트가 바뀌었습니다", "명령을 다시 실행해 새 미리보기를 확인하세요.");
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
    throw new VeyrixError("APPLY_FAILED", `적용이 멈췄습니다: ${(e as Error).message}`,
      rolledBack ? `변경을 원래대로 돌렸습니다. 백업은 ${dir}에 남아 있습니다.`
        : `원래대로 돌리지 못했습니다. 프로젝트가 일부만 바뀌었을 수 있습니다. ${join(dir, "record.json")}에 적힌 파일을 ${join(dir, "files")}에서 복원하세요.`);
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
    // Only the Veyrix block goes back; lines the user added after the apply stay.
    const current = existsSync(record.excludePath) ? readFileSync(record.excludePath, "utf8") : "";
    const restored = withBlock(current, record.prevState?.exclude ?? []);
    if (record.prevExclude === null && restored.trim() === "") rmSync(record.excludePath, { force: true });
    else if (restored !== current) writeFileAtomic(record.excludePath, restored);
  }
  writeState(root, record.prevState);
}

/** Owned paths whose content or link target differs from what the apply wrote. */
function changedSince(root: string, state: State | null): string[] {
  if (!state) return [];
  const abs = (p: string) => join(root, ...p.split("/"));
  const files = Object.entries(state.files).filter(([p, sha]) => {
    const e = entryAt(abs(p));
    return e.type !== "file" || e.sha !== sha;
  });
  const links = Object.entries(state.links).filter(([p, target]) => {
    if (entryAt(abs(p)).type !== "link") return true;
    const dir = dirname(abs(p));
    return resolve(dir, readlinkSync(abs(p))) !== resolve(dir, target);
  });
  return [...files, ...links].map(([p]) => p).sort();
}

export interface UndoResult {
  undone: boolean;
  record: string | null;
}

/** Reverses the most recent apply in this project, if nothing Veyrix wrote changed since. */
export function undo(root: string): UndoResult {
  const base = backupsDir(root);
  const candidates = existsSync(base) ? readdirSync(base).sort().reverse() : [];
  for (const name of candidates) {
    const dir = join(base, name);
    const record = readJson<UndoRecord>(join(dir, "record.json"));
    if (!record || record.status !== "complete") continue;
    if (JSON.stringify(readState(root)) !== JSON.stringify(record.appliedState)) {
      throw new VeyrixError("UNDO_STALE", "마지막 적용 뒤에 프로젝트가 바뀌었습니다", "되돌리기는 가장 최근의 Veyrix 변경만 되돌립니다. 동기화로 선택을 다시 적용하세요.");
    }
    const changed = changedSince(root, record.appliedState);
    if (changed.length) {
      throw new VeyrixError("UNDO_STALE", `마지막 적용 뒤에 바뀐 파일이 있습니다: ${changed.slice(0, 5).join(", ")}${changed.length > 5 ? ` 외 ${changed.length - 5}개` : ""}`,
        "되돌리면 이 변경이 사라집니다. 아무것도 바꾸지 않았습니다. 변경을 옮기거나 원래대로 돌린 뒤 다시 실행하세요.");
    }
    reverse(record, dir);
    renameSync(join(dir, "record.json"), join(dir, "undone.json"));
    return { undone: true, record: dir };
  }
  return { undone: false, record: null };
}
