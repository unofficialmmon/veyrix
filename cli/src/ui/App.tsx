import React, { useState } from "react";
import { Box, Text, useApp, useInput } from "ink";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { AGENTS, agentById, detectAgents, type AgentId } from "../agents.js";
import { apply, undo } from "../apply.js";
import { listSkills, searchSkills, withCompanions, type SkillInfo } from "../catalog.js";
import { readKits, suggest, type Kit, type Suggestion } from "../kits.js";
import { VeyrixError } from "../library.js";
import { defaultLibrary, isManaged, libraryExists, readMachine, writeMachine, type Machine } from "../machine.js";
import { cloneLibrary, commitLibraryFiles, libraryStatus, syncLibrary, type LibraryStatus } from "../libsync.js";
import { withLock } from "../lock.js";
import { plan, type Plan } from "../plan.js";
import { userHome, type Mode } from "../platform.js";
import { projectFor, selectedSkills, selectionPath, writeSelection, type ProjectRef } from "../selection.js";
import { readState, type State } from "../state.js";
import { effectiveSelection, saveShared, shareProject, unshareProject, SHARE_FILE } from "../share.js";
import { applyMigration, planMigration, type MigrationPlan } from "../migrate.js";
import { callsFor, skillUsage, type Usage } from "../usage.js";
import { AddScreen } from "./AddScreen.js";
import { GlobalScreen } from "./GlobalScreen.js";

type Screen = "agents" | "mode" | "library" | "setupDone" | "home" | "search" | "projAgents" | "confirm" | "done" | "share" | "migrate" | "global" | "add" | "error";

interface Ctx {
  machine: Machine;
  project: ProjectRef;
  kits: Kit[];
  suggestions: Suggestion[];
  skills: SkillInfo[];
  applied: State | null;
  firstVisit: boolean;
  library: LibraryStatus;
  /** Share mode: the team selection in veyrix.json is in force. */
  shared: boolean;
  /** A Veyrix v1 project not migrated yet. */
  v1: MigrationPlan | null;
  /** Why a v1 project cannot be migrated (tampered lock, OMO routes…). */
  v1Error: string | null;
  /** Claude Code Skill calls in the last 30 days, when the PC opted in. */
  usage: Usage | null;
  /** The folder-name key whose selection is loaded because the project got a Git remote; moved on apply. */
  movedFrom: string | null;
}

type Row = { kind: "kit"; s: Suggestion } | { kind: "added"; id: string } | { kind: "more"; hidden: number } | { kind: "search" } | { kind: "agents" };

const ACCENT = "cyan";
const LIST_WINDOW = 12;

function errorText(e: unknown): string {
  return e instanceof VeyrixError ? `${e.message}. ${e.nextAction}` : (e as Error).message;
}

export interface AppProps {
  cwd: string;
  /** "setup" always opens the PC setup; "auto" opens it only when settings are missing. */
  start?: "setup" | "auto";
}

