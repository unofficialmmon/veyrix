import { agentById, isAgentId, type AgentId } from "./agents.js";
import { apply, undo } from "./apply.js";
import { MIN_DELTA, planEval, recordEval, runEval, verdictOf } from "./evalrun.js";
import { applyGlobalMigration, globalPlan, planGlobalMigration, readGlobal, saveGlobal, type GlobalSelection } from "./global.js";
import { INSTRUCTION_PATHS, INSTRUCTION_TARGETS } from "./instructions.js";
import { userHome } from "./platform.js";
import { readJson, sameDir, writeJson } from "./fsutil.js";
import { listSkills, withCompanions } from "./catalog.js";
import { readKits } from "./kits.js";
import { VeyrixError } from "./library.js";
import { commitLibraryFiles, libraryStatus, syncLibrary, type SyncResult } from "./libsync.js";
import { withLock } from "./lock.js";
import { forgetPreview, matchesPreview, planDigest, rememberPreview } from "./preview.js";
import { isManaged, libraryExists, readMachine, type Machine } from "./machine.js";
import { plan, type Plan } from "./plan.js";
import { mainWorktree } from "./project.js";
import { projectFor, selectedSkills } from "./selection.js";
import { effectiveSelection, readShared, shareProject, unshareProject, SHARE_FILE } from "./share.js";
import { addSkill, importV1Catalog, outdatedSkills, parseSource, readSource, updateSkill, type Review } from "./source.js";
import { applyMigration, planMigration } from "./migrate.js";
import { writeMachine } from "./machine.js";
import { scorecard, scorecardText } from "./scorecard.js";
import { callsFor, skillUsage } from "./usage.js";
import { join } from "node:path";

type Out = (s: string) => void;
export interface CommandInput {
  rest: string[];
  flags: Map<string, string[]>;
  yes: boolean;
  json: boolean;
  cwd: string;
}

function machineOrThrow(): Machine {
  const m = readMachine();
  if (!m) throw new VeyrixError("SETUP_REQUIRED", "이 PC는 아직 설정되지 않았습니다", "veyrix2 setup을 먼저 실행하세요.");
  if (!libraryExists(m.library)) throw new VeyrixError("LIBRARY_MISSING", `보관함을 찾을 수 없습니다: ${m.library}`, "veyrix2 setup으로 보관함 폴더를 다시 지정하세요.");
  return m;
}

const first = (flags: Map<string, string[]>, name: string) => flags.get(name)?.[0];

export function reviewText(r: Review, applied: boolean, verb = "추가"): string {
  const lines = [
    `Skill      ${r.id}`,
    `출처       ${r.source.url}${r.source.ref ? `@${r.source.ref}` : ""}${r.source.path ? `  (${r.source.path})` : ""}`,
    `커밋       ${r.commit}`,
    `크기       파일 ${r.files}개, ${Math.max(1, Math.round(r.bytes / 1024))} KB`,
    `라이선스   ${r.license ?? (r.licenseFile ? "있음, 종류를 알 수 없음" : "찾지 못함 — 개인 용도로만 쓰세요")}`,
    `기능       ${r.scan.capabilities.length ? r.scan.capabilities.join(", ") : "지시문만"}`,
    `품질       description ${r.scan.quality.descriptionChars}자, 본문 ${r.scan.quality.bodyLines}줄`,
  ];
  if (r.changes) lines.push(`변경       +${r.changes.added.length} ~${r.changes.changed.length} -${r.changes.removed.length}`);
  const SEVERITY: Record<string, string> = { warn: "경고", info: "참고" };
  for (const f of r.scan.findings) {
    const mark = f.severity === "block" ? (r.blocking.includes(f.code) ? "멈춤" : "허용") : SEVERITY[f.severity] ?? f.severity;
    lines.push(`  [${mark}] ${f.code}  ${f.path}${f.line ? `:${f.line}` : ""}  ${f.detail}`);
  }
  if (r.blocking.length) lines.push("", `추가하지 않았습니다. 파일을 확인하세요. 이 검사 결과를 허용하려면 다음을 붙이세요: --allow ${r.blocking.join(",")}`);
  else if (!applied) lines.push("", `${verb}하려면 --yes를 붙여 다시 실행하세요.`);
  return lines.join("\n");
}

