import { Box, Text, useInput } from "ink";
import React, { useState } from "react";
import { agentById, type AgentId } from "../agents.js";
import { apply, undo } from "../apply.js";
import { listSkills, searchSkills, type SkillInfo } from "../catalog.js";
import { withLock } from "../lock.js";
import { applyGlobalMigration, globalPlan, planGlobalMigration, readGlobal, saveGlobal, type GlobalMigration } from "../global.js";
import { INSTRUCTION_PATHS, INSTRUCTION_TARGETS } from "../instructions.js";
import { VeyrixError } from "../library.js";
import type { Machine } from "../machine.js";
import type { Plan } from "../plan.js";
import { userHome } from "../platform.js";
import { readState } from "../state.js";
import { AddScreen } from "./AddScreen.js";
import { Item } from "./App.js";

type View = "list" | "search" | "add" | "confirm" | "done" | "migrate";
type Row = { kind: "skill"; id: string } | { kind: "search" } | { kind: "instr"; agent: AgentId };

const LIST_WINDOW = 12;
const errorText = (e: unknown) => (e instanceof VeyrixError ? `${e.message}. ${e.nextAction}` : (e as Error).message);
const toggle = <T,>(set: Set<T>, v: T): Set<T> => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };

function migrationOf(): { mg: GlobalMigration | null; error: string | null } {
  try { return { mg: planGlobalMigration(), error: null }; } catch (e) { return { mg: null, error: errorText(e) }; }
}

