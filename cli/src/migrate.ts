import { cpSync, existsSync, mkdirSync, readFileSync, readlinkSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isAgentId, type AgentId } from "./agents.js";
import { entryAt, pruneEmptyDirs, readJson, sha256, writeJson } from "./fsutil.js";
import type { Kit } from "./kits.js";
import { VeyrixError } from "./library.js";
import { commitLibraryFiles } from "./libsync.js";
import { isManaged, type Machine } from "./machine.js";
import { veyrixHome } from "./platform.js";
import { selectionPath, writeSelection, type ProjectRef } from "./selection.js";
import { saveShared } from "./share.js";
import { STATE_DIR, readState, type State } from "./state.js";
import { trackedPaths } from "./project.js";

/** The v1 files that record a project's Veyrix state. */
export const V1_FILES = ["veyrix.yml", "veyrix.lock.json", ".agents/veyrix/managed.json"] as const;
const V1_HOSTS: Record<string, AgentId> = { "claude-code": "claude", zcode: "zcode", antigravity: "antigravity", pi: "pi", "opencode-omo": "opencode" };

interface V1Manifest { profile: string; addons?: string[]; target?: string; hosts?: string[] }
interface V1Lock { schema: 1 | 2; commit: string; skills: string[]; files: Record<string, string>; links?: Record<string, string>; manifest: V1Manifest }
interface V1Receipt { schema: 1 | 2; lock_sha256: string; files: Record<string, string>; links?: Record<string, string>; routes: Record<string, string[]> }

export interface V1State { manifest: V1Manifest; lock: V1Lock; receipt: V1Receipt }

/** Reads and checks v1 state. Null when the project never used v1. */
export function readV1(root: string): V1State | null {
  const lockPath = join(root, "veyrix.lock.json");
  const receiptPath = join(root, ".agents/veyrix/managed.json");
  if (!existsSync(lockPath) && !existsSync(receiptPath)) return null;
  if (!existsSync(lockPath) || !existsSync(receiptPath)) {
    throw new VeyrixError("V1_INCOMPLETE", "v1 lock 파일과 소유 기록이 둘 다 있어야 합니다", "Git 기록에서 빠진 파일을 복원하세요. v1 상태가 필요 없으면 v1 파일을 지우고 veyrix2로 새로 고르세요.");
  }
  const lockRaw = readFileSync(lockPath);
  const lock = JSON.parse(lockRaw.toString("utf8")) as V1Lock;
  const receipt = readJson<V1Receipt>(receiptPath)!;
  if (receipt.lock_sha256 !== sha256(lockRaw)) {
    throw new VeyrixError("V1_LOCK_MODIFIED", "veyrix.lock.json이 Veyrix v1 밖에서 바뀌었습니다", "Git 기록에서 veyrix.lock.json을 복원하세요(git checkout -- veyrix.lock.json). 필요 없으면 v1 파일을 지우고 veyrix2로 새로 고르세요.");
  }
  if (!Array.isArray(lock.skills) || typeof lock.files !== "object" || typeof receipt.files !== "object") {
    throw new VeyrixError("V1_INVALID", "v1 상태를 읽을 수 없습니다", "Git 기록에서 v1 파일을 복원하거나, v1 파일을 지우고 veyrix2로 새로 고르세요.");
  }
  const manifest = lock.manifest ?? readJson<V1Manifest>(join(root, "veyrix.yml"))!;
  return { manifest, lock, receipt };
}

export interface MigrationPlan {
  root: string;
  v1: { commit: string; target: string; profile: string; addons: string[]; skills: string[] };
  selection: { kits: string[]; skills: string[]; agentsOff: AgentId[] };
  /** Agents v1 served that this PC has not turned on. */
  missingAgents: AgentId[];
  share: boolean;
  /** v1-owned paths whose bytes or targets are unchanged: Veyrix 2 takes them over. */
  owned: { files: Record<string, string>; links: Record<string, string> };
  /** v1-owned paths changed since v1 wrote them: left alone; Veyrix 2 treats them as conflicts. */
  changed: string[];
  /** Files removed after a backup: v1 state and unchanged v1 prompt wrappers. */
  retire: string[];
  trackedV1: number;
}

/**
 * Works out how a v1 project maps onto Veyrix 2. Writes nothing. The selection reproduces the v1 Skill
 * set exactly: a kit is used only when all its Skills were selected in v1; the rest are added one by one.
 */