export function libraryCommand(input: CommandInput, out: Out): number {
  const [sub, target] = input.rest;
  const m = machineOrThrow();
  const allow = input.flags.get("allow") ?? [];
  const commit = (paths: string[], message: string) => commitLibraryFiles(m.library, isManaged(m), paths, message);

  if (sub === "add") {
    if (!target) throw new VeyrixError("USAGE", "출처가 없습니다", "예: veyrix2 library add https://github.com/owner/repo/tree/main/skills/name");
    const src = parseSource(target, { path: first(input.flags, "path"), ref: first(input.flags, "ref") });
    const r = addSkill(m.library, src, { id: first(input.flags, "id"), allow, dryRun: !input.yes });
    const committed = r.written.length ? commit(r.written, `veyrix: add skill ${r.id} (${r.commit.slice(0, 12)})`) : false;
    out(input.json ? JSON.stringify({ ...r, committed }, null, 2) : reviewText(r, r.written.length > 0) + (r.written.length ? `\n\n${committed ? "보관함에 추가하고 커밋했습니다. 다음 동기화 때 push합니다." : "보관함에 추가했습니다."}` : ""));
    return r.blocking.length ? 3 : 0;
  }
  if (sub === "update") {
    if (!target) throw new VeyrixError("USAGE", "Skill ID가 없습니다", "예: veyrix2 library update some-skill");
    const sourceArg = first(input.flags, "source");
    const source = sourceArg ? parseSource(sourceArg, { path: first(input.flags, "path"), ref: first(input.flags, "ref") }) : undefined;
    const r = updateSkill(m.library, target, { ref: first(input.flags, "ref"), source, allow: input.flags.has("allow") ? allow : undefined, dryRun: !input.yes });
    const committed = r.written.length ? commit(r.written, `veyrix: ${r.recordOnly ? "record source of" : "update"} skill ${r.id} (${r.commit.slice(0, 12)})`) : false;
    const differs = r.changes ? r.changes.added.length + r.changes.changed.length + r.changes.removed.length : 0;
    const moved = r.movedFrom ? `출처 변경    ${r.movedFrom.url}/${r.movedFrom.path}${r.movedFrom.ref ? `@${r.movedFrom.ref}` : ""} → ${r.source.url}/${r.source.path}${r.source.ref ? `@${r.source.ref}` : ""}\n` : "";
    let text: string;
    if (r.upToDate) {
      text = `최신입니다: ${r.id} (${r.commit.slice(0, 12)}).${differs ? `  (보관함 사본은 원본 폴더와 파일 ${differs}개가 다릅니다. 예: 라이선스 보충 파일. 그대로 둡니다)` : ""}`;
    } else if (differs === 0 && !r.blocking.length) {
      text = `${moved}내용은 최신입니다: ${r.id}. 출처 기록을 ${r.commit.slice(0, 12)}로 ${r.written.length ? `갱신했습니다${committed ? " (커밋함)" : ""}.` : "갱신하려면 --yes를 붙여 다시 실행하세요."}`;
    } else {
      text = moved + reviewText(r, r.written.length > 0, "업데이트") + (r.written.length ? "\n\n업데이트했습니다. 각 프로젝트는 다음 적용 때 반영합니다." : "");
    }
    out(input.json ? JSON.stringify({ ...r, committed }, null, 2) : text);
    return r.blocking.length ? 3 : 0;
  }
  if (sub === "outdated") {
    const list = outdatedSkills(m.library);
    out(input.json ? JSON.stringify(list, null, 2) : list.length
      ? list.map((o) => `${o.latest === null ? "오류  " : o.latest === o.current ? "최신  " : "오래됨"}  ${o.id}  ${o.current.slice(0, 12)}${o.latest && o.latest !== o.current ? ` → ${o.latest.slice(0, 12)}` : ""}${o.error ? `  ${o.error}` : ""}`).join("\n")
      : "veyrix2 library add로 추가한 Skill이 아직 없습니다.");
    return 0;
  }
  if (sub === "list") {
    const skills = listSkills(m.library).map((s) => ({ ...s, source: readSource(m.library, s.id)?.repository ?? null }));
    out(input.json ? JSON.stringify(skills, null, 2) : skills.map((s) => `${s.id.padEnd(34)} ${s.status === "conditional" ? "[제한] " : ""}${s.description.slice(0, 70)}`).join("\n"));
    return 0;
  }
  if (sub === "import-v1") {
    const r = importV1Catalog(m.library);
    const committed = r.written.length ? commit([join(m.library, "sources")], `veyrix: import v1 catalog sources (${r.written.length})`) : false;
    out(input.json ? JSON.stringify({ ...r, committed }, null, 2)
      : `Skill 출처 ${r.written.length}개를 기록했습니다: 업데이트 가능 ${r.updatable}개, 감싸거나 고친 Skill ${r.fixed}개 (업데이트 불가). 이미 기록이 있거나 폴더가 없는 ${r.skipped.length}개는 건너뛰었습니다.${committed ? " 커밋했습니다." : ""}`);
    return 0;
  }
  throw new VeyrixError("USAGE", `알 수 없는 library 명령입니다: ${sub ?? "(없음)"}`, "add, update, outdated, list, import-v1 중에서 고르세요.");
}

