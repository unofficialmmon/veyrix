import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { listFiles, readJson, sha256, writeJson } from "./fsutil.js";
import { git } from "./gitlib.js";
import { SKILL_ID, VeyrixError } from "./library.js";
import { detectLicense, scanSkill, type ScanResult } from "./scan.js";

export interface SourceSpec {
  url: string;
  ref: string | null;
  /** Folder inside the repository; "" for the repository root. */
  path: string;
}

/**
 * Accepts `https://github.com/o/r/tree/<ref>/<path>`, `.../blob/<ref>/<path>/SKILL.md`,
 * `github.com/o/r/<path>[@ref]`, `o/r/<path>[@ref]`, or any Git URL plus --path/--ref.
 */
export function parseSource(spec: string, opts: { path?: string; ref?: string } = {}): SourceSpec {
  const s = spec.trim();
  const gh = /^https?:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/(tree|blob)\/([^/]+)\/?(.*)$/.exec(s);
  if (gh) {
    let path = gh[5]!.replace(/\/+$/, "");
    if (gh[3] === "blob" && path.endsWith("SKILL.md")) path = path.replace(/\/?SKILL\.md$/, "");
    return { url: `https://github.com/${gh[1]}/${gh[2]}.git`, ref: opts.ref ?? gh[4]!, path: opts.path ?? path };
  }
  const short = /^(?:github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)((?:\/[^@\s]+)*)(?:@([^\s]+))?$/.exec(s);
  if (short && !s.includes(":") && !s.startsWith(".") && !s.startsWith("/")) {
    return { url: `https://github.com/${short[1]}/${short[2]!.replace(/\.git$/, "")}.git`, ref: opts.ref ?? short[4] ?? null, path: opts.path ?? (short[3] ?? "").replace(/^\//, "") };
  }
  return { url: s, ref: opts.ref ?? null, path: opts.path ?? "" };
}

/** Fetches exactly one commit of the source into a temporary folder. */
function fetchSource(src: SourceSpec): { tmp: string; commit: string } {
  const tmp = mkdtempSync(join(tmpdir(), "veyrix2-src-"));
  try {
    git(tmp, ["init", "--quiet"], "Preparing the download");
    git(tmp, ["remote", "add", "origin", src.url], "Preparing the download");
    git(tmp, ["fetch", "--quiet", "--depth", "1", "origin", src.ref ?? "HEAD"], `Downloading ${src.url}${src.ref ? `@${src.ref}` : ""}`, 600_000);
    git(tmp, ["checkout", "--quiet", "FETCH_HEAD"], "Reading the download");
    return { tmp, commit: git(tmp, ["rev-parse", "HEAD"], "Reading the download") };
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

/** Latest commit of the source's ref without downloading files. */
export function remoteCommit(src: SourceSpec): string {
  const out = git(tmpdir(), ["ls-remote", src.url, src.ref ?? "HEAD"], `Checking ${src.url}`);
  const sha = out.split("\n").map((l) => l.split(/\s+/)).find((p) => p[0] && /^[0-9a-f]{40}$/.test(p[0]))?.[0];
  if (!sha) {
    if (src.ref && /^[0-9a-f]{40}$/.test(src.ref)) return src.ref; // pinned to a commit
    throw new VeyrixError("REF_NOT_FOUND", `No commit for ${src.ref ?? "HEAD"} at ${src.url}`, "Check the branch, tag or commit.");
  }
  return sha;
}

/** Where the library records each registered Skill's origin. Not deployed to projects. */
export const sourceFile = (lib: string, id: string): string => join(lib, "sources", `${id}.json`);

export interface SourceRecord {
  schema: 1;
  id: string;
  repository: string;
  ref: string | null;
  commit: string;
  path: string;
  license: string | null;
  licenseFile: string | null;
  files: Record<string, string>;
  capabilities: string[];
  allowed: string[];
  added: string;
  /** False for Skills Veyrix wrapped or adapted: re-downloading the upstream would drop that work. */
  updatable?: boolean;
  /** Where the record came from, e.g. "v1-catalog:wrapped". */
  origin?: string;
}

export interface Review {
  id: string;
  source: SourceSpec;
  commit: string;
  files: number;
  bytes: number;
  license: string | null;
  licenseFile: string | null;
  scan: ScanResult;
  /** Block-level findings not explicitly allowed. */
  blocking: string[];
  changes?: { added: string[]; removed: string[]; changed: string[] };
  /** Update only: the source still points at the recorded commit. */
  upToDate?: boolean;
  written: string[];
}

const LICENSE_NAMES = /^(LICEN[CS]E|COPYING)(\.(md|txt))?$/i;
function findLicense(dir: string): string | null {
  try {
    return readdirSync(dir).find((n) => LICENSE_NAMES.test(n) && statSync(join(dir, n)).isFile()) ?? null;
  } catch {
    return null;
  }
}

function prepare(src: SourceSpec, id: string | undefined, allow: string[]) {
  const { tmp, commit } = fetchSource(src);
  const dir = src.path ? join(tmp, ...src.path.split("/")) : tmp;
  if (!existsSync(join(dir, "SKILL.md"))) {
    rmSync(tmp, { recursive: true, force: true });
    throw new VeyrixError("NOT_A_SKILL", `No SKILL.md at ${src.path || "the repository root"}`, "Point at the folder that contains SKILL.md (use --path).");
  }
  const fm = /^name:\s*["']?([a-z0-9-]+)["']?\s*$/m.exec(readFileSync(join(dir, "SKILL.md"), "utf8"));
  const skillId = id ?? fm?.[1] ?? basename(dir).toLowerCase();
  if (!SKILL_ID.test(skillId)) {
    rmSync(tmp, { recursive: true, force: true });
    throw new VeyrixError("SKILL_ID", `Invalid Skill ID: ${skillId}`, "Pass --id with lowercase letters, digits and hyphens.");
  }
  rmSync(join(dir, ".git"), { recursive: true, force: true });
  const scan = scanSkill(dir, skillId);
  const own = findLicense(dir);
  const rootLicense = own ? null : findLicense(tmp);
  const licenseFile = own ?? (rootLicense ? "LICENSE.source.txt" : null);
  const license = own ? detectLicense(readFileSync(join(dir, own), "utf8")) : rootLicense ? detectLicense(readFileSync(join(tmp, rootLicense), "utf8")) : null;
  const files = listFiles(dir).filter((f) => !f.startsWith(".git/"));
  const bytes = files.reduce((n, f) => n + statSync(join(dir, ...f.split("/"))).size, 0);
  const blocking = [...new Set(scan.findings.filter((f) => f.severity === "block" && !allow.includes(f.code)).map((f) => f.code))];
  return { tmp, dir, commit, skillId, scan, licenseFile, license, rootLicense, files, bytes, blocking };
}

function install(lib: string, p: ReturnType<typeof prepare>, src: SourceSpec, allow: string[]): string[] {
  const target = join(lib, "skills", p.skillId);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const rel of p.files) {
    const to = join(target, ...rel.split("/"));
    mkdirSync(dirname(to), { recursive: true });
    cpSync(join(p.dir, ...rel.split("/")), to);
    chmodSync(to, 0o644); // the library distributes files, never executables
  }
  if (p.rootLicense) { cpSync(join(p.tmp, p.rootLicense), join(target, "LICENSE.source.txt")); chmodSync(join(target, "LICENSE.source.txt"), 0o644); }
  const record: SourceRecord = {
    schema: 1, id: p.skillId, repository: src.url, ref: src.ref, commit: p.commit, path: src.path,
    license: p.license, licenseFile: p.licenseFile,
    files: Object.fromEntries(listFiles(target).map((f) => [f, sha256(readFileSync(join(target, ...f.split("/"))))])),
    capabilities: p.scan.capabilities, allowed: allow.filter((a) => p.scan.findings.some((f) => f.code === a)),
    added: new Date().toISOString(),
  };
  writeJson(sourceFile(lib, p.skillId), record);
  return [target, sourceFile(lib, p.skillId)];
}

function reviewOf(p: ReturnType<typeof prepare>, src: SourceSpec): Review {
  return { id: p.skillId, source: src, commit: p.commit, files: p.files.length, bytes: p.bytes, license: p.license, licenseFile: p.licenseFile, scan: p.scan, blocking: p.blocking, written: [] };
}

/** Downloads, scans and (unless `dryRun` or blocked) adds a Skill to the library. */
export function addSkill(lib: string, src: SourceSpec, opts: { id?: string; allow?: string[]; dryRun?: boolean } = {}): Review {
  const allow = opts.allow ?? [];
  const p = prepare(src, opts.id, allow);
  try {
    if (existsSync(join(lib, "skills", p.skillId))) {
      throw new VeyrixError("SKILL_EXISTS", `The library already has ${p.skillId}`, `Use veyrix2 library update ${p.skillId}, or pass --id to add it under another name.`);
    }
    const review = reviewOf(p, src);
    if (opts.dryRun || p.blocking.length) return review;
    review.written = install(lib, p, src, allow);
    return review;
  } finally {
    rmSync(p.tmp, { recursive: true, force: true });
  }
}

export function readSource(lib: string, id: string): SourceRecord | null {
  return readJson<SourceRecord>(sourceFile(lib, id));
}

export interface Outdated {
  id: string;
  ref: string | null;
  current: string;
  latest: string | null;
  error?: string;
}

/** Compares each registered Skill's commit with its source's current commit. Read-only. */
export function outdatedSkills(lib: string): Outdated[] {
  const dir = join(lib, "sources");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => n.endsWith(".json")).sort().map((n) => {
    const r = readJson<SourceRecord>(join(dir, n))!;
    if (r.updatable === false) return { id: r.id, ref: r.ref, current: r.commit, latest: null, error: `not updatable (${r.origin ?? "adapted"})` };
    try {
      return { id: r.id, ref: r.ref, current: r.commit, latest: remoteCommit({ url: r.repository, ref: r.ref, path: r.path }) };
    } catch (e) {
      return { id: r.id, ref: r.ref, current: r.commit, latest: null, error: (e as Error).message };
    }
  });
}

/** Re-downloads a registered Skill from its recorded source and replaces it after the same scan. */
export function updateSkill(lib: string, id: string, opts: { ref?: string; allow?: string[]; dryRun?: boolean } = {}): Review {
  const rec = readSource(lib, id);
  if (!rec) throw new VeyrixError("NO_SOURCE", `No source record for ${id}`, "Only Skills added with veyrix2 library add can be updated this way.");
  if (rec.updatable === false) {
    throw new VeyrixError("NOT_UPDATABLE", `${id} was wrapped or adapted by Veyrix (${rec.origin ?? "adapted"})`, "Re-downloading the upstream would drop that work; review and replace it by hand.");
  }
  const src: SourceSpec = { url: rec.repository, ref: opts.ref ?? rec.ref, path: rec.path };
  const allow = opts.allow ?? rec.allowed;
  const p = prepare(src, id, allow);
  try {
    const review = reviewOf(p, src);
    const next = new Map(p.files.map((f) => [f, sha256(readFileSync(join(p.dir, ...f.split("/"))))]));
    if (p.rootLicense) next.set("LICENSE.source.txt", sha256(readFileSync(join(p.tmp, p.rootLicense))));
    const prev = rec.files;
    review.changes = {
      added: [...next.keys()].filter((f) => !(f in prev)),
      removed: Object.keys(prev).filter((f) => !next.has(f)),
      changed: [...next.keys()].filter((f) => f in prev && prev[f] !== next.get(f)),
    };
    review.upToDate = p.commit === rec.commit;
    const unchanged = review.upToDate || (!review.changes.added.length && !review.changes.removed.length && !review.changes.changed.length);
    if (opts.dryRun || p.blocking.length || unchanged) return review;
    review.written = install(lib, p, src, allow);
    return review;
  } finally {
    rmSync(p.tmp, { recursive: true, force: true });
  }
}

interface V1Entry {
  status?: string;
  origin?: { repository?: string; commit?: string; path?: string };
  upstream?: { source?: string; sourceType?: string; revision?: string; upstreamPath?: string | null; license?: string };
  intake?: { kind?: string } | null;
}

export interface ImportResult {
  written: string[];
  updatable: number;
  fixed: number;
  skipped: string[];
}

/**
 * One-time conversion of the v1 catalog (catalog/skills.json, catalog/additions.json) into Veyrix 2
 * sources/<id>.json records. Byte-identical upstream snapshots become updatable; wrapped, adapted and
 * locally written Skills are recorded as not updatable. Existing records are kept.
 */
export function importV1Catalog(lib: string): ImportResult {
  const entries: Record<string, V1Entry> = {};
  for (const f of ["skills.json", "additions.json"]) Object.assign(entries, readJson<{ skills?: Record<string, V1Entry> }>(join(lib, "catalog", f))?.skills ?? {});
  const result: ImportResult = { written: [], updatable: 0, fixed: 0, skipped: [] };
  for (const [id, e] of Object.entries(entries).sort(([a], [b]) => a.localeCompare(b))) {
    const dir = join(lib, "skills", id);
    if (!existsSync(dir) || existsSync(sourceFile(lib, id))) { result.skipped.push(id); continue; }
    const src = e.upstream?.source ?? "";
    const github = /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(src);
    let kind = e.intake?.kind ?? e.upstream?.sourceType ?? "unknown";
    let path = (e.upstream?.upstreamPath ?? e.origin?.path ?? "").replace(/\/+$/, "");
    if (path === "SKILL.md" || path.endsWith("/SKILL.md")) {
      // v1 took a single file, not the folder: re-downloading the folder would add unrelated files.
      path = path.replace(/\/?SKILL\.md$/, "");
      kind = "single-file";
    }
    const updatable = github && (kind === "preserved" || kind === "external");
    const record: SourceRecord = {
      schema: 1, id, repository: github ? src : src || (e.origin?.repository ?? "unknown"), ref: null,
      commit: e.upstream?.revision ?? e.origin?.commit ?? "unknown", path,
      license: e.upstream?.license ?? null, licenseFile: existsSync(join(dir, "LICENSE.source.txt")) ? "LICENSE.source.txt" : null,
      files: Object.fromEntries(listFiles(dir).map((f) => [f, sha256(readFileSync(join(dir, ...f.split("/"))))])),
      capabilities: [], allowed: [], added: "v1-catalog", updatable, origin: `v1-catalog:${kind}`,
    };
    writeJson(sourceFile(lib, id), record);
    result.written.push(id);
    if (updatable) result.updatable++; else result.fixed++;
  }
  return result;
}
