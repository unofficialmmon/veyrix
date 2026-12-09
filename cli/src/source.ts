import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { canonical, listFiles, readJson, sha256, toPosix, writeFileAtomic, writeJson } from "./fsutil.js";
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
    git(tmp, ["init", "--quiet"], "받기 준비");
    git(tmp, ["remote", "add", "origin", src.url], "받기 준비");
    git(tmp, ["fetch", "--quiet", "--depth", "1", "origin", src.ref ?? "HEAD"], `${src.url}${src.ref ? `@${src.ref}` : ""} 받기`, 600_000);
    // Never create filesystem links in the checkout. Use Git modes, not placeholder bytes, below.
    git(tmp, ["-c", "core.symlinks=false", "checkout", "--quiet", "FETCH_HEAD"], "받은 내용 읽기");
    return { tmp, commit: git(tmp, ["rev-parse", "HEAD"], "받은 내용 읽기") };
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

/** Latest commit of the source's ref without downloading files. */
export function remoteCommit(src: SourceSpec): string {
  const out = git(tmpdir(), ["ls-remote", src.url, src.ref ?? "HEAD"], `${src.url} 확인`);
  const sha = out.split("\n").map((l) => l.split(/\s+/)).find((p) => p[0] && /^[0-9a-f]{40}$/.test(p[0]))?.[0];
  if (!sha) {
    if (src.ref && /^[0-9a-f]{40}$/.test(src.ref)) return src.ref; // pinned to a commit
    throw new VeyrixError("REF_NOT_FOUND", `${src.url}에서 ${src.ref ?? "HEAD"}의 커밋을 찾을 수 없습니다`, "브랜치, 태그, 커밋을 확인하세요.");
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
  /** Update only: the recorded source this update replaces (`--source`). */
  movedFrom?: SourceSpec;
  /** Update only: the files were already current; only sources/<id>.json changed. */
  recordOnly?: boolean;
  written: string[];
}

const LICENSE_NAMES = /^(LICEN[CS]E|COPYING)(\.(md|txt))?$/i;
/** Read paths from the pinned Git tree, independent of how the OS represents links. */
function treeFiles(tmp: string, folder: string, recursive: boolean) {
  const entries = git(tmp, ["--literal-pathspecs", "ls-tree", recursive ? "-rz" : "-z", "HEAD", "--", folder || "."], "원본 파일 목록 읽기");
  const prefix = folder ? folder + "/" : "";
  const files: string[] = [];
  const links: string[] = [];
  for (const entry of entries.split("\0")) {
    const path = entry.slice(entry.indexOf("\t") + 1);
    if (!path.startsWith(prefix)) continue;
    if (entry.startsWith("120000 ")) links.push(path.slice(prefix.length));
    else if (entry.startsWith("100644 ") || entry.startsWith("100755 ")) files.push(path.slice(prefix.length));
  }
  return { files: files.sort(), links };
}

function prepare(src: SourceSpec, id: string | undefined, allow: string[]) {
  const { tmp, commit } = fetchSource(src);
  try {
    const dir = join(tmp, src.path);
    const folder = toPosix(relative(tmp, dir));
    const { files, links } = treeFiles(tmp, folder, true);
    if (!files.includes("SKILL.md")) {
      throw new VeyrixError("NOT_A_SKILL", `${src.path || "저장소 루트"}에 일반 파일 SKILL.md가 없습니다`, "링크가 아닌 SKILL.md가 있는 폴더를 지정하세요 (--path 사용).");
    }
    const fm = /^name:\s*["']?([a-z0-9-]+)["']?\s*$/m.exec(readFileSync(join(dir, "SKILL.md"), "utf8"));
    const skillId = id ?? fm?.[1] ?? basename(dir).toLowerCase();
    if (!SKILL_ID.test(skillId)) {
      throw new VeyrixError("SKILL_ID", `올바르지 않은 Skill ID입니다: ${skillId}`, "--id에 소문자, 숫자, 하이픈만 쓰세요.");
    }
    const scan = scanSkill(dir, skillId, files);
    for (const path of links) scan.findings.push({ code: "skipped-link", severity: "warn", path, detail: "심볼릭 링크는 가져오지 않습니다." });
    const own = files.find(n => LICENSE_NAMES.test(n));
    const rootLicense = !own && folder ? treeFiles(tmp, "", false).files.find(n => LICENSE_NAMES.test(n)) : undefined;
    const licenseFile = own ?? (rootLicense ? "LICENSE.source.txt" : null);
    const license = own ? detectLicense(readFileSync(join(dir, own), "utf8")) : rootLicense ? detectLicense(readFileSync(join(tmp, rootLicense), "utf8")) : null;
    const bytes = files.reduce((n, f) => n + statSync(join(dir, ...f.split("/"))).size, 0);
    const blocking = [...new Set(scan.findings.filter((f) => f.severity === "block" && !allow.includes(f.code)).map((f) => f.code))];
    return { tmp, dir, commit, skillId, scan, licenseFile, license, rootLicense, files, bytes, blocking };
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

function install(lib: string, p: ReturnType<typeof prepare>, src: SourceSpec, allow: string[]): string[] {
  const target = join(lib, "skills", p.skillId);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const rel of p.files) {
    const to = join(target, ...rel.split("/"));
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(p.dir, ...rel.split("/")), to);
    chmodSync(to, 0o644); // the library distributes files, never executables
  }
  if (p.rootLicense) { copyFileSync(join(p.tmp, p.rootLicense), join(target, "LICENSE.source.txt")); chmodSync(join(target, "LICENSE.source.txt"), 0o644); }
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
      throw new VeyrixError("SKILL_EXISTS", `보관함에 이미 있습니다: ${p.skillId}`, `업데이트하려면 veyrix2 library update ${p.skillId}를 실행하세요. 다른 이름으로 추가하려면 --id를 붙이세요.`);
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
    if (r.updatable === false) return { id: r.id, ref: r.ref, current: r.commit, latest: null, error: `업데이트 불가 (${r.origin ?? "adapted"})` };
    try {
      return { id: r.id, ref: r.ref, current: r.commit, latest: remoteCommit({ url: r.repository, ref: r.ref, path: r.path }) };
    } catch (e) {
      return { id: r.id, ref: r.ref, current: r.commit, latest: null, error: (e as Error).message };
    }
  });
}

