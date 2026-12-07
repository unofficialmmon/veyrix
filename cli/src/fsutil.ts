import { isUtf8 } from "node:buffer";
import { createHash, randomBytes } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

export const toPosix = (p: string): string => p.split(sep).join("/");

/** True when both paths name the same folder, after following links (macOS /tmp → /private/tmp). */
export function sameDir(a: string, b: string): boolean {
  const real = (p: string) => { try { return realpathSync.native(p); } catch { return resolve(p); } };
  return real(a) === real(b);
}

/** Decode for inspection only. Keep the original bytes for copying and hashing. */
export function decodeSkillText(bytes: Buffer): string {
  const text = bytes.toString("utf8");
  return text.startsWith("\uFEFF") && isUtf8(bytes) && !bytes.includes(0) ? text.slice(1) : text;
}

export function sha256(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/** What is at a path, without following links. */
export type Entry = { type: "missing" } | { type: "file"; sha: string } | { type: "dir" } | { type: "link" };

export function entryAt(path: string): Entry {
  let st;
  try {
    st = lstatSync(path);
  } catch {
    return { type: "missing" };
  }
  if (st.isSymbolicLink()) return { type: "link" };
  if (st.isDirectory()) return { type: "dir" };
  return { type: "file", sha: sha256(readFileSync(path)) };
}

/** All regular files below a folder as sorted POSIX paths relative to it. Links are not followed. */
export function listFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const st = lstatSync(full);
      if (st.isSymbolicLink()) out.push(toPosix(relative(root, full)));
      else if (st.isDirectory()) walk(full);
      else out.push(toPosix(relative(root, full)));
    }
  };
  walk(root);
  return out.sort();
}

export function writeFileAtomic(path: string, data: Buffer | string, mode = 0o644): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = join(dirname(path), `.veyrix-${randomBytes(6).toString("hex")}.tmp`);
  writeFileSync(tmp, data, { mode });
  renameSync(tmp, path);
}

export function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export function writeJson(path: string, value: unknown): void {
  writeFileAtomic(path, JSON.stringify(value, null, 2) + "\n");
}

/** Python-compatible canonical JSON (sorted keys, two-space indent), as tools/check_catalog.py writes it. */
export function canonical(value: unknown): string {
  const sort = (v: unknown): unknown => Array.isArray(v) ? v.map(sort) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sort((v as Record<string, unknown>)[k])])) : v;
  return JSON.stringify(sort(value), null, 2) + "\n";
}

/** Removes empty folders from `start` upward, stopping at (not removing) `stop`. */
export function pruneEmptyDirs(start: string, stop: string): void {
  let dir = start;
  while (dir.startsWith(stop) && dir !== stop) {
    try {
      rmdirSync(dir);
    } catch {
      return;
    }
    dir = dirname(dir);
  }
}