export function planMigration(m: Machine, project: ProjectRef, kits: Kit[], opts: { share?: boolean } = {}): MigrationPlan {
  const v1 = readV1(project.root);
  if (!v1) throw new VeyrixError("NO_V1", "이 프로젝트에는 Veyrix v1 상태가 없습니다", "이관할 것이 없습니다. veyrix2를 열어 Skill을 고르세요.");
  if (Object.values(v1.receipt.routes ?? {}).some((r) => r.length)) {
    throw new VeyrixError("V1_OMO_ROUTES", "v1이 OpenCode/OMO 에이전트 설정에 Skill을 추가했습니다", "이 프로젝트는 이관할 수 없습니다. OMO 설정(.opencode/oh-my-opencode-slim.jsonc)의 Veyrix skills_add 항목과 v1 파일(veyrix.yml, veyrix.lock.json, .agents/veyrix/)을 직접 지운 뒤 veyrix2로 새로 고르세요. Veyrix 2는 OMO 설정을 고치지 않습니다.");
  }
  const root = project.root;
  const v1Skills = [...v1.lock.skills].sort();
  const sources = new Set([`profiles/${v1.manifest.profile}.json`, ...(v1.manifest.addons ?? []).map((a) => `addons/${a}.json`)]);
  const chosen = kits.filter((k) => k.source && sources.has(k.source) && k.skills.every((s) => v1Skills.includes(s)));
  const covered = new Set(chosen.flatMap((k) => k.skills));
  const target = v1.manifest.target ?? "opencode-omo";
  const v1Agents = target === "skills-only" ? (v1.manifest.hosts ?? []).map((h) => V1_HOSTS[h]).filter((a): a is AgentId => !!a && isAgentId(a))
    : target === "pi" ? ["pi" as AgentId] : ["opencode" as AgentId];

  const owned = { files: {} as Record<string, string>, links: {} as Record<string, string> };
  const changed: string[] = [];
  const retire: string[] = [];
  for (const [p, sha] of Object.entries(v1.receipt.files)) {
    const e = entryAt(join(root, ...p.split("/")));
    const same = e.type === "file" && e.sha === sha;
    if (p.startsWith(".agents/skills/")) { if (same) owned.files[p] = sha; else if (e.type !== "missing") changed.push(p); }
    else if (same) retire.push(p);          // v1 prompt wrappers; Veyrix 2 does not ship them
    else if (e.type !== "missing") changed.push(p);
  }
  for (const [p, t] of Object.entries(v1.receipt.links ?? {})) {
    const abs = join(root, ...p.split("/"));
    const e = entryAt(abs);
    if (e.type === "link" && resolve(dirname(abs), readlinkSync(abs)) === resolve(dirname(abs), t)) owned.links[p] = t;
    else if (e.type !== "missing") changed.push(p);
  }
  for (const f of V1_FILES) if (existsSync(join(root, ...f.split("/")))) retire.push(f);

  const trackedV1 = trackedPaths(root, [".agents/skills"]).length;
  return {
    root,
    v1: { commit: v1.lock.commit, target, profile: v1.manifest.profile, addons: v1.manifest.addons ?? [], skills: v1Skills },
    selection: { kits: chosen.map((k) => k.id).sort(), skills: v1Skills.filter((s) => !covered.has(s)), agentsOff: m.agents.filter((a) => !v1Agents.includes(a)) },
    missingAgents: v1Agents.filter((a) => !m.agents.includes(a)),
    share: opts.share ?? trackedV1 > 0,
    owned, changed, retire: retire.sort(), trackedV1,
  };
}

export interface MigrationResult {
  backup: string;
  committed: boolean;
  /** Why the selection could not be committed; it is saved and the next sync commits it. */
  commitError?: string;
}

/**
 * Takes over v1 ownership, saves the selection and retires v1 files (after a backup). It does not change
 * any Skill file; the regular review/apply then brings the project in line with the library.
 */
export function applyMigration(m: Machine, project: ProjectRef, mp: MigrationPlan): MigrationResult {
  const root = project.root;
  if (readState(root)) throw new VeyrixError("ALREADY_V2", "이 프로젝트에는 이미 Veyrix 2 상태가 있습니다", "이미 이관했습니다. veyrix2로 관리하세요.");
  const backup = join(veyrixHome(), "backups", sha256(root).slice(0, 16), `migrate-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  for (const p of mp.retire) {
    const to = join(backup, ...p.split("/"));
    mkdirSync(dirname(to), { recursive: true });
    cpSync(join(root, ...p.split("/")), to);
  }
  const ownedSkills = [...new Set(Object.keys(mp.owned.files).map((p) => p.split("/")[2]!))].sort();
  const agents = m.agents.filter((a) => !mp.selection.agentsOff.includes(a));
  const state: State = {
    schema: 1, tool: "veyrix2", mode: m.mode, linkMode: m.linkMode, agents, skills: ownedSkills,
    files: mp.owned.files, links: mp.owned.links, exclude: [], ...(mp.share ? { shared: true as const } : {}),
  };
  writeJson(join(root, STATE_DIR, "state.json"), state);
  if (mp.share) saveShared(root, { kits: mp.selection.kits, skills: mp.selection.skills });
  writeSelection(m.library, { key: project.key, ...mp.selection });
  let committed = false;
  let commitError: string | undefined;
  try {
    committed = commitLibraryFiles(m.library, isManaged(m), [selectionPath(m.library, project.key)], `veyrix: migrate ${project.key} from v1`);
  } catch (e) {
    commitError = e instanceof VeyrixError ? `${e.message}. ${e.nextAction}` : (e as Error).message;
  }
  for (const p of mp.retire) {
    const abs = join(root, ...p.split("/"));
    rmSync(abs, { force: true });
    pruneEmptyDirs(dirname(abs), root);
  }
  return { backup, committed, ...(commitError ? { commitError } : {}) };
}