export function App({ cwd, start = "auto" }: AppProps): React.JSX.Element {
  const { exit } = useApp();
  const initialMachine = safe(() => readMachine(), null);
  const detection = detectAgents(userHome());
  // The home folder is never a project: there the screens open on the global scope.
  const atHome = safe(() => resolve(projectFor(resolve(cwd)).root) === resolve(userHome()), false);

  const [screen, setScreen] = useState<Screen>(() => (start === "setup" || !initialMachine ? "agents" : atHome ? "global" : "home"));
  const [cursor, setCursor] = useState(0);
  const [message, setMessage] = useState("");
  const [fatal, setFatal] = useState("");

  // Setup
  const [setupAgents, setSetupAgents] = useState<Record<AgentId, boolean>>(() => Object.fromEntries(
    AGENTS.map((a) => [a.id, initialMachine ? initialMachine.agents.includes(a.id) : !!detection.find((d) => d.id === a.id)?.detected]),
  ) as Record<AgentId, boolean>);
  const [setupMode, setSetupMode] = useState<Mode>(initialMachine?.mode ?? "personal");
  const [libChoice, setLibChoice] = useState(0);
  const [libInput, setLibInput] = useState(initialMachine && initialMachine.library !== defaultLibrary() ? initialMachine.library : "");
  const [urlInput, setUrlInput] = useState("");

  // Project
  const [ctx, setCtx] = useState<Ctx | null>(() => (initialMachine && start !== "setup" && !atHome ? safeLoad(initialMachine, cwd, setFatal) : null));
  const [kitsOn, setKitsOn] = useState<Set<string>>(() => initialKits(ctx));
  const [added, setAdded] = useState<Set<string>>(() => new Set(ctx ? ctx.v1?.selection.skills ?? savedOf(ctx)?.skills ?? [] : []));
  const [agentsOff, setAgentsOff] = useState<Set<AgentId>>(() => new Set(ctx ? ctx.v1?.selection.agentsOff ?? savedOf(ctx)?.agentsOff ?? [] : []));
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [current, setCurrent] = useState<Plan | null>(null);
  const [lastApplied, setLastApplied] = useState<Plan | null>(null);
  const [selectionCommitted, setSelectionCommitted] = useState(false);
  const [untrack, setUntrack] = useState(false);

  const go = (s: Screen, c = 0) => { setScreen(s); setCursor(c); setMessage(""); };
  const enterProject = (m: Machine) => {
    if (atHome) { go("global"); return; }
    const loaded = safeLoad(m, cwd, setFatal);
    if (!loaded) { go("error"); return; }
    setCtx(loaded);
    setKitsOn(initialKits(loaded));
    setAdded(new Set(loaded.v1?.selection.skills ?? savedOf(loaded)?.skills ?? []));
    setAgentsOff(new Set(loaded.v1?.selection.agentsOff ?? savedOf(loaded)?.agentsOff ?? []));
    go("home");
  };
  if (screen === "home" && !ctx && !fatal) setScreen("error");

  const projectAgents = (): AgentId[] => (ctx ? ctx.machine.agents.filter((a) => !agentsOff.has(a)) : []);
  const wanted = (): string[] => (ctx ? selectedSkills(kitsOn, added, ctx.kits).filter((s) => !skipped.has(s)) : []);
  const makePlan = (skip: Set<string> = skipped): Plan | null => {
    if (!ctx) return null;
    try {
      return plan({
        root: ctx.project.root, library: ctx.machine.library,
        skills: selectedSkills(kitsOn, added, ctx.kits).filter((s) => !skip.has(s)),
        agents: projectAgents(), mode: ctx.machine.mode, linkMode: ctx.machine.linkMode, shared: ctx.shared,
      });
    } catch (e) {
      setMessage(errorText(e));
      return null;
    }
  };

  const rows = (): Row[] => {
    if (!ctx) return [];
    const visible = ctx.suggestions.filter((s) => showAll || s.matched || kitsOn.has(s.kit.id));
    const hidden = ctx.suggestions.length - visible.length;
    return [
      ...visible.map((s) => ({ kind: "kit", s }) as Row),
      ...[...added].sort().map((id) => ({ kind: "added", id }) as Row),
      ...(hidden > 0 || showAll ? [{ kind: "more", hidden } as Row] : []),
      { kind: "search" }, { kind: "agents" },
    ];
  };
  const results = (): SkillInfo[] => (ctx ? searchSkills(ctx.skills, query) : []);
  const listLength = (): number => ({
    agents: AGENTS.length, mode: 2, library: 2, home: rows().length, search: results().length,
    projAgents: ctx?.machine.agents.length ?? 0,
  } as Record<string, number>)[screen] ?? 0;

  useInput((input, key) => {
    const n = listLength();
    if (key.upArrow) { if (n) setCursor((c) => (c - 1 + n) % n); return; }
    if (key.downArrow) { if (n) setCursor((c) => (c + 1) % n); return; }

    if (screen === "agents") {
      if (input === " ") { const a = AGENTS[cursor]!; setSetupAgents((v) => ({ ...v, [a.id]: !v[a.id] })); }
      else if (key.return) go("mode", setupMode === "work" ? 1 : 0);
      else if (input === "q") exit();
    } else if (screen === "mode") {
      if (key.return) { setSetupMode(cursor === 1 ? "work" : "personal"); go("library", libChoice); }
      else if (key.escape) go("agents");
    } else if (screen === "library") {
      const def = defaultLibrary();
      const typingUrl = cursor === 0 && !libraryExists(def);
      if ((typingUrl || cursor === 1) && !key.return && !key.escape) {
        const set = typingUrl ? setUrlInput : setLibInput;
        if (key.backspace || key.delete) set((v) => v.slice(0, -1));
        else if (input && !key.ctrl && !key.meta && !key.tab) set((v) => v + input);
        return;
      }
      if (key.escape) go("mode", setupMode === "work" ? 1 : 0);
      else if (key.return) {
        const agents = AGENTS.filter((a) => setupAgents[a.id]).map((a) => a.id);
        if (cursor === 0) {
          if (!libraryExists(def)) {
            if (!urlInput.trim()) { setMessage("veyrix 저장소 주소를 입력하세요. 예: git@github.com:me/veyrix.git"); return; }
            try { cloneLibrary(urlInput.trim(), def); } catch (e) { setMessage(errorText(e)); return; }
          }
          setLibChoice(0);
          writeMachine({ agents, mode: setupMode, library: def, sync: "git" });
          go("setupDone");
          return;
        }
        const lib = resolve(libInput.trim());
        if (!libInput.trim()) { setMessage("skills/ 폴더가 있는 위치를 입력하세요."); return; }
        if (!libraryExists(lib)) { setMessage(`skills/ 폴더가 없습니다: ${lib}`); return; }
        setLibChoice(1);
        writeMachine({ agents, mode: setupMode, library: lib, sync: "none" });
        go("setupDone");
      }
    } else if (screen === "setupDone") {
      if (key.return) { const m = readMachine(); if (m) enterProject(m); }
      else if (input === "q") exit();
    } else if (screen === "home") {
      const row = rows()[cursor];
      if (input === " " && row) {
        if (row.kind === "kit") setKitsOn((v) => toggle(v, row.s.kit.id));
        else if (row.kind === "added") { setAdded((v) => toggle(v, row.id)); setCursor((c) => Math.max(0, Math.min(c, rows().length - 2))); }
      } else if (input === "m" && ctx?.v1) go("migrate");
      else if (key.return && row) {
        if (ctx?.v1) { go("migrate"); return; }
        if (row.kind === "search") go("search");
        else if (row.kind === "agents") go("projAgents");
        else if (row.kind === "more") setShowAll((v) => !v);
        else { setSkipped(new Set()); const p = makePlan(new Set()); if (p) { setCurrent(p); go("confirm"); } }
      } else if (input === "s") go("search");
      else if (input === "g") go("global");
      else if (input === "a") go("projAgents");
      else if (input === "k") setShowAll((v) => !v);
      else if (input === "t" && ctx) { setUntrack(false); go("share"); }
      else if (input === "y" && ctx) {
        if (!isManaged(ctx.machine)) { setMessage("직접 관리하는 보관함입니다. 그 폴더에서 git으로 동기화하세요."); return; }
        try {
          const r = withLock("veyrix2 (화면) 보관함 동기화", () => syncLibrary(ctx.machine.library));
          const loaded = safeLoad(ctx.machine, cwd, setFatal);
          if (loaded) setCtx(loaded);
          setMessage(`보관함 동기화: 받음 ${r.pulled} · 올림 ${r.pushed}`);
        } catch (e) { setMessage(errorText(e)); }
      }
      else if (input === "q") exit();
    } else if (screen === "search") {
      if (key.escape) { go("home", Math.max(0, rows().length - 2)); return; }
      if (key.tab) { go("add"); return; }
      if (key.return) {
        const s = results()[cursor];
        if (!s) return;
        const inKit = ctx?.kits.some((k) => kitsOn.has(k.id) && k.skills.includes(s.id));
        if (inKit && !added.has(s.id)) { setMessage(`${s.id}는 이미 켜진 키트에 들어 있습니다.`); return; }
        setAdded((v) => toggle(v, s.id));
        return;
      }
      if (key.backspace || key.delete) { setQuery((q) => q.slice(0, -1)); setCursor(0); }
      else if (input && !key.ctrl && !key.meta && !key.tab) { setQuery((q) => q + input); setCursor(0); }
    } else if (screen === "migrate" && ctx?.v1) {
      if (key.escape) { go("home"); return; }
      if (key.return) {
        try {
          withLock("veyrix2 (화면) 이관", () => applyMigration(ctx.machine, ctx.project, ctx.v1!));
          const loaded = safeLoad(ctx.machine, cwd, setFatal);
          if (loaded) { setCtx(loaded); setKitsOn(initialKits(loaded)); setAdded(new Set(savedOf(loaded)?.skills ?? [])); setAgentsOff(new Set(savedOf(loaded)?.agentsOff ?? [])); }
          go("home");
          setMessage("이관했습니다. Skill 파일은 그대로입니다. Enter로 보관함 버전과 맞추세요.");
        } catch (e) { setMessage(errorText(e)); }
      }
    } else if (screen === "share" && ctx) {
      if (key.escape) { go("home"); return; }
      if (input === "u" && ctx.shared) { setUntrack((v) => !v); return; }
      if (key.return) {
        try {
          const choice = { kits: [...kitsOn], skills: [...added], agentsOff: [...agentsOff] };
          const r = withLock("veyrix2 (화면) 공유", () => ctx.shared
            ? unshareProject(ctx.machine, ctx.project, ctx.kits, choice.agentsOff, { untrack, dryRun: false })
            : shareProject(ctx.machine, ctx.project, ctx.kits, choice, false));
          if (r.plan.blocked) { setMessage("업무 PC 모드라 멈췄습니다. 홈에서 Enter로 충돌을 확인하세요."); return; }
          const loaded = safeLoad(ctx.machine, cwd, setFatal);
          if (loaded) setCtx(loaded);
          go("home");
          setMessage(ctx.shared
            ? `공유를 껐습니다. 선택은 보관함으로 옮겼습니다.${r.untracked.length ? " Git 추적에서 뺀 변경을 커밋하세요." : ""}`
            : `공유 모드로 바꿨습니다. 확인 후 커밋하세요: git add ${SHARE_FILE} .agents/skills`);
        } catch (e) { setMessage(errorText(e)); }
      }
    } else if (screen === "projAgents") {
      if (input === " " && ctx) { const a = ctx.machine.agents[cursor]; if (a) setAgentsOff((v) => toggle(v, a) as Set<AgentId>); }
      else if (key.escape) go("home", Math.max(0, rows().length - 1));
    } else if (screen === "confirm") {
      if (key.escape) { go("home"); return; }
      if (input === "x" && current && ctx?.machine.mode === "work") {
        const ids = new Set(current.conflicts.map((c) => c.path.split("/")[2]!).filter(Boolean));
        const next = skipped.size ? new Set<string>() : ids;
        setSkipped(next);
        const p = makePlan(next);
        if (p) setCurrent(p);
        return;
      }
      if (key.return && current && ctx) {
        if (current.blocked) { setMessage("업무 PC 모드라 멈췄습니다. x로 충돌한 Skill을 빼거나 Esc로 돌아가세요."); return; }
        try {
          let committed = false;
          withLock("veyrix2 (화면) 적용", () => {
            apply(current);
            if (ctx.shared) saveShared(ctx.project.root, { kits: [...kitsOn], skills: [...added] });
            writeSelection(ctx.machine.library, { key: ctx.project.key, kits: [...kitsOn], skills: [...added], agentsOff: [...agentsOff] });
            const files = [selectionPath(ctx.machine.library, ctx.project.key)];
            if (ctx.movedFrom) {
              const old = selectionPath(ctx.machine.library, ctx.movedFrom);
              rmSync(old, { force: true });
              files.push(old);
            }
            try {
              committed = commitLibraryFiles(ctx.machine.library, isManaged(ctx.machine), files,
                ctx.movedFrom ? `veyrix: move selection ${ctx.movedFrom} to ${ctx.project.key}` : `veyrix: select skills for ${ctx.project.key}`);
            } catch (e) { setMessage(`선택은 저장했지만 커밋하지 못했습니다: ${errorText(e)}`); }
          });
          setLastApplied(current);
          setSelectionCommitted(committed);
          setCtx({ ...ctx, applied: readState(ctx.project.root), firstVisit: false, movedFrom: null, library: libraryStatus(ctx.machine.library, isManaged(ctx.machine)) });
          go("done");
        } catch (e) { setMessage(errorText(e)); }
      }
    } else if (screen === "done") {
      if (input === "z" && ctx) {
        try {
          const r = withLock("veyrix2 (화면) 되돌리기", () => undo(ctx.project.root));
          setCtx({ ...ctx, applied: readState(ctx.project.root) });
          go("home");
          setMessage(r.undone ? "마지막 변경을 되돌렸습니다." : "되돌릴 변경이 없습니다.");
        } catch (e) { setMessage(errorText(e)); }
      } else if (key.return) { go("home"); setMessage("적용된 상태입니다. 다음 실행부터는 바뀐 점만 보여 줍니다."); }
      else if (input === "q") exit();
    } else if (screen === "error") {
      if (input === "q" || key.return || key.escape) exit();
    }
  });

  const header = (title: string) => (
    <Box justifyContent="space-between">
      <Text bold>{title}</Text>
      {ctx || initialMachine ? <ModeBadge mode={(ctx?.machine ?? initialMachine)!.mode} /> : null}
    </Box>
  );

  if (screen === "error") {
    return (
      <Frame>
        <Text bold color="red">이 프로젝트를 열 수 없습니다</Text>
        <Text>{fatal || "알 수 없는 오류입니다."}</Text>
        <Footer keys="Enter / q 나가기   ·   veyrix2 setup 으로 보관함을 다시 지정" />
      </Frame>
    );
  }

  if (screen === "agents") {
    return (
      <Frame>
        <Text bold>Veyrix 설정 (1/3) — 이 PC에서 쓸 에이전트</Text>
        <Text dimColor>설치된 에이전트를 찾아 미리 체크했습니다.</Text>
        <Box flexDirection="column" marginTop={1}>
          {AGENTS.map((a, i) => {
            const d = detection.find((x) => x.id === a.id)!;
            return <Item key={a.id} selected={i === cursor} mark={box(setupAgents[a.id])} label={a.name}
              desc={`${d.detected ? "감지됨" : "없음"}  ${tildify(d.path)}`} on={setupAgents[a.id]} />;
          })}
        </Box>
        <Footer keys="↑↓ 이동   Space 켜기/끄기   Enter 다음   q 나가기" />
      </Frame>
    );
  }

  if (screen === "mode") {
    const opts: [Mode, string, string][] = [
      ["personal", "개인 PC", "직접 수정했거나 다른 곳에서 만든 Skill이 있으면 백업한 뒤 덮어씁니다. 언제든 되돌릴 수 있습니다."],
      ["work", "업무 PC", "직접 수정했거나 다른 곳에서 만든 Skill이 있으면 멈추고 이유를 보여 줍니다."],
    ];
    return (
      <Frame>
        <Text bold>Veyrix 설정 (2/3) — 이 PC의 보호 수준</Text>
        <Box flexDirection="column" marginTop={1}>
          {opts.map(([m, title, desc], i) => (
            <Box key={m} flexDirection="column" marginBottom={1}>
              <Text color={i === cursor ? ACCENT : undefined}>{i === cursor ? "› " : "  "}{setupMode === m ? "●" : "○"} {title}</Text>
              <Text dimColor>    {desc}</Text>
            </Box>
          ))}
        </Box>
        <Text dimColor>어느 쪽이든 CLAUDE.md, 설정, 인증 파일은 건드리지 않습니다.</Text>
        <Footer keys="↑↓ 선택   Enter 다음   Esc 이전" />
      </Frame>
    );
  }

  if (screen === "library") {
    const def = defaultLibrary();
    return (
      <Frame>
        <Text bold>Veyrix 설정 (3/3) — 보관함</Text>
        <Text dimColor>보관함은 veyrix 저장소입니다: skills/, kits/, projects/</Text>
        <Box flexDirection="column" marginTop={1}>
          <Text color={cursor === 0 ? ACCENT : undefined}>{cursor === 0 ? "› " : "  "}veyrix 저장소를 {tildify(def)}에 두고 Veyrix가 관리  <Text dimColor>{libraryExists(def) ? "준비됨" : "아직 받지 않음"}</Text></Text>
          {!libraryExists(def) ? <Text color={cursor === 0 ? ACCENT : undefined}>    저장소 주소: <Text inverse={cursor === 0}>{urlInput || " "}</Text></Text> : null}
          <Text dimColor>    선택을 바꾸면 로컬 커밋, 동기화(y) 때 push합니다.</Text>
          <Text color={cursor === 1 ? ACCENT : undefined}>{cursor === 1 ? "› " : "  "}다른 폴더를 직접 관리: <Text inverse={cursor === 1}>{libInput || " "}</Text></Text>
          <Text dimColor>    Veyrix는 이 폴더에 커밋하지 않습니다 (개발용 checkout 등).</Text>
        </Box>
        {message ? <Text color="red">{message}</Text> : null}
        <Footer keys={cursor === 1 || !libraryExists(def) ? "입력   ↑↓ 선택   Enter 저장(받기)   Esc 이전" : "↑↓ 선택   Enter 저장   Esc 이전"} />
      </Frame>
    );
  }

  if (screen === "setupDone") {
    const m = readMachine();
    return (
      <Frame>
        <Text bold color="green">✓ 이 PC 설정 완료</Text>
        <Text>에이전트    <Text color={ACCENT}>{m?.agents.map((a) => agentById(a).name).join(" · ") || "없음"}</Text></Text>
        <Text>보호 수준   {m ? <ModeBadge mode={m.mode} /> : null}</Text>
        <Text>보관함      {m?.library}</Text>
        <Text>연결 방식   {m?.linkMode}</Text>
        <Box marginTop={1}><Text dimColor>이제 프로젝트 폴더에서 veyrix2를 실행하면 됩니다.</Text></Box>
        <Footer keys="Enter 이 폴더를 프로젝트로 열기   q 나가기" />
      </Frame>
    );
  }

  if (screen === "global") {
    const m = ctx?.machine ?? readMachine();
    if (!m) return <Frame><Text>이 PC 설정이 없습니다. veyrix2 setup을 먼저 실행하세요.</Text></Frame>;
    return <GlobalScreen machine={m} skills={ctx?.skills ?? safe(() => listSkills(m.library), [])}
      onBack={() => { if (atHome || !ctx) exit(); else { setCtx({ ...ctx, applied: readState(ctx.project.root) }); go("home"); } }} />;
  }

  if (!ctx) return <Frame><Text>불러오는 중…</Text></Frame>;

  if (screen === "home") {
    const list = rows();
    const total = wanted().length;
    // Agents count too: turning one on or off changes links and the record, so it needs Enter like a Skill.
    const appliedNow = ctx.applied
      ? [...ctx.applied.skills].sort().join(",") === withCompanions(ctx.machine.library, selectedSkills(kitsOn, added, ctx.kits)).skills.join(",")
        && [...ctx.applied.agents].sort().join(",") === [...projectAgents()].sort().join(",")
      : total === 0;
    return (
      <Frame>
        {header(ctx.project.name)}
        <Text dimColor>{ctx.project.key}</Text>
        {ctx.v1Error ? <Text color="red">v1 이관 불가: {ctx.v1Error}</Text> : null}
        {ctx.v1 ? <Text color="yellow">Veyrix v1으로 관리하던 프로젝트입니다. m을 눌러 이관하세요. Skill 파일은 바꾸지 않습니다.</Text> : null}
        {ctx.shared ? <Text color="magenta">팀 공유 중 · {SHARE_FILE}의 선택을 따릅니다</Text> : null}
        {ctx.movedFrom ? <Text color="yellow">Git 원격이 생겨 키가 바뀌었습니다. {ctx.movedFrom}에 저장된 선택을 불러왔습니다. 확인 후 적용하면 이 키로 옮기고 이전 항목을 지웁니다.</Text> : null}
        {ctx.firstVisit ? <Text dimColor>처음 여는 프로젝트입니다. 근거가 있는 키트를 미리 체크했습니다. 확인하기 전에는 아무것도 쓰지 않습니다.</Text> : null}
        {message ? <Text color="green">{message}</Text> : null}
        <Box flexDirection="column" marginTop={1}>
          {list.map((r, i) => {
            const sel = i === cursor;
            if (r.kind === "kit") {
              const on = kitsOn.has(r.s.kit.id);
              const calls = ctx.usage && on ? `  · 30일 ${r.s.kit.skills.reduce((n, id) => n + callsFor(ctx.usage!, id), 0)}회` : "";
              return <Item key={`k-${r.s.kit.id}`} selected={sel} mark={box(on)} on={on} dim={!r.s.matched && !on}
                label={r.s.kit.id} desc={(r.s.matched ? `근거 ${r.s.reason}` : r.s.kit.skills.join(" · ")) + calls} />;
            }
            if (r.kind === "added") return <Item key={`a-${r.id}`} selected={sel} mark="[x]" on label={r.id} desc={`직접 추가${ctx.usage ? `  · 30일 ${callsFor(ctx.usage, r.id)}회` : ""}`} />;
            if (r.kind === "more") return <Item key="more" selected={sel} mark=" ⋯" label={showAll ? "추천 키트만 보기" : `모든 키트 보기 (${r.hidden}개 더)`} desc="k" />;
            if (r.kind === "search") return <Item key="search" selected={sel} mark=" +" label="Skill 찾아서 추가" desc="s" />;
            return <Item key="agents" selected={sel} mark=" ⚙" label="에이전트" desc={`${projectAgents().map((a) => agentById(a).name).join(" · ") || "없음"}  (a)`} />;
          })}
        </Box>
        {unusedLine(ctx, wanted())}
        <Box marginTop={1}><Text dimColor>켜질 Skill {total}개 · {ctx.movedFrom ? "새 키로 저장 안 됨" : appliedNow ? "적용됨" : "아직 적용 안 됨"} · 보관함 {libraryLine(ctx.library)}</Text></Box>
        <Footer keys={`↑↓ 이동   Space 켜기/끄기   Enter 확인 후 적용   s 찾기   a 에이전트   g 전역   k 모든 키트   ${ctx.library.managed ? "y 동기화   " : ""}${ctx.v1 ? "m 이관   " : ""}t ${ctx.shared ? "공유 끄기" : "팀 공유"}   q 나가기`} />
      </Frame>
    );
  }

  if (screen === "search") {
    const res = results();
    const startAt = Math.max(0, Math.min(cursor - Math.floor(LIST_WINDOW / 2), res.length - LIST_WINDOW));
    return (
      <Frame>
        <Text bold>Skill 찾기</Text>
        <Text><Text color={ACCENT}>› </Text><Text inverse>{query || " "}</Text> <Text dimColor>{res.length}개</Text></Text>
        {message ? <Text color="yellow">{message}</Text> : null}
        <Box flexDirection="column" marginTop={1}>
          {res.slice(startAt, startAt + LIST_WINDOW).map((s, j) => {
            const i = startAt + j;
            const on = added.has(s.id);
            const badge = s.evidence === "NO_CLEAR_GAIN" ? "효과 없음" : s.evidence === "IMPROVED" ? "효과 있음" : s.evidence === "WORSE" ? "나빠짐" : "측정 전";
            return <Item key={s.id} selected={i === cursor} mark={box(on)} on={on} label={s.id}
              desc={`${s.status === "conditional" ? "[제한] " : ""}${badge} · ${s.description}`} />;
          })}
          {!res.length ? <Text dimColor>맞는 Skill이 없습니다. Tab을 누르면 보관함에 새 Skill을 등록합니다.</Text> : null}
        </Box>
        <Footer keys="입력하면 바로 걸러짐   ↑↓ 이동   Enter 추가/빼기   Tab 새 Skill 등록   Esc 홈으로" />
      </Frame>
    );
  }

  if (screen === "migrate" && ctx.v1) {
    const v = ctx.v1;
    return (
      <Frame>
        {header("Veyrix v1에서 이관")}
        <Box flexDirection="column" marginTop={1}>
          <Text>v1 고정 {v.v1.commit.slice(0, 12)} · {v.v1.target} · 프로필 {v.v1.profile}</Text>
          <Text>Skill {v.v1.skills.length}개 → 키트 [{v.selection.kits.join(", ") || "없음"}] + 개별 {v.selection.skills.length}개 (같은 구성)</Text>
          <Text>모드 {v.share ? `팀 공유 (이미 커밋된 Skill 파일 ${v.trackedV1}개, ${SHARE_FILE} 작성)` : "개인 (사본은 Git에서 숨김)"}</Text>
          <Text>인계 v1이 쓴 그대로인 파일 {Object.keys(v.owned.files).length}개, 링크 {Object.keys(v.owned.links).length}개</Text>
          {v.changed.length ? <Text color="yellow">v1이 쓴 뒤 수정된 경로 {v.changed.length}개는 그대로 두고 충돌로 보여 줍니다.</Text> : null}
          {v.missingAgents.length ? <Text color="yellow">이 PC에서 켜지 않은 에이전트: {v.missingAgents.map((a) => agentById(a).name).join(", ")}</Text> : null}
          <Text dimColor>정리 {v.retire.join(", ")} (먼저 백업)</Text>
        </Box>
        {message ? <Text color="red">{message}</Text> : null}
        <Footer keys="Enter 이관   Esc 취소" />
      </Frame>
    );
  }

  if (screen === "share") {
    const on = !ctx.shared;
    return (
      <Frame>
        {header(on ? "팀과 공유하기" : "팀 공유 끄기")}
        <Box flexDirection="column" marginTop={1}>
          {on ? (
            <>
              <Text>· {SHARE_FILE}에 지금 선택(키트·Skill)을 씁니다. 팀원과 같은 선택을 씁니다.</Text>
              <Text>· .agents/skills/ 사본을 Git에서 더 이상 숨기지 않습니다. 커밋은 직접 합니다.</Text>
              <Text>· 에이전트 링크(.claude/skills 등)와 .veyrix/는 계속 이 PC에만 둡니다.</Text>
              <Text dimColor>· Veyrix 없는 팀원: Codex·Pi·OpenCode·Antigravity는 커밋된 사본을 바로 읽습니다.</Text>
              <Text dimColor>  Claude Code·ZCode는 링크가 필요하므로 veyrix2를 한 번 실행해야 합니다.</Text>
            </>
          ) : (
            <>
              <Text>· {SHARE_FILE}의 선택을 내 보관함으로 옮기고 {SHARE_FILE}을 지웁니다.</Text>
              <Text>· .agents/skills/ 사본을 다시 Git에서 숨깁니다.</Text>
              <Text color={untrack ? ACCENT : undefined}>{untrack ? "[x]" : "[ ]"} 이미 커밋된 사본을 Git 추적에서 빼기 (파일은 남김) <Text dimColor>u</Text></Text>
            </>
          )}
        </Box>
        {message ? <Text color="red">{message}</Text> : null}
        <Footer keys={`Enter ${on ? "공유하기" : "공유 끄기"}   ${on ? "" : "u 추적 빼기   "}Esc 취소`} />
      </Frame>
    );
  }

  if (screen === "projAgents") {
    return (
      <Frame>
        <Text bold>이 프로젝트의 에이전트</Text>
        <Text dimColor>기본은 이 PC 설정을 따릅니다. 여기서 바꾸면 {ctx.project.name}에만 적용됩니다.</Text>
        <Box flexDirection="column" marginTop={1}>
          {ctx.machine.agents.map((id, i) => {
            const a = agentById(id);
            const on = !agentsOff.has(id);
            return <Item key={id} selected={i === cursor} mark={box(on)} on={on} label={a.name}
              desc={a.projectLink ? `링크 (${ctx.machine.linkMode})` : ".agents/skills 직접 읽음"} />;
          })}
          {!ctx.machine.agents.length ? <Text dimColor>이 PC에 켠 에이전트가 없습니다. veyrix2 setup으로 켜세요.</Text> : null}
        </Box>
        <Text dimColor>바꾼 뒤 홈에서 Enter로 확인하고 적용해야 저장됩니다.</Text>
        <Footer keys="↑↓ 이동   Space 켜기/끄기   Esc 홈으로" />
      </Frame>
    );
  }

  if (screen === "add") {
    return <AddScreen machine={ctx.machine} initial={/[/:]/.test(query) ? query : ""}
      onBack={() => go("search")}
      onDone={(id, committed) => {
        setCtx({ ...ctx, skills: listSkills(ctx.machine.library) });
        setAdded((v) => new Set([...v, id]));
        setQuery(id);
        go("search");
        setMessage(`${id}를 보관함에 등록하고 이 프로젝트 선택에 넣었습니다${committed ? " · 로컬 커밋함, 동기화(y) 때 push" : ""}. Esc → Enter로 적용하세요.`);
      }} />;
  }

  if (screen === "confirm" && current) {
    const s = summarize(current);
    const conditional = ctx.skills.filter((x) => x.status === "conditional" && s.after.includes(x.id) && !s.before.includes(x.id));
    return (
      <Frame>
        {header("적용할 변경")}
        <Box flexDirection="column" marginTop={1}>
          {s.added.map((id) => <Text key={`+${id}`}><Text color="green">+ </Text>{id}</Text>)}
          {s.changed.map((id) => <Text key={`~${id}`}><Text color="yellow">~ </Text>{id} <Text dimColor>업데이트</Text></Text>)}
          {s.removed.map((id) => <Text key={`-${id}`}><Text color="red">- </Text>{id}</Text>)}
          {[...skipped].map((id) => <Text key={`s${id}`} dimColor>– {id} 빠짐</Text>)}
          {current.conflicts.map((c) => (
            <Text key={`!${c.path}`} color={c.resolution === "overwrite" ? "yellow" : "red"}>
              ! {c.path}: {c.reason === "unowned" ? "Veyrix가 만들지 않음" : "Veyrix가 쓴 뒤 수정됨"} → {c.resolution === "overwrite" ? "백업 후 덮어씀" : "멈춤"}
            </Text>
          ))}
          {current.noop ? <Text dimColor>바꿀 것이 없습니다.</Text> : null}
        </Box>
        {s.links ? <Text dimColor>연결   {s.links}건 ({ctx.machine.linkMode})</Text> : null}
        {current.excludePath ? <Text dimColor>Git    .git/info/exclude에 Veyrix 블록 (커밋되지 않음)</Text> : null}
        {conditional.map((x) => <Text key={`l-${x.id}`} color="yellow">{x.id} 제한 사항: {x.limitations[0] ?? "카탈로그 참고"}</Text>)}
        {current.notes.map((n) => <Text key={n} dimColor>참고: {n}</Text>)}
        {message ? <Text color="red">{message}</Text> : null}
        <Footer keys={`${current.blocked ? "Enter 막힘" : "Enter 적용"}   ${ctx.machine.mode === "work" && (current.conflicts.length || skipped.size) ? "x 충돌 Skill 빼기/넣기   " : ""}Esc 취소`} />
      </Frame>
    );
  }

  if (screen === "done" && lastApplied) {
    const s = summarize(lastApplied);
    return (
      <Frame>
        <Text bold color="green">✓ 적용 완료</Text>
        <Text>켜진 Skill: {s.after.length ? s.after.join(", ") : "없음"}</Text>
        {lastApplied.conflicts.some((c) => c.resolution === "overwrite") ? <Text color="yellow">덮어쓴 파일은 ~/.veyrix/backups 에 백업했습니다.</Text> : null}
        {lastApplied.excludePath ? <Text>.git/info/exclude로 Git에서 제외했습니다.</Text> : null}
        <Text>선택을 보관함(projects/)에 저장했습니다{selectionCommitted ? " · 로컬 커밋함, 동기화(y) 때 push" : ""}.</Text>
        <Box marginTop={1}><Text dimColor>에이전트를 다시 시작하면 새 Skill을 찾습니다.</Text></Box>
        {message ? <Text color="red">{message}</Text> : null}
        <Footer keys="z 되돌리기   Enter 프로젝트로   q 나가기" />
      </Frame>
    );
  }

  return <Frame><Text>…</Text></Frame>;
}

