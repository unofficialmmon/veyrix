import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { listFiles } from "./fsutil.js";
import { SKILL_ID } from "./library.js";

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
const HIDDEN = /[​-‍⁠﻿‪-‮⁦-⁩]/;
const PIPE_TO_SHELL = /(curl|wget|iwr|Invoke-WebRequest)[^\n|]*\|\s*(sudo\s+)?(sh|bash|zsh|iex|python3?|node)\b/i;
const DESTRUCTIVE = /\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|\$HOME)(\s|$)|\bmkfs\b|\bdd\s+if=.+of=\/dev\//i;
const DECODE_EXEC = /base64\s+(-d|--decode)[^\n|]*\|\s*(sh|bash)|\beval\s*\(\s*(atob|Buffer\.from)/i;
const NETWORK = /\b(curl|wget|fetch\(|axios|requests\.(get|post)|urllib|Invoke-WebRequest|iwr)\b/i;
const NATIVE_KEYS = ["allowed-tools", "hooks", "model", "context", "agent"];

function isText(buf: Buffer): boolean {
  return !buf.subarray(0, 8000).includes(0);
}

/** Static scan of a Skill folder before it enters the library. Passing is not a safety proof. */
export function scanSkill(dir: string, id: string): ScanResult {
  const findings: Finding[] = [];
  const caps = new Set<Capability>();
  const add = (f: Finding) => findings.push(f);

  const skillMd = join(dir, "SKILL.md");
  let name: string | null = null;
  let description = "";
  let bodyLines = 0;
  if (!existsSync(skillMd)) {
    add({ code: "missing-skill-md", severity: "block", path: "SKILL.md", detail: "No SKILL.md in the folder." });
  } else {
    const text = readFileSync(skillMd, "utf8");
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
    if (!m) add({ code: "no-frontmatter", severity: "block", path: "SKILL.md", detail: "SKILL.md has no YAML frontmatter." });
    else {
      const head = m[1]!;
      name = /^name:\s*["']?([^"'\n]+?)["']?\s*$/m.exec(head)?.[1] ?? null;
      description = (/^description:\s*(.+)$/m.exec(head)?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
      bodyLines = m[2]!.split("\n").length;
      if (!name) add({ code: "no-name", severity: "block", path: "SKILL.md", detail: "Frontmatter has no name." });
      else if (name !== id) add({ code: "name-mismatch", severity: "warn", path: "SKILL.md", detail: `Frontmatter name "${name}" differs from the folder ID "${id}".` });
      if (!SKILL_ID.test(id)) add({ code: "bad-id", severity: "block", path: ".", detail: `"${id}" is not a valid Skill ID (lowercase letters, digits, hyphens).` });
      if (!description) add({ code: "no-description", severity: "block", path: "SKILL.md", detail: "Frontmatter has no description; agents cannot decide when to use it." });
      else if (description.length > 1024) add({ code: "long-description", severity: "warn", path: "SKILL.md", detail: `Description is ${description.length} characters (spec limit 1024).` });
      if (bodyLines > 500) add({ code: "long-body", severity: "warn", path: "SKILL.md", detail: `Body is ${bodyLines} lines (guide: under 500).` });
      for (const key of NATIVE_KEYS) {
        if (new RegExp(`^${key}:`, "m").test(head)) {
          caps.add("native-frontmatter");
          add({ code: "native-frontmatter", severity: "info", path: "SKILL.md", detail: `Frontmatter sets "${key}"; Claude Code can change permissions or behavior when the Skill runs.` });
        }
      }
    }
  }

  for (const rel of listFiles(dir)) {
    const full = join(dir, ...rel.split("/"));
    const st = statSync(full);
    if (!st.isFile()) { add({ code: "link", severity: "block", path: rel, detail: "Links inside a Skill are not accepted." }); continue; }
    const buf = readFileSync(full);
    const script = SCRIPT_EXT.test(rel) || (st.mode & 0o111) !== 0;
    if (script) caps.add("scripts");
    if (!isText(buf)) { caps.add("binary"); if (buf.length > 5_000_000) add({ code: "large-binary", severity: "warn", path: rel, detail: `${Math.round(buf.length / 1e6)} MB binary file.` }); continue; }
    const lines = buf.toString("utf8").split("\n");
    lines.forEach((text, i) => {
      const line = i + 1;
      if (HIDDEN.test(text)) add({ code: "hidden-unicode", severity: "block", path: rel, line, detail: "Invisible or direction-changing characters can hide instructions." });
      if (PIPE_TO_SHELL.test(text)) add({ code: "pipe-to-shell", severity: "block", path: rel, line, detail: "Downloads and runs code in one step." });
      if (DECODE_EXEC.test(text)) add({ code: "decode-exec", severity: "block", path: rel, line, detail: "Decodes and runs hidden code." });
      if (DESTRUCTIVE.test(text)) add({ code: "destructive", severity: "block", path: rel, line, detail: "Destructive command on the home or root folder." });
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
