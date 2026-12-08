import { Box, Text, useInput } from "ink";
import React, { useState } from "react";
import { VeyrixError } from "../library.js";
import { commitLibraryFiles } from "../libsync.js";
import { withLock } from "../lock.js";
import { isManaged, type Machine } from "../machine.js";
import { addSkill, parseSource, type Review, type SourceSpec } from "../source.js";
import { Item } from "./App.js";

type View = "input" | "loading" | "review" | "saving";

const errorText = (e: unknown) => (e instanceof VeyrixError ? `${e.message}. ${e.nextAction}` : (e as Error).message);
const CAPABILITY: Record<string, string> = { scripts: "스크립트 포함", network: "네트워크 사용", "native-frontmatter": "Claude 전용 설정(allowed-tools 등)", binary: "바이너리 파일" };

/** "source [path]": a GitHub folder URL, owner/repo/path[@ref], or a Git URL followed by the folder inside it. */
export function sourceOf(text: string): SourceSpec {
  const [spec = "", path] = text.trim().split(/\s+/, 2);
  return parseSource(spec, path ? { path } : {});
}

/**
 * Registers a new Skill in the library: fetch → scan → review → register. Findings that stop registration
 * must each be allowed explicitly (the same rule as `library add --allow <code>`). Nothing is written before Enter on the review.
 */
export function AddScreen({ machine, initial, onDone, onBack }: {
  machine: Machine; initial: string; onDone: (id: string, committed: boolean) => void; onBack: () => void;
}): React.JSX.Element {
  const [text, setText] = useState(initial);
  const [view, setView] = useState<View>("input");
  const [review, setReview] = useState<Review | null>(null);
  const [allowed, setAllowed] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState(0);
  const [message, setMessage] = useState("");

  const blockCodes = (): string[] => (review ? [...new Set(review.scan.findings.filter((f) => f.severity === "block").map((f) => f.code))].sort() : []);
  // Defer the slow Git work one tick so the "loading" frame renders first.
  const later = (f: () => void) => setTimeout(f, 10);

  useInput((input, key) => {
    if (view === "input") {
      if (key.escape) { onBack(); return; }
      if (key.return) {
        if (!text.trim()) { setMessage("주소를 입력하세요."); return; }
        setView("loading"); setMessage("");
        later(() => {
          try {
            const r = addSkill(machine.library, sourceOf(text), { dryRun: true });
            setReview(r); setAllowed(new Set()); setCursor(0); setView("review");
          } catch (e) { setMessage(errorText(e)); setView("input"); }
        });
        return;
      }
      if (key.backspace || key.delete) setText((t) => t.slice(0, -1));
      else if (input && !key.ctrl && !key.meta && !key.tab) setText((t) => t + input);
    } else if (view === "review" && review) {
      const codes = blockCodes();
      if (key.escape) { setView("input"); setMessage(""); return; }
      if (key.upArrow && codes.length) { setCursor((c) => (c - 1 + codes.length) % codes.length); return; }
      if (key.downArrow && codes.length) { setCursor((c) => (c + 1) % codes.length); return; }
      if (input === " " && codes[cursor]) {
        const code = codes[cursor]!;
        setAllowed((v) => { const n = new Set(v); if (n.has(code)) n.delete(code); else n.add(code); return n; });
        return;
      }
      if (key.return) {
        const left = codes.filter((c) => !allowed.has(c));
        if (left.length) { setMessage(`등록을 막는 항목이 남아 있습니다: ${left.join(", ")}. 내용을 확인했다면 Space로 하나씩 허용하세요.`); return; }
        setView("saving");
        later(() => {
          try {
            const { r, committed } = withLock("veyrix2 (화면) Skill 등록", () => {
              const r = addSkill(machine.library, sourceOf(text), { allow: [...allowed] });
              return { r, committed: r.written.length ? commitLibraryFiles(machine.library, isManaged(machine), r.written, `veyrix: add skill ${r.id} (${r.commit.slice(0, 12)})`) : false };
            });
            onDone(r.id, committed);
          } catch (e) { setMessage(errorText(e)); setView("review"); }
        });
      }
    }
  });

  if (view === "loading" || view === "saving") {
    return <Box paddingX={1}><Text>{view === "loading" ? "가져와서 검사하는 중…" : "보관함에 등록하는 중…"}</Text></Box>;
  }

  if (view === "review" && review) {
    const codes = blockCodes();
    const warns = review.scan.findings.filter((f) => f.severity !== "block");
    return (
      <Box flexDirection="column" paddingX={1}>
        <Text bold>보관함에 등록할 Skill</Text>
        <Box flexDirection="column" marginTop={1}>
          <Text>Skill     {review.id}</Text>
          <Text>출처      {review.source.url}{review.source.path ? `  (${review.source.path})` : ""}</Text>
          <Text>커밋      {review.commit.slice(0, 12)} <Text dimColor>(이 커밋으로 고정)</Text></Text>
          <Text>파일      {review.files}개 · {Math.ceil(review.bytes / 1024)} KB</Text>
          <Text>라이선스  {review.license ?? <Text color="yellow">찾지 못함 — 사용 조건을 직접 확인하세요</Text>}</Text>
          <Text>할 수 있는 일  {review.scan.capabilities.length ? review.scan.capabilities.map((c) => CAPABILITY[c] ?? c).join(", ") : "지침만 (스크립트·네트워크 없음)"}</Text>
        </Box>
        {codes.length ? (
          <Box flexDirection="column" marginTop={1}>
            <Text color="red">등록을 막는 항목 (확인했다면 Space로 허용)</Text>
            {codes.map((code, i) => {
              const f = review.scan.findings.find((x) => x.code === code)!;
              return <Item key={code} selected={i === cursor} mark={allowed.has(code) ? "[허용]" : "[ 막음 ]"} on={allowed.has(code)} label={code} desc={`${f.path}${f.line ? `:${f.line}` : ""} ${f.detail}`} />;
            })}
          </Box>
        ) : null}
        {warns.map((f, i) => <Text key={`w${i}`} color="yellow">주의 {f.code}: {f.path}{f.line ? `:${f.line}` : ""} {f.detail}</Text>)}
        <Box marginTop={1}><Text dimColor>검사를 통과해도 안전이 증명된 것은 아닙니다. 파일은 실행 권한 없이 저장합니다.</Text></Box>
        {message ? <Text color="red">{message}</Text> : null}
        <Box marginTop={1}><Text dimColor>{codes.length ? "↑↓ 이동   Space 허용/막음   " : ""}Enter 등록   Esc 주소 다시 입력</Text></Box>
      </Box>
    );
  }

  return (
    <Box flexDirection="column" paddingX={1}>
      <Text bold>보관함에 새 Skill 등록</Text>
      <Text dimColor>GitHub 폴더 주소, owner/repo/경로[@ref], 또는 &quot;Git주소 폴더경로&quot;</Text>
      <Text><Text color="cyan">› </Text><Text inverse>{text || " "}</Text></Text>
      {message ? <Text color="red">{message}</Text> : null}
      <Box marginTop={1}><Text dimColor>Enter 가져와서 검사   Esc 돌아가기   (확인하기 전에는 아무것도 쓰지 않습니다)</Text></Box>
    </Box>
  );
}