/** One status line for a managed library sync; a preview only fetched and counted. */
function libraryLine(r: SyncResult): string {
  return r.preview
    ? `보관함     미리보기: 받을 커밋 ${r.incoming ?? 0} · 올릴 커밋 ${r.outgoing ?? 0} (아직 받거나 올리지 않음${r.incoming ? ". --yes가 받은 뒤 다시 계획합니다" : ""})`
    : `보관함     받음 ${r.pulled} · 올림 ${r.pushed}`;
}

const PLAN_CHANGED = "미리보기 뒤에 계획이 바뀌었습니다 (보관함이 바뀜). 위 내용을 확인하고 다시 --yes로 실행하세요. 아무것도 쓰지 않았습니다.";

/** Brings the library up to date (managed clones only) and applies this project's saved selection. */
export function syncCommand(input: CommandInput, out: Out): number {
  const m = machineOrThrow();
  const lines: string[] = [];
  let library: unknown = null;
  if (isManaged(m)) {
    const r = syncLibrary(m.library, { preview: !input.yes });
    library = r;
    lines.push(libraryLine(r));
  } else {
    const st = libraryStatus(m.library, false);
    library = { managed: false };
    lines.push(`보관함     직접 관리 (${m.library}) · Veyrix가 동기화하지 않음${st.ahead ? ` · 로컬 커밋 ${st.ahead}개` : ""}`);
  }
  const project = projectFor(input.cwd);
  if (sameDir(project.root, m.library)) {
    lines.push("프로젝트   보관함 폴더라 건너뜁니다. 프로젝트 폴더에서 실행하면 그 프로젝트의 선택도 적용합니다.");
    out(input.json ? JSON.stringify({ library, project: null }, null, 2) : lines.join("\n"));
    return 0;
  }
  const sel = effectiveSelection(m.library, project);
  if (!sel.saved) {
    // A linked worktree runs sync to restore Skills (for example in a worktree tool's setup step); nothing to restore is a failure there.
    const main = mainWorktree(project.root);
    const worktree = main !== project.root;
    lines.push(sel.movedFrom
      ? `프로젝트   ${project.key}: Git 원격이 생겨 키가 바뀌었습니다. 터미널에서 veyrix2를 열어 확인하면 ${sel.movedFrom}의 선택을 이 키로 옮깁니다.`
      : `프로젝트   ${project.key}: 저장된 선택이 없습니다. 터미널에서 veyrix2를 열어 고르세요.`);
    if (worktree) lines.push(`           이 폴더는 ${main}의 워크트리입니다. 복구할 선택이 없어 실패로 끝냅니다. 아무것도 쓰지 않았습니다.`);
    out(input.json ? JSON.stringify({ library, project: project.key, saved: false, movedFrom: sel.movedFrom, ...(worktree ? { code: "NO_SELECTION", mainWorktree: main } : {}) }, null, 2) : lines.join("\n"));
    return worktree ? 2 : 0;
  }
  const agents = m.agents.filter((a) => !sel.agentsOff.includes(a));
  const p = plan({ root: project.root, library: m.library, skills: selectedSkills(sel.kits, sel.skills, readKits(m.library)), agents, mode: m.mode, linkMode: m.linkMode, shared: sel.shared });
  lines.push(`프로젝트   ${project.key}: Skill ${p.next?.skills.length ?? 0}개 · ${agents.map((a) => agentById(a).name).join(", ") || "에이전트 없음"}`);
  if (p.noop) lines.push("           이미 적용됨");
  else lines.push(`           변경 ${p.ops.length}건${p.conflicts.length ? ` · 충돌 ${p.conflicts.length}건` : ""}`);
  if (p.blocked) {
    lines.push("업무 PC 모드라 멈췄습니다. veyrix2를 열어 충돌을 확인하세요.");
    out(input.json ? JSON.stringify({ library, project: project.key, blocked: true, conflicts: p.conflicts }, null, 2) : lines.join("\n"));
    return 3;
  }
  const previewKey = `sync ${project.root}`;
  const digest = planDigest(p, sel);
  if (!input.yes) {
    rememberPreview(previewKey, digest);
    if (!p.noop) lines.push("적용하려면 --yes를 붙여 다시 실행하세요.");
    out(input.json ? JSON.stringify({ library, project: project.key, preview: true, ops: p.ops.length, noop: p.noop }, null, 2) : lines.join("\n"));
    return 0;
  }
  if (!matchesPreview(previewKey, digest)) {
    lines.push(PLAN_CHANGED);
    out(input.json ? JSON.stringify({ library, project: project.key, code: "PLAN_CHANGED", ops: p.ops.length, noop: p.noop }, null, 2) : lines.join("\n"));
    return 2;
  }
  forgetPreview(previewKey);
  const r = apply(p);
  if (r.applied) lines.push("적용했습니다. 되돌리기: veyrix2 undo");
  out(input.json ? JSON.stringify({ library, project: project.key, ...r }, null, 2) : lines.join("\n"));
  return 0;
}

