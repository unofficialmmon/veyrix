import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeSkillText, listFiles } from "./fsutil.js";
import { SKILL_ID } from "./library.js";
import { frontmatterField, splitFrontmatter } from "./frontmatter.js";

export type Severity = "block" | "warn" | "info";

export interface Finding {
  code: string;
  severity: Severity;
  path: string;
  line?: number;
  detail: string;
}

/** What a Skill can do when an agent follows it. Shown before registration; never enforced. */
export type Capability = "scripts" | "network" | "native-frontmatter" | "binary";

export interface ScanResult {
  capabilities: Capability[];
  findings: Finding[];
  /** Static quality signals from the Agent Skills spec and Anthropic's authoring guide. */
  quality: { name: string | null; descriptionChars: number; bodyLines: number };
  blocked: boolean;
}

const SCRIPT_EXT = /\.(sh|bash|zsh|ps1|bat|cmd|py|js|mjs|cjs|ts|rb|pl)$/i;
const HIDDEN = /[\u200B-\u200D\u2060\uFEFF\p{Bidi_Control}]/u;
const PIPE_TO_SHELL = /(curl|wget|iwr|Invoke-WebRequest)[^\n|]*\|\s*(sudo\s+)?(sh|bash|zsh|iex|python3?|node)\b/i;
const DESTRUCTIVE = /\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|\$HOME)(\s|$)|\bmkfs\b|\bdd\s+if=.+of=\/dev\//i;
const DECODE_EXEC = /base64\s+(-d|--decode)[^\n|]*\|\s*(sh|bash)|\beval\s*\(\s*(atob|Buffer\.from)/i;
const NETWORK = /\b(curl|wget|fetch\(|axios|requests\.(get|post)|urllib|Invoke-WebRequest|iwr)\b/i;
const NATIVE_KEYS = ["allowed-tools", "hooks", "model", "context", "agent"];

function isText(buf: Buffer): boolean {
  return !buf.subarray(0, 8000).includes(0);
}

/** Static scan of a Skill folder before it enters the library. Passing is not a safety proof. */
export function scanSkill(dir: string, id: string, files = listFiles(dir)): ScanResult {
  const findings: Finding[] = [];
  const caps = new Set<Capability>();
  const add = (f: Finding) => findings.push(f);

  const skillMd = join(dir, "SKILL.md");
  let name: string | null = null;
  let description = "";
  let bodyLines = 0;
  if (!files.includes("SKILL.md") || !lstatSync(skillMd).isFile()) {
    add({ code: "missing-skill-md", severity: "block", path: "SKILL.md", detail: "폴더에 SKILL.md가 없습니다." });
  } else {
    const text = decodeSkillText(readFileSync(skillMd));
    const fm = splitFrontmatter(text);
    if (!fm) add({ code: "no-frontmatter", severity: "block", path: "SKILL.md", detail: "SKILL.md에 YAML frontmatter가 없습니다." });
    else {
      const head = fm.head;
      name = frontmatterField(head, "name") || null;
      description = frontmatterField(head, "description") ?? "";
      bodyLines = fm.body.split("\n").length;
      if (!name) add({ code: "no-name", severity: "block", path: "SKILL.md", detail: "frontmatter에 name이 없습니다." });
      else if (name !== id) add({ code: "name-mismatch", severity: "warn", path: "SKILL.md", detail: `frontmatter의 name과 폴더 ID가 다릅니다: "${name}" ≠ "${id}".` });
      if (!SKILL_ID.test(id)) add({ code: "bad-id", severity: "block", path: ".", detail: `올바른 Skill ID가 아닙니다: "${id}" (소문자, 숫자, 하이픈만).` });
      if (!description) add({ code: "no-description", severity: "block", path: "SKILL.md", detail: "frontmatter에 description이 없습니다. 에이전트가 언제 쓸지 판단할 수 없습니다." });
      else if (description.length > 1024) add({ code: "long-description", severity: "warn", path: "SKILL.md", detail: `description이 ${description.length}자입니다 (명세 한도 1024자).` });
      if (bodyLines > 500) add({ code: "long-body", severity: "warn", path: "SKILL.md", detail: `본문이 ${bodyLines}줄입니다 (가이드: 500줄 미만).` });
      for (const key of NATIVE_KEYS) {
        if (new RegExp(`^${key}:`, "m").test(head)) {
          caps.add("native-frontmatter");
          add({ code: "native-frontmatter", severity: "info", path: "SKILL.md", detail: `frontmatter에 "${key}" 설정이 있습니다. Skill을 실행하면 Claude Code의 권한이나 동작이 바뀔 수 있습니다.` });
        }
      }
    }
  }

  for (const rel of files) {
    const full = join(dir, ...rel.split("/"));
    const st = lstatSync(full);
    if (!st.isFile()) { add({ code: "link", severity: "block", path: rel, detail: "Skill 안의 링크는 받지 않습니다." }); continue; }
    const buf = readFileSync(full);
    const script = SCRIPT_EXT.test(rel) || (st.mode & 0o111) !== 0;
    if (script) caps.add("scripts");
    if (!isText(buf)) { caps.add("binary"); if (buf.length > 5_000_000) add({ code: "large-binary", severity: "warn", path: rel, detail: `${Math.round(buf.length / 1e6)} MB 바이너리 파일입니다.` }); continue; }
    const lines = decodeSkillText(buf).split("\n");
    lines.forEach((text, i) => {
      const line = i + 1;
      if (HIDDEN.test(text)) add({ code: "hidden-unicode", severity: "block", path: rel, line, detail: "보이지 않거나 글자 방향을 바꾸는 문자는 지시를 숨길 수 있습니다." });
      if (PIPE_TO_SHELL.test(text)) add({ code: "pipe-to-shell", severity: "block", path: rel, line, detail: "코드를 받아서 바로 실행합니다." });
      if (DECODE_EXEC.test(text)) add({ code: "decode-exec", severity: "block", path: rel, line, detail: "숨긴 코드를 디코딩해 실행합니다." });
      if (DESTRUCTIVE.test(text)) add({ code: "destructive", severity: "block", path: rel, line, detail: "홈 폴더나 루트 폴더를 지우는 명령입니다." });
      if (NETWORK.test(text) && (script || rel.endsWith(".md"))) caps.add("network");
    });
  }
  return {
    capabilities: [...caps].sort(),
    findings,
    quality: { name, descriptionChars: description.length, bodyLines },
    blocked: findings.some((f) => f.severity === "block"),
  };
}

/** Recognizes common licenses from the text. Returns null when unknown. */
export function detectLicense(text: string): string | null {
  const t = text.slice(0, 4000);
  if (/MIT License|Permission is hereby granted, free of charge/i.test(t)) return "MIT";
  if (/Apache License,?\s+Version 2\.0/i.test(t)) return "Apache-2.0";
  if (/BSD 3-Clause|Redistributions in binary form must reproduce/i.test(t)) return "BSD";
  if (/Mozilla Public License,? v?\.?\s*2\.0/i.test(t)) return "MPL-2.0";
  if (/GNU (AFFERO|LESSER)? ?GENERAL PUBLIC LICENSE/i.test(t)) return "GPL-family";
  if (/Creative Commons Attribution-ShareAlike/i.test(t)) return "CC-BY-SA";
  if (/Creative Commons Attribution/i.test(t)) return "CC-BY";
  if (/This is free and unencumbered software released into the public domain/i.test(t)) return "Unlicense";
  return null;
}