/* ---------- helpers ---------- */

function safe<T>(f: () => T, fallback: T): T {
  try { return f(); } catch { return fallback; }
}

function safeLoad(machine: Machine, cwd: string, setFatal: (s: string) => void): Ctx | null {
  try {
    if (!libraryExists(machine.library)) throw new VeyrixError("LIBRARY_MISSING", `보관함을 찾을 수 없습니다: ${machine.library}`, "veyrix2 setup으로 보관함 폴더를 다시 지정하세요.");
    const project = projectFor(resolve(cwd));
    const kits = readKits(machine.library);
    const eff = effectiveSelection(machine.library, project);
    return {
      machine, project, kits, suggestions: suggest(project.root, kits), skills: listSkills(machine.library),
      applied: readState(project.root), firstVisit: !eff.saved && !eff.movedFrom, library: libraryStatus(machine.library, isManaged(machine)),
      shared: eff.shared, movedFrom: eff.movedFrom,
      ...v1Of(machine, project, kits),
      usage: machine.usage ? safe(() => skillUsage(project.root, 30), null) : null,
    };
  } catch (e) {
    setFatal(errorText(e));
    return null;
  }
}

function v1Of(machine: Machine, project: ProjectRef, kits: Kit[]): { v1: MigrationPlan | null; v1Error: string | null } {
  if (readState(project.root)) return { v1: null, v1Error: null };
  try {
    return { v1: planMigration(machine, project, kits), v1Error: null };
  } catch (e) {
    return { v1: null, v1Error: e instanceof VeyrixError && e.code === "NO_V1" ? null : errorText(e) };
  }
}