/** veyrix2 share / unshare: switch the project between personal (default) and team mode. */
export function shareCommand(input: CommandInput, out: Out, on: boolean): number {
  const m = machineOrThrow();
  const project = projectFor(input.cwd);
  const kits = readKits(m.library);
  const sel = effectiveSelection(m.library, project);
  if (on) {
    if (sel.shared) { out(`이미 공유 중입니다: ${SHARE_FILE}이 있습니다.`); return 0; }
    if (!sel.saved) throw new VeyrixError("NOTHING_SELECTED", "이 프로젝트에서 아직 선택한 것이 없습니다", "터미널에서 veyrix2를 열어 먼저 Skill을 고르세요.");
    const r = shareProject(m, project, kits, sel, !input.yes);
    const lines = [
      `팀과 공유하기: ${project.key} · Skill ${r.plan.next?.skills.length ?? 0}개`,
      `  ${SHARE_FILE}을 쓰고 .agents/skills/를 Git에서 더 이상 숨기지 않습니다. 링크와 .veyrix/는 이 PC에만 둡니다.`,
      "  Veyrix 없는 팀원: Codex·Pi·OpenCode·Antigravity는 사본을 바로 읽습니다. Claude Code·ZCode는 링크가 필요하므로 veyrix2를 실행해야 합니다.",
    ];
    if (r.plan.blocked) { lines.push("업무 PC 모드라 멈췄습니다. veyrix2를 열어 충돌을 확인하세요."); out(lines.join("\n")); return 3; }
    lines.push(r.applied ? `공유 모드로 바꿨습니다. 확인 후 커밋하세요: git add ${SHARE_FILE} .agents/skills && git commit` : "공유하려면 --yes를 붙여 다시 실행하세요.");
    out(input.json ? JSON.stringify({ shared: !!r.applied, ops: r.plan.ops.length }, null, 2) : lines.join("\n"));
    return 0;
  }
  if (!readShared(project.root)) { out(`공유 중이 아닙니다: ${SHARE_FILE}이 없습니다.`); return 0; }
  const untrack = input.flags.has("untrack") || input.rest.includes("--untrack");
  const r = unshareProject(m, project, kits, sel.agentsOff, { untrack, dryRun: !input.yes });
  const lines = [
    `팀 공유 끄기: ${project.key}`,
    `  ${SHARE_FILE}의 선택을 내 보관함으로 옮기고 ${SHARE_FILE}을 지웁니다. 사본은 다시 Git에서 숨깁니다.`,
    untrack ? "  이미 커밋된 사본을 Git 추적에서도 뺍니다 (파일은 남김)." : "  이미 커밋된 사본은 직접 빼기 전까지 Git이 계속 추적합니다 (또는 --untrack을 붙이세요).",
  ];
  if (r.plan.blocked) { lines.push("업무 PC 모드라 멈췄습니다. veyrix2를 열어 충돌을 확인하세요."); out(lines.join("\n")); return 3; }
  lines.push(r.applied ? `공유를 껐습니다. 선택은 보관함으로 옮겼습니다.${r.untracked.length ? " Git 추적에서 뺀 변경을 커밋하세요." : ""}` : "공유를 끄려면 --yes를 붙여 다시 실행하세요.");
  out(input.json ? JSON.stringify({ unshared: !!r.applied, untracked: r.untracked }, null, 2) : lines.join("\n"));
  return 0;
}