/** Skills and instructions for every project. Opened with g from a project, or directly in the home folder. */
export function GlobalScreen({ machine, skills: initialSkills, onBack }: { machine: Machine; skills: SkillInfo[]; onBack: () => void }): React.JSX.Element {
  const [skills, setSkills] = useState(initialSkills);
  const saved = (() => { try { return readGlobal(machine.library); } catch { return null; } })();
  const [chosen, setChosen] = useState<Set<string>>(new Set(saved?.skills ?? []));
  const [instr, setInstr] = useState<Set<AgentId>>(new Set(saved?.instructions ?? []));
  const [view, setView] = useState<View>("list");
  const [cursor, setCursor] = useState(0);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [current, setCurrent] = useState<Plan | null>(null);
  const [v1, setV1] = useState(migrationOf);
  const [applied, setApplied] = useState(() => readState(userHome()));

  const instrAgents = machine.agents.filter((a) => INSTRUCTION_TARGETS[a]);
  const rows = (): Row[] => [
    ...[...chosen].sort().map((id) => ({ kind: "skill", id }) as Row),
    { kind: "search" },
    ...instrAgents.map((agent) => ({ kind: "instr", agent }) as Row),
  ];
  const results = () => searchSkills(skills, query);
  const selection = () => ({ skills: [...chosen], instructions: [...instr] });
  const go = (v: View, c = 0) => { setView(v); setCursor(c); setMessage(""); };

  useInput((input, key) => {
    const n = view === "list" ? rows().length : view === "search" ? results().length : 0;
    if (key.upArrow) { if (n) setCursor((c) => (c - 1 + n) % n); return; }
    if (key.downArrow) { if (n) setCursor((c) => (c + 1) % n); return; }
    if (view === "list") {
      const row = rows()[cursor];
      if (key.escape || input === "q") { onBack(); return; }
      if (input === "m" && v1.mg) { go("migrate"); return; }
      if (input === "s") { go("search"); return; }
      if (input === " " && row) {
        if (row.kind === "skill") { setChosen((v) => toggle(v, row.id)); setCursor((c) => Math.max(0, Math.min(c, rows().length - 2))); }
        else if (row.kind === "instr") setInstr((v) => toggle(v, row.agent));
        return;
      }
      if (key.return && row) {
        if (row.kind === "search") { go("search"); return; }
        try { setCurrent(globalPlan(machine, selection())); go("confirm"); } catch (e) { setMessage(errorText(e)); }
      }
    } else if (view === "search") {
      if (key.escape) { go("list"); return; }
      if (key.tab) { go("add"); return; }
      if (key.return) { const s = results()[cursor]; if (s) setChosen((v) => toggle(v, s.id)); return; }
      if (key.backspace || key.delete) { setQuery((q) => q.slice(0, -1)); setCursor(0); }
      else if (input && !key.ctrl && !key.meta && !key.tab) { setQuery((q) => q + input); setCursor(0); }
    } else if (view === "add") {
      return; // AddScreen handles its own keys
    } else if (view === "migrate" && v1.mg) {
      if (key.escape) { go("list"); return; }
      if (key.return) {
        try {
          const mg = v1.mg;
          const r = withLock("veyrix2 (화면) 전역 이관", () => applyGlobalMigration(machine, mg));
          setChosen(new Set(v1.mg.selection.skills));
          setInstr(new Set(v1.mg.selection.instructions));
          setV1({ mg: null, error: null });
          setApplied(readState(userHome()));
          go("list");
          setMessage(r.commitError ? `이관했지만 선택을 커밋하지 못했습니다: ${r.commitError}` : "v1 전역 상태를 이관했습니다. Enter로 지침을 Veyrix 2 형식으로 다시 쓰세요.");
        } catch (e) { setMessage(errorText(e)); }
      }
    } else if (view === "confirm" && current) {
      if (key.escape) { go("list"); return; }
      if (key.return) {
        if (current.blocked) { setMessage("홈 폴더에서 Veyrix가 만들지 않은 파일은 바꾸지 않습니다. 직접 옮기거나 해당 Skill·에이전트를 빼세요."); return; }
        try {
          const changed = JSON.stringify({ skills: [...(saved?.skills ?? [])].sort(), instructions: [...(saved?.instructions ?? [])].sort() })
            !== JSON.stringify({ skills: [...chosen].sort(), instructions: [...instr].sort() });
          const r = withLock("veyrix2 (화면) 전역 적용", () => {
            apply(current);
            return changed ? saveGlobal(machine, selection()) : { committed: false };
          });
          setApplied(readState(userHome()));
          go("done");
          if ("commitError" in r && r.commitError) setMessage(`선택은 저장했지만 커밋하지 못했습니다: ${r.commitError}`);
        } catch (e) { setMessage(errorText(e)); }
      }
    } else if (view === "done") {
      if (input === "z") {
        try { const r = withLock("veyrix2 (화면) 전역 되돌리기", () => undo(userHome())); setApplied(readState(userHome())); go("list"); setMessage(r.undone ? "마지막 전역 변경을 되돌렸습니다." : "되돌릴 변경이 없습니다."); }
        catch (e) { setMessage(errorText(e)); }
      } else if (key.return || key.escape) go("list");
      else if (input === "q") onBack();
    }
  });

  if (view === "add") {
    return <AddScreen machine={machine} initial={/[/:]/.test(query) ? query : ""} onBack={() => go("search")}
      onDone={(id, committed) => {
        setSkills(listSkills(machine.library));
        setChosen((v) => new Set([...v, id]));
        setQuery(id);
        go("search");
        setMessage(`${id}를 보관함에 등록하고 전역 선택에 넣었습니다${committed ? " · 로컬 커밋함" : ""}. Esc → Enter로 적용하세요.`);
      }} />;
  }

  if (view === "search") {
    const res = results();
    const startAt = Math.max(0, Math.min(cursor - Math.floor(LIST_WINDOW / 2), res.length - LIST_WINDOW));
    return (
      <Box flexDirection="column" paddingX={1}>
        <Text bold>전역 Skill 찾기</Text>
        <Text><Text color="cyan">› </Text><Text inverse>{query || " "}</Text> <Text dimColor>{res.length}개</Text></Text>
        <Box flexDirection="column" marginTop={1}>
          {res.slice(startAt, startAt + LIST_WINDOW).map((s, j) => {
            const i = startAt + j;
            const on = chosen.has(s.id);
            return <Item key={s.id} selected={i === cursor} mark={on ? "[x]" : "[ ]"} on={on} label={s.id} desc={s.description} />;
          })}
        </Box>
        {!res.length ? <Text dimColor>맞는 Skill이 없습니다. Tab을 누르면 보관함에 새 Skill을 등록합니다.</Text> : null}
        {message ? <Text color="green">{message}</Text> : null}
        <Footer keys="입력하면 바로 걸러짐   ↑↓ 이동   Enter 추가/빼기   Tab 새 Skill 등록   Esc 돌아가기" />
      </Box>
    );
  }

  if (view === "migrate" && v1.mg) {
    const mg = v1.mg;
    return (
      <Box flexDirection="column" paddingX={1}>
        <Text bold>v1 전역 상태 이관</Text>
        <Text>Skill {mg.selection.skills.length}개{mg.selection.skills.length ? `: ${mg.selection.skills.join(", ")}` : ""}</Text>
        <Text>지침: {mg.selection.instructions.map((a) => agentById(a).name).join(", ") || "없음"}</Text>
        <Text dimColor>v1이 쓴 파일 {Object.keys(mg.owned.files).length}개, 링크 {Object.keys(mg.owned.links).length}개를 이어받습니다. Skill·지침 파일은 바꾸지 않습니다.</Text>
        {mg.changed.map((p) => <Text key={p} color="yellow">! ~/{p}: v1이 쓴 뒤 수정됨 → 그대로 둠 (적용할 때 멈춤)</Text>)}
        <Text dimColor>v1 상태 파일은 백업한 뒤 정리합니다: {mg.retire.map((p) => `~/${p}`).join(", ")}</Text>
        {message ? <Text color="red">{message}</Text> : null}
        <Footer keys="Enter 이관   Esc 취소" />
      </Box>
    );
  }

  if (view === "confirm" && current) {
    const before = current.prev?.skills ?? [];
    const after = current.next?.skills ?? [];
    const instrOps = current.ops.filter((o) => INSTRUCTION_PATHS.includes(o.path));
    const links = current.ops.filter((o) => o.kind === "link" || o.kind === "unlink").length;
    return (
      <Box flexDirection="column" paddingX={1}>
        <Text bold>적용할 전역 변경</Text>
        <Box flexDirection="column" marginTop={1}>
          {after.filter((s) => !before.includes(s)).map((id) => <Text key={`+${id}`}><Text color="green">+ </Text>{id}</Text>)}
          {before.filter((s) => !after.includes(s)).map((id) => <Text key={`-${id}`}><Text color="red">- </Text>{id}</Text>)}
          {instrOps.map((o) => (
            <Text key={`i${o.path}`}>
              <Text color={o.kind === "write" ? (o.change === "create" ? "green" : "yellow") : "red"}>{o.kind === "write" ? (o.change === "create" ? "+ " : "~ ") : "- "}</Text>
              ~/{o.path} <Text dimColor>{o.kind === "write" ? (o.change === "create" ? "지침 추가" : "지침 다시 씀") : "지침 삭제"}</Text>
            </Text>
          ))}
          {current.conflicts.map((c) => (
            <Text key={`!${c.path}`} color="red">! ~/{c.path}: {c.reason === "unowned" ? "Veyrix가 만들지 않음" : "Veyrix가 쓴 뒤 수정됨"} → 멈춤</Text>
          ))}
          {current.noop ? <Text dimColor>바꿀 것이 없습니다.</Text> : null}
        </Box>
        {links ? <Text dimColor>연결   {links}건 (~/.claude/skills)</Text> : null}
        {current.notes.map((n) => <Text key={n} dimColor>참고: {n}</Text>)}
        {message ? <Text color="red">{message}</Text> : null}
        <Footer keys={`${current.blocked ? "Enter 막힘" : "Enter 적용"}   Esc 취소`} />
      </Box>
    );
  }

  if (view === "done") {
    return (
      <Box flexDirection="column" paddingX={1}>
        <Text bold color="green">✓ 전역 적용 완료</Text>
        <Text>전역 Skill: {applied?.skills.length ? applied.skills.join(", ") : "없음"}</Text>
        <Text>지침: {[...instr].filter((a) => machine.agents.includes(a)).map((a) => agentById(a).name).join(", ") || "없음"}</Text>
        <Box marginTop={1}><Text dimColor>에이전트를 다시 시작하면 바뀐 내용을 읽습니다.</Text></Box>
        {message ? <Text color="red">{message}</Text> : null}
        <Footer keys="z 되돌리기   Enter 돌아가기   q 나가기" />
      </Box>
    );
  }

  const list = rows();
  return (
    <Box flexDirection="column" paddingX={1}>
      <Text bold>전역 · 모든 프로젝트에 쓰는 Skill과 지침</Text>
      <Text dimColor>홈 폴더에 씁니다. 다른 도구가 설치한 파일은 바꾸지 않습니다.</Text>
      {v1.mg ? <Text color="yellow">Veyrix v1이 관리하던 전역 상태가 있습니다. m을 눌러 이관하세요.</Text> : null}
      {v1.error ? <Text color="red">v1 전역 이관 불가: {v1.error}</Text> : null}
      {message ? <Text color="green">{message}</Text> : null}
      <Box flexDirection="column" marginTop={1}>
        <Text bold>Skill</Text>
        {list.map((r, i) => {
          const sel = i === cursor;
          if (r.kind === "skill") return <Item key={`s-${r.id}`} selected={sel} mark="[x]" on label={r.id} desc={skills.find((s) => s.id === r.id)?.description ?? ""} />;
          if (r.kind === "search") return <Item key="search" selected={sel} mark=" +" label="Skill 찾아서 추가" desc="s" />;
          return null;
        })}
        <Box marginTop={1}><Text bold>지침</Text><Text dimColor>  템플릿 + ~/.agents/AGENTS.local.md</Text></Box>
        {list.map((r, i) => r.kind === "instr"
          ? <Item key={`i-${r.agent}`} selected={i === cursor} mark={instr.has(r.agent) ? "[x]" : "[ ]"} on={instr.has(r.agent)} label={agentById(r.agent).name} desc={`~/${INSTRUCTION_TARGETS[r.agent]}`} />
          : null)}
        {!instrAgents.length ? <Text dimColor>이 PC에서 지침을 받을 에이전트가 없습니다.</Text> : null}
      </Box>
      <Box marginTop={1}><Text dimColor>적용된 전역 Skill {applied?.skills.length ?? 0}개 · 보호: 홈 폴더는 항상 충돌 시 멈춤</Text></Box>
      <Footer keys={`↑↓ 이동   Space 켜기/끄기   Enter 확인 후 적용   s 찾기   ${v1.mg ? "m 이관   " : ""}Esc 돌아가기`} />
    </Box>
  );
}

function Footer({ keys }: { keys: string }) {
  return <Box marginTop={1}><Text dimColor>{keys}</Text></Box>;
}