/** The selection to start from: the saved one, or the one saved under the folder-name key before a remote. */
function savedOf(ctx: Ctx) {
  const eff = safe(() => effectiveSelection(ctx.machine.library, ctx.project), null);
  return eff && (eff.saved || eff.movedFrom) ? eff : null;
}

function initialKits(ctx: Ctx | null): Set<string> {
  if (!ctx) return new Set();
  if (ctx.v1) return new Set(ctx.v1.selection.kits);
  const saved = savedOf(ctx);
  return new Set(saved ? saved.kits : ctx.suggestions.filter((s) => s.matched).map((s) => s.kit.id));
}

function toggle<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value); else next.add(value);
  return next;
}

const box = (on: boolean | undefined) => (on ? "[x]" : "[ ]");

function unusedLine(ctx: Ctx, wanted: string[]): React.JSX.Element | null {
  if (!ctx.usage || ctx.usage.sessions < 5) return null;
  const unused = wanted.filter((id) => callsFor(ctx.usage!, id) === 0);
  if (!unused.length) return null;
  return <Text color="yellow">최근 30일 Claude Code에서 안 쓴 Skill {unused.length}개: {unused.slice(0, 6).join(", ")}{unused.length > 6 ? " …" : ""}. Space로 끌 수 있습니다.</Text>;
}