/** veyrix2 migrate: move a v1 project to Veyrix 2 without changing its Skills. */
export function migrateCommand(input: CommandInput, out: Out): number {
  const m = machineOrThrow();
  const project = projectFor(input.cwd);
  const kits = readKits(m.library);
  const share = input.flags.has("share") ? true : input.flags.has("personal") ? false : undefined;
  const mp = planMigration(m, project, kits, { share });
  const lines = [
    `Veyrix v1에서 이관: ${project.key} (v1 고정 ${mp.v1.commit.slice(0, 12)} · ${mp.v1.target} · 프로필 ${mp.v1.profile})`,
    `  Skill      ${mp.v1.skills.length}개 → 키트 [${mp.selection.kits.join(", ") || "없음"}] + 개별 ${mp.selection.skills.length}개`,
    `  에이전트   ${m.agents.filter((a) => !mp.selection.agentsOff.includes(a)).map((a) => agentById(a).name).join(", ") || "없음"}${mp.missingAgents.length ? `  (이 PC에서 켜지 않음: ${mp.missingAgents.map((a) => agentById(a).name).join(", ")})` : ""}`,
    `  모드       ${mp.share ? `팀 공유 (이미 커밋된 Skill 파일 ${mp.trackedV1}개, veyrix.json 작성)` : "개인 (사본은 Git에서 숨김)"}`,
    `  인계       v1이 쓴 그대로인 파일 ${Object.keys(mp.owned.files).length}개, 링크 ${Object.keys(mp.owned.links).length}개`,
  ];
  if (mp.changed.length) lines.push(`  수정됨     v1이 쓴 뒤 수정된 경로 ${mp.changed.length}개는 그대로 두고 충돌로 보여 줍니다: ${mp.changed.slice(0, 5).join(", ")}${mp.changed.length > 5 ? " …" : ""}`);
  lines.push(`  정리       ${mp.retire.join(", ")}  (먼저 백업)`);
  if (!input.yes) {
    lines.push("", "이관하려면 --yes를 붙여 다시 실행하세요. 모드를 바꾸려면 --share 또는 --personal을 붙이세요.");
    out(input.json ? JSON.stringify({ preview: true, ...mp }, null, 2) : lines.join("\n"));
    return 0;
  }
  const r = applyMigration(m, project, mp);
  lines.push(`이관했습니다. 백업: ${r.backup}`);
  if (r.commitError) lines.push(`선택은 보관함에 저장했지만 커밋하지 못했습니다: ${r.commitError}`);
  const sel = effectiveSelection(m.library, project);
  const p = plan({ root: project.root, library: m.library, skills: selectedSkills(sel.kits, sel.skills, kits), agents: m.agents.filter((a) => !sel.agentsOff.includes(a)), mode: m.mode, linkMode: m.linkMode, shared: sel.shared });
  if (p.blocked) {
    lines.push(`충돌 ${p.conflicts.length}건이 있어 업무 PC에서는 이어지는 적용을 멈췄습니다. veyrix2를 열어 확인하세요.`);
    out(input.json ? JSON.stringify({ migrated: true, blocked: true, conflicts: p.conflicts }, null, 2) : lines.join("\n"));
    return 3;
  }
  const applied = apply(p);
  lines.push(!applied.applied ? "이미 보관함 버전과 같습니다."
    : p.ops.length ? `보관함 버전과 맞췄습니다: 파일 변경 ${p.ops.length}건. 이 단계는 veyrix2 undo로 되돌릴 수 있습니다.`
    : "Skill 파일은 이미 보관함 버전과 같습니다. 소유 기록과 Git 제외 블록을 남겼습니다.");
  out(input.json ? JSON.stringify({ migrated: true, ...applied, backup: r.backup }, null, 2) : lines.join("\n"));
  return 0;
}