/**
 * Re-downloads a registered Skill from its recorded source (or `source`, when the upstream moved) and
 * replaces it after the same scan. When the files are unchanged but the commit or source differs, only
 * sources/<id>.json is updated, so `library outdated` stops reporting a Skill whose content is current.
 */
export function updateSkill(lib: string, id: string, opts: { ref?: string; source?: SourceSpec; allow?: string[]; dryRun?: boolean } = {}): Review {
  const rec = readSource(lib, id);
  if (!rec) throw new VeyrixError("NO_SOURCE", `출처 기록이 없습니다: ${id}`, "veyrix2 library add로 추가한 Skill만 이 방법으로 업데이트할 수 있습니다.");
  if (rec.updatable === false) {
    throw new VeyrixError("NOT_UPDATABLE", `Veyrix가 감싸거나 고친 Skill입니다: ${id} (${rec.origin ?? "adapted"})`, "원본을 다시 받으면 그 작업이 사라집니다. 직접 검토하고 교체하세요.");
  }
  const src: SourceSpec = opts.source ?? { url: rec.repository, ref: opts.ref ?? rec.ref, path: rec.path };
  const moved = src.url !== rec.repository || src.path !== rec.path || src.ref !== rec.ref;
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
    review.upToDate = p.commit === rec.commit && !moved;
    if (moved) review.movedFrom = { url: rec.repository, ref: rec.ref, path: rec.path };
    const sameFiles = !review.changes.added.length && !review.changes.removed.length && !review.changes.changed.length;
    if (opts.dryRun || p.blocking.length || review.upToDate) return review;
    if (sameFiles) {
      writeJson(sourceFile(lib, id), { ...rec, repository: src.url, ref: src.ref, path: src.path, commit: p.commit } satisfies SourceRecord);
      review.written = [sourceFile(lib, id), ...dropStaticQuality(lib, id)];
      review.recordOnly = true;
      return review;
    }
    review.written = [...install(lib, p, src, allow), ...dropStaticQuality(lib, id)];
    return review;
  } finally {
    rmSync(p.tmp, { recursive: true, force: true });
  }
}

/**
 * catalog/quality.json holds static checks of curated snapshots only. Once sources/<id>.json records a
 * newer commit, tools/check_catalog.py checks the Skill against that record and leaves it out of
 * quality.json, so its old entry would make the file stale. Returns the file if it changed.
 */
function dropStaticQuality(lib: string, id: string): string[] {
  const path = join(lib, "catalog", "quality.json");
  const quality = readJson<{ skills?: Record<string, unknown> }>(path);
  if (!quality?.skills || !(id in quality.skills)) return [];
  delete quality.skills[id];
  writeFileAtomic(path, canonical(quality));
  return [path];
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
