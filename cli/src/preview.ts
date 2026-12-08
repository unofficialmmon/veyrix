import { join } from "node:path";
import { rmSync } from "node:fs";
import { readJson, sha256, writeJson } from "./fsutil.js";
import type { Plan } from "./plan.js";
import { veyrixHome } from "./platform.js";

/**
 * Binds `--yes` to the preview the user saw. A preview records a digest of its plan; a `--yes` run of the
 * same command within the hour stops when its plan differs (the library changed in between: another
 * session, a pull). Without a recent preview, `--yes` applies as before.
 */
const TTL_MS = 60 * 60 * 1000;

interface Seen { key: string; digest: string; at: number }

const fileFor = (key: string) => join(veyrixHome(), "previews", `${sha256(key).slice(0, 16)}.json`);

export function planDigest(p: Plan, selection: unknown): string {
  const ops = p.ops.map((o) => [o.kind, o.path, o.kind === "write" ? o.sha : o.kind === "link" ? o.target : ""]);
  return sha256(JSON.stringify({ selection, ops, next: p.next }));
}

export function rememberPreview(key: string, digest: string): void {
  writeJson(fileFor(key), { key, digest, at: Date.now() } satisfies Seen);
}

/**
 * True when `--yes` may apply: no recent preview of this command, or the same plan. When the plan
 * differs, the new plan becomes the preview, so running `--yes` again applies what was just shown.
 */
export function matchesPreview(key: string, digest: string): boolean {
  const seen = readJson<Seen>(fileFor(key));
  if (!seen || seen.key !== key || Date.now() - seen.at > TTL_MS || seen.digest === digest) return true;
  rememberPreview(key, digest);
  return false;
}

export function forgetPreview(key: string): void {
  rmSync(fileFor(key), { force: true });
}