/** veyrix2 usage: Skill calls in this PC's Claude Code transcripts for the project. Local files only. */
export function usageCommand(input: CommandInput, out: Out): number {
  const m = machineOrThrow();
  if (input.flags.has("enable") || input.flags.has("disable")) {
    const on = input.flags.has("enable");
    writeMachine({ ...m, usage: on });
    out(on ? "이제 프로젝트 화면에 이 PC의 Claude Code 기록에서 센 Skill 호출 수를 보여 줍니다 (로컬에서만 읽고, 보내지 않음)." : "사용량 표시를 껐습니다.");
    return 0;
  }
  const days = Number(input.flags.get("days")?.[0] ?? 30);
  if (!Number.isFinite(days) || days <= 0) throw new VeyrixError("USAGE", "--days는 양수여야 합니다", "예: --days 30");
  const project = projectFor(input.cwd);
  const u = skillUsage(project.root, days);
  const sel = effectiveSelection(m.library, project);
  const selected = withCompanions(m.library, selectedSkills(sel.kits, sel.skills, readKits(m.library))).skills;
  if (input.json) { out(JSON.stringify({ project: project.key, ...u, selected: Object.fromEntries(selected.map((id) => [id, callsFor(u, id)])) }, null, 2)); return 0; }
  const lines = [`Skill 호출: ${project.key} · ${u.since.slice(0, 10)}부터 (Claude Code 세션 ${u.sessions}개. 다른 에이전트는 Skill 호출을 기록하지 않습니다)`];
  if (u.worktrees.length > 1) lines.push(`  같은 저장소의 워크트리 ${u.worktrees.length - 1}곳에서 시작한 세션도 셉니다. 이미 지운 워크트리의 세션은 셀 수 없습니다.`);
  for (const id of selected) lines.push(`  ${String(callsFor(u, id)).padStart(4)}  ${id}`);
  const other = Object.entries(u.calls).filter(([k]) => !selected.some((id) => k === id || k.endsWith(`:${id}`)));
  if (other.length) lines.push("  그 밖에 호출된 Skill (플러그인이거나 Veyrix가 관리하지 않음):", ...other.sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${String(v).padStart(4)}  ${k}`));
  out(lines.join("\n"));
  return 0;
}

/** veyrix2 scorecard: what each selected Skill costs and what is known about its effect. */
export function scorecardCommand(input: CommandInput, out: Out): number {
  const m = machineOrThrow();
  const days = Number(input.flags.get("days")?.[0] ?? 30);
  const s = scorecard(m, projectFor(input.cwd), days);
  out(input.json ? JSON.stringify(s, null, 2) : scorecardText(s));
  return 0;
}

/* ---------- global scope ---------- */

function globalPreview(p: Plan): string[] {
  const lines: string[] = [];
  const before = p.prev?.skills ?? [];
  const after = p.next?.skills ?? [];
  for (const id of after.filter((s) => !before.includes(s))) lines.push(`  + ${id}`);
  for (const id of before.filter((s) => !after.includes(s))) lines.push(`  - ${id}`);
  for (const op of p.ops) {
    if (!INSTRUCTION_PATHS.includes(op.path)) continue;
    lines.push(`  ${op.kind === "write" ? (op.change === "create" ? "+" : "~") : "-"} ~/${op.path}${op.kind === "write" && op.change !== "create" ? "  (다시 씀)" : ""}`);
  }
  const links = p.ops.filter((o) => o.kind === "link" || o.kind === "unlink").length;
  if (links) lines.push(`  링크 변경 ${links}건 (~/.claude/skills)`);
  for (const c of p.conflicts) lines.push(`  ! ~/${c.path}: ${c.reason === "unowned" ? "Veyrix가 만들지 않음" : "Veyrix가 쓴 뒤 수정됨"} → 멈춤 (홈 폴더에서는 Veyrix가 쓰지 않은 파일을 바꾸지 않습니다)`);
  for (const n of p.notes) lines.push(`  참고: ${n}`);
  if (p.noop) lines.push("  바꿀 것이 없습니다.");
  return lines;
}

const GLOBAL_USAGE = "사용법: veyrix2 global [sync|add <id>…|remove <id>…|instructions <agent>…|none|migrate|undo] [--yes]";

/** The selection a global apply replaced, kept beside its undo record so `global undo` restores both. */
const SELECTION_FILE = "selection.json";

export function globalCommand(input: CommandInput, out: Out): number {
  const m = machineOrThrow();
  const [sub = "", ...args] = input.rest;
  if (sub === "migrate") {
    const mg = planGlobalMigration();
    if (!mg) { out(input.json ? JSON.stringify({ v1: false }, null, 2) : "이 PC에는 Veyrix v1 전역 상태가 없습니다."); return 0; }
    const lines = [
      `v1 전역: Skill ${mg.selection.skills.length}개${mg.selection.skills.length ? ` (${mg.selection.skills.join(", ")})` : ""}, 지침: ${mg.selection.instructions.map((a) => agentById(a).name).join(", ") || "없음"}`,
      `v1이 쓴 파일 ${Object.keys(mg.owned.files).length}개, 링크 ${Object.keys(mg.owned.links).length}개를 이어받습니다. Skill·지침 파일은 바꾸지 않습니다.`,
      ...mg.changed.map((p) => `  ! ~/${p}: v1이 쓴 뒤 수정됨 → 그대로 둠. 옮기기 전까지 동기화가 여기서 멈춥니다.`),
      `v1 상태 파일은 백업한 뒤 정리합니다: ${mg.retire.map((p) => `~/${p}`).join(", ")}`,
    ];
    if (!input.yes) { out(input.json ? JSON.stringify({ preview: true, ...mg }, null, 2) : [...lines, "이관하려면 --yes를 붙여 다시 실행하세요."].join("\n")); return 0; }
    const r = applyGlobalMigration(m, mg);
    lines.push(`이관했습니다. 백업: ${r.backup}`);
    if (r.commitError) lines.push(`선택은 저장했지만 커밋하지 못했습니다: ${r.commitError}`);
    lines.push("다음: veyrix2 global sync   (지침을 Veyrix 2 헤더로 다시 씁니다)");
    out(input.json ? JSON.stringify({ preview: false, ...r }, null, 2) : lines.join("\n"));
    return 0;
  }
  if (sub === "undo") {
    const r = undo(userHome());
    // An add/remove/instructions apply left the selection it replaced next to its undo record.
    const prev = r.record ? readJson<Omit<GlobalSelection, "schema">>(join(r.record, SELECTION_FILE)) : null;
    const commit = prev ? saveGlobal(m, prev) : null;
    const lines = [r.undone ? "마지막 전역 변경을 되돌렸습니다." : "되돌릴 변경이 없습니다."];
    if (prev) lines.push(`전역 선택도 되돌렸습니다: Skill ${prev.skills.length}개${prev.skills.length ? ` (${prev.skills.join(", ")})` : ""}`);
    if (commit?.commitError) lines.push(`선택은 저장했지만 커밋하지 못했습니다: ${commit.commitError}`);
    out(input.json ? JSON.stringify({ ...r, selection: prev, ...(commit ?? {}) }, null, 2) : lines.join("\n"));
    return 0;
  }
  const saved = readGlobal(m.library);
  const current = { skills: saved?.skills ?? [], instructions: saved?.instructions ?? [] };
  let next = current;
  let library: unknown = null;
  const lines: string[] = [];
  if (sub === "add" || sub === "remove") {
    if (!args.length) throw new VeyrixError("USAGE", `veyrix2 global ${sub}에는 Skill ID가 필요합니다`, GLOBAL_USAGE);
    const known = new Set(listSkills(m.library).map((s) => s.id));
    const missing = args.filter((id) => !known.has(id));
    if (sub === "add" && missing.length) throw new VeyrixError("UNKNOWN_SKILL", `보관함에 없습니다: ${missing.join(", ")}`, "먼저 veyrix2 library add로 등록하세요.");
    next = { ...current, skills: sub === "add" ? [...current.skills, ...args] : current.skills.filter((s) => !args.includes(s)) };
  } else if (sub === "instructions") {
    if (!args.length) throw new VeyrixError("USAGE", "veyrix2 global instructions에는 에이전트나 none이 필요합니다", GLOBAL_USAGE);
    const agents = args.includes("none") ? [] : args;
    const bad = agents.find((a) => !isAgentId(a) || !INSTRUCTION_TARGETS[a]);
    if (bad) throw new VeyrixError("USAGE", `지침 대상이 아닙니다: ${bad}`, "claude, zcode, pi, opencode, antigravity 중에서 고르세요 (Codex는 자체 ~/.codex/AGENTS.md를 씁니다).");
    next = { ...current, instructions: agents as AgentId[] };
  } else if (sub === "sync") {
    if (isManaged(m)) { const r = syncLibrary(m.library, { preview: !input.yes }); library = r; lines.push(libraryLine(r)); }
    const reread = readGlobal(m.library);
    next = { skills: reread?.skills ?? [], instructions: reread?.instructions ?? [] };
  } else if (sub !== "") {
    throw new VeyrixError("USAGE", `알 수 없는 global 명령입니다: ${sub}`, GLOBAL_USAGE);
  }
  const p = globalPlan(m, next);
  lines.push(`전역       Skill ${next.skills.length}개${next.skills.length ? ` (${next.skills.join(", ")})` : ""} · 지침: ${next.instructions.map((a) => agentById(a).name).join(", ") || "없음"}`);
  lines.push(...globalPreview(p));
  const changesSelection = JSON.stringify(next) !== JSON.stringify(current);
  if (p.blocked) {
    lines.push("멈췄습니다. 아무것도 쓰지 않았습니다.");
    out(input.json ? JSON.stringify({ library, global: next, blocked: true, conflicts: p.conflicts }, null, 2) : lines.join("\n"));
    return 3;
  }
  const previewKey = `global ${[sub, ...args].join(" ")}`;
  const digest = planDigest(p, next);
  if (sub === "" || !input.yes) {
    if (sub !== "") rememberPreview(previewKey, digest);
    if (sub !== "" && (!p.noop || changesSelection)) lines.push("적용하려면 --yes를 붙여 다시 실행하세요.");
    else if (sub === "" && !p.noop) lines.push("적용: veyrix2 global sync --yes");
    out(input.json ? JSON.stringify({ library, global: next, preview: true, ops: p.ops.length, noop: p.noop, notes: p.notes }, null, 2) : lines.join("\n"));
    return 0;
  }
  if (!matchesPreview(previewKey, digest)) {
    lines.push(PLAN_CHANGED);
    out(input.json ? JSON.stringify({ library, global: next, code: "PLAN_CHANGED", ops: p.ops.length, noop: p.noop }, null, 2) : lines.join("\n"));
    return 2;
  }
  forgetPreview(previewKey);
  const r = apply(p);
  let commit: { committed: boolean; commitError?: string } = { committed: false };
  if (changesSelection) {
    if (r.record) writeJson(join(r.record, SELECTION_FILE), { skills: current.skills, instructions: current.instructions });
    commit = saveGlobal(m, next);
  }
  if (r.applied) lines.push("적용했습니다. 되돌리기: veyrix2 global undo");
  if (commit.commitError) lines.push(`선택은 저장했지만 커밋하지 못했습니다: ${commit.commitError}`);
  out(input.json ? JSON.stringify({ library, global: next, ...r, ...commit }, null, 2) : lines.join("\n"));
  return 0;
}

/* ---------- behavioral evaluation ---------- */

export function evalCommand(input: CommandInput, out: Out): number {
  const m = machineOrThrow();
  const skill = input.rest[0];
  if (!skill) throw new VeyrixError("USAGE", "평가할 Skill ID가 필요합니다", "예: veyrix2 eval regression-proof --runs 1");
  const num = (name: string) => { const v = first(input.flags, name); return v === undefined ? undefined : Number(v); };
  const p = planEval(m.library, skill, { runs: num("runs"), maxCostUsd: num("max-cost-usd"), model: first(input.flags, "model"), force: input.flags.has("force") });
  const head = [
    `평가       ${p.skill}: 사례 ${p.cases.length}개 (${p.cases.join(", ")}) × ${p.runs}회 × 2조건(Skill 있음/없음) = 에이전트 실행 ${p.agentRuns}회 + 채점${p.force ? `\n방식       두 조건 모두 작업 앞에 "Use the ${p.skill} skill for this task."를 붙임 (Skill을 썼을 때의 효과)` : ""}`,
    `비용       모델 호출 비용이 듭니다. 상한 ${p.maxCostUsd} USD (넘으면 멈추고 부분 결과만 남김)${p.model ? ` · 모델 ${p.model}` : ""}`,
  ];
  if (!input.yes) {
    out(input.json ? JSON.stringify({ preview: true, ...p }, null, 2) : [...head, "실행하려면 --yes를 붙이세요."].join("\n"));
    return 0;
  }
  out(head.join("\n"));
  const { aggregate } = runEval(m.library, p);
  const outcome = { ...verdictOf(p.skill, aggregate), ...(p.force ? { forced: true } : {}) };
  let committed = false;
  let commitError: string | undefined;
  const written = withLock(`veyrix2 eval ${p.skill}`, () => {
    const files = recordEval(m.library, outcome, aggregate);
    try { committed = commitLibraryFiles(m.library, isManaged(m), files, `veyrix: evaluate ${p.skill} with claude plugin eval`); }
    catch (e) { commitError = e instanceof VeyrixError ? `${e.message}. ${e.nextAction}` : (e as Error).message; }
    return files;
  });
  const pct = (x: number | null) => (x === null ? "-" : `${Math.round(x * 100)}%`);
  const lines = [
    ...outcome.cases.map((c) => `  ${c.name.padEnd(40)} 있음 ${pct(c.with)} · 없음 ${pct(c.without)} · 차이 ${c.delta === null ? "-" : `${c.delta >= 0 ? "+" : ""}${Math.round(c.delta * 100)}%p`}`),
    `Skill 사용  Skill을 켠 실행의 ${pct(outcome.firedRate)}에서 실제로 호출함`,
    `비용       ${outcome.costUsd.toFixed(2)} USD`,
    outcome.behavior ? `판정       ${outcome.behavior} (평균 차이 ${outcome.meanDelta! >= 0 ? "+" : ""}${Math.round(outcome.meanDelta! * 100)}%p, 기준 ±${Math.round(MIN_DELTA * 100)}%p)` : `판정       기록하지 않음: ${outcome.reason}`,
    `기록       ${written.map((f) => f.slice(m.library.length + 1)).join(", ")}${committed ? " · 로컬 커밋함 (동기화 때 push)" : ""}`,
  ];
  if (commitError) lines.push(`기록은 저장했지만 커밋하지 못했습니다: ${commitError}`);
  out(input.json ? JSON.stringify({ preview: false, outcome, written, committed }, null, 2) : lines.join("\n"));
  return 0;
}