function libraryLine(l: LibraryStatus): string {
  if (!l.managed) return "직접 관리";
  if (!l.branch) return "Git 저장소 아님";
  const parts = [l.ahead ? `push 대기 ${l.ahead}` : "", l.behind ? `받을 변경 ${l.behind}` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : "최신";
}

function summarize(p: Plan) {
  const before = p.prev?.skills ?? [];
  const after = p.next?.skills ?? [];
  const touched = new Set(p.ops.filter((o) => o.kind === "write").map((o) => o.path.split("/")[2]!));
  return {
    before, after,
    added: after.filter((s) => !before.includes(s)),
    removed: before.filter((s) => !after.includes(s)),
    changed: after.filter((s) => before.includes(s) && touched.has(s)),
    links: p.ops.filter((o) => o.kind === "link" || o.kind === "unlink").length,
  };
}

function Frame({ children }: { children: React.ReactNode }) {
  return <Box flexDirection="column" paddingX={1}>{children}</Box>;
}

function Footer({ keys }: { keys: string }) {
  return <Box marginTop={1}><Text dimColor>{keys}</Text></Box>;
}

function ModeBadge({ mode }: { mode: Mode }) {
  return mode === "personal" ? <Text color="cyan">[개인 PC]</Text> : <Text color="yellow">[업무 PC]</Text>;
}

/** One list row. The marker and label never shrink; only the description is truncated. */
export function Item({ selected, mark, label, desc, on, dim }: { selected: boolean; mark: string; label: string; desc?: string; on?: boolean; dim?: boolean }) {
  return (
    <Box>
      <Box flexShrink={0}>
        <Text color={ACCENT}>{selected ? "› " : "  "}</Text>
        <Text color={on ? ACCENT : undefined} dimColor={!on}>{mark} </Text>
        <Text dimColor={dim} bold={selected}>{label}</Text>
      </Box>
      {desc ? <Box flexShrink={1}><Text dimColor wrap="truncate-end">  {desc}</Text></Box> : null}
    </Box>
  );
}

/** Shows paths under the user's home as ~/… so they stay short and readable. */
export function tildify(path: string, home: string = userHome()): string {
  return path === home ? "~" : path.startsWith(home + "/") || path.startsWith(home + "\\") ? "~" + path.slice(home.length) : path;
}
