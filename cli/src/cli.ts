#!/usr/bin/env node
import { resolve } from "node:path";
import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { detectAgents, isAgentId, type AgentId } from "./agents.js";
import { apply, undo } from "./apply.js";
import { VeyrixError } from "./library.js";
import { plan, type Plan } from "./plan.js";
import { defaultLinkMode, userHome, type LinkMode, type Mode } from "./platform.js";
import { gitRoot } from "./project.js";
import { status, statusText } from "./status.js";
import { evalCommand, globalCommand, libraryCommand, migrateCommand, scorecardCommand, shareCommand, syncCommand, usageCommand, type CommandInput } from "./libcli.js";
import { withLock } from "./lock.js";

export const VERSION = "2.0.0-alpha.3";

interface Args { cmd: string; rest: string[]; flags: Map<string, string[]>; bools: Set<string> }

function parse(argv: string[]): Args {
  const flags = new Map<string, string[]>();
  const bools = new Set<string>();
  const BOOL = new Set(["yes", "y", "json", "help", "version", "untrack", "share", "personal", "enable", "disable", "force"]);
  let cmd = "";
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("-")) {
      const name = a.replace(/^-+/, "");
      if (BOOL.has(name)) { bools.add(name === "y" ? "yes" : name); continue; }
      const value = argv[++i];
      if (value === undefined) throw new VeyrixError("USAGE", `${a}에 값이 없습니다`, "veyrix2 --help를 실행하세요.");
      flags.set(name, [...(flags.get(name) ?? []), ...value.split(",").filter(Boolean)]);
    } else if (!cmd) cmd = a;
    else rest.push(a);
  }
  return { cmd, rest, flags, bools };
}

const HELP = `veyrix2 ${VERSION}

  veyrix2 harness log --help   macOS/Linux: 평소 CLI의 로컬 세션 기록 (검증 실행 없음)
  veyrix2 harness <명령>    작업 검증 CLI. 도움말: veyrix2 harness --help

  veyrix2                  프로젝트 화면을 엽니다 (처음에는 PC 설정을 엽니다). 터미널이 아니면 상태를 출력합니다.
  veyrix2 setup            PC 설정 화면을 엽니다: 에이전트, 보호 수준, 보관함.
  veyrix2 status [--json]  이 프로젝트의 상태를 출력합니다. 아무것도 바꾸지 않습니다.
  veyrix2 sync [--yes]     보관함을 업데이트하고 (Veyrix가 받은 경우) 이 프로젝트에 저장된 선택을 적용합니다.
  veyrix2 share [--yes]    이 프로젝트의 Skill을 팀과 공유합니다: veyrix.json을 쓰고 .agents/skills/를 숨기지 않습니다.
  veyrix2 unshare [--untrack] [--yes]   개인 모드로 돌아갑니다. --untrack은 사본을 Git 인덱스에서도 뺍니다.
  veyrix2 migrate [--share|--personal] [--yes]   Veyrix v1 프로젝트를 Veyrix 2로 이관합니다. Skill은 바꾸지 않습니다.
  veyrix2 usage [--days N] [--enable|--disable]  이 PC의 Claude Code 기록에서 센 Skill 호출 수 (로컬에서만 읽음).
  veyrix2 scorecard [--days N]   이 프로젝트 Skill의 품질, 평가 결과, 호출 수, 크기.
  veyrix2 eval <id> [--runs N] [--max-cost-usd USD] [--model M] [--force] [--yes]
      Skill 있음/없음을 claude plugin eval로 비교해 판정을 기록합니다 (모델 호출 비용이 듭니다).

전역 (모든 프로젝트에 쓰는 Skill과 지침, 홈 폴더 아래):
  veyrix2 global                        전역 선택과 동기화할 때 바뀔 내용을 보여 줍니다.
  veyrix2 global sync [--yes]           보관함을 업데이트한 뒤 전역 선택을 적용합니다.
  veyrix2 global add|remove <id>... [--yes]
  veyrix2 global instructions <agent>...|none [--yes]   claude, zcode, pi, opencode, antigravity
  veyrix2 global migrate [--yes]        Veyrix v1 전역 상태(~/.agents/veyrix)를 이어받습니다.
  veyrix2 global undo

  보관함:
  veyrix2 library add <source> [--path DIR] [--ref REF] [--id ID] [--allow CODE,...] [--yes]
      <source>: https://github.com/o/r/tree/<ref>/<path>, o/r/<path>[@ref] 또는 아무 Git URL.
      먼저 Skill을 검사합니다. 멈추게 하는 검사 결과는 --allow로 직접 허용해야 합니다.
  veyrix2 library update <id> [--ref REF] [--source <source> [--path DIR]] [--allow CODE,...] [--yes]
      --source: 원본이 다른 저장소나 폴더로 옮겼을 때 새 출처. 내용이 같으면 출처 기록만 바꿉니다.
  veyrix2 library outdated | list
  veyrix2 library import-v1     v1 카탈로그의 출처를 기록합니다. 그러면 outdated/update가 그 Skill을 압니다.

  스크립트용:
  veyrix2 apply --library DIR --skill ID[,ID] [--agent ID[,ID]] [--mode personal|work]
                [--link-mode symlink|junction|copy] [--project DIR] [--yes] [--json]
  veyrix2 undo [--project DIR] [--json]
  veyrix2 detect [--json]

  에이전트: claude, codex, pi, opencode, zcode, antigravity
`;

function one(args: Args, name: string): string | undefined {
  const v = args.flags.get(name);
  if (v && v.length > 1) throw new VeyrixError("USAGE", `--${name}에는 값을 하나만 줄 수 있습니다`, "veyrix2 --help를 실행하세요.");
  return v?.[0];
}

function projectRoot(args: Args): string {
  const dir = resolve(one(args, "project") ?? process.cwd());
  return gitRoot(dir) ?? dir;
}

const OP_LABEL: Record<string, string> = { create: "추가", update: "업데이트", replace: "교체", delete: "삭제", deleteTree: "폴더 삭제", unlink: "링크 삭제" };

function describe(p: Plan): string {
  const lines: string[] = [];
  const sym: Record<string, string> = { write: "+", delete: "-", deleteTree: "-", link: "→", unlink: "×" };
  for (const op of p.ops) {
    const label = op.kind === "write" ? OP_LABEL[op.change] : op.kind === "link" ? `링크 ${op.target}` : OP_LABEL[op.kind];
    lines.push(`  ${sym[op.kind]} ${op.path}  (${label})`);
  }
  for (const c of p.conflicts) {
    const what = c.reason === "unowned" ? "Veyrix가 만들지 않음" : "Veyrix가 쓴 뒤 수정됨";
    lines.push(`  ! ${c.path}: ${what} → ${c.resolution === "overwrite" ? "백업 후 덮어씀" : p.input.scope === "global" ? "멈춤" : "멈춤 (업무 PC)"}`);
  }
  for (const n of p.notes) lines.push(`  참고: ${n}`);
  if (p.noop) lines.push("  바꿀 것이 없습니다.");
  return lines.join("\n");
}

function dispatch(args: Args, input: CommandInput, json: boolean, out: (s: string) => void): number {
  if (args.cmd === "library") return libraryCommand(input, out);
  if (args.cmd === "global") return globalCommand(input, out);
  if (args.cmd === "eval") return evalCommand(input, out);
  if (args.cmd === "sync") return syncCommand(input, out);
  if (args.cmd === "share" || args.cmd === "unshare") return shareCommand(input, out, args.cmd === "share");
  if (args.cmd === "migrate") return migrateCommand(input, out);
  if (args.cmd === "usage") return usageCommand(input, out);
  if (args.cmd === "scorecard") return scorecardCommand(input, out);
  if (args.rest.length) throw new VeyrixError("USAGE", `예상하지 못한 인자입니다: ${args.rest[0]}`, "veyrix2 --help를 실행하세요.");
  if (args.cmd === "detect") {
    const found = detectAgents(userHome());
    out(json ? JSON.stringify(found, null, 2) : found.map((a) => `${a.detected ? "감지됨" : "없음  "}  ${a.name.padEnd(12)} ${a.path}`).join("\n"));
    return 0;
  }

  if (args.cmd === "undo") {
    const r = undo(projectRoot(args));
    out(json ? JSON.stringify(r, null, 2) : r.undone ? "마지막 변경을 되돌렸습니다." : "되돌릴 변경이 없습니다.");
    return 0;
  }

  if (args.cmd === "apply") {
    const library = one(args, "library");
    if (!library) throw new VeyrixError("USAGE", "--library가 필요합니다", "--library에 skills/<id>/가 있는 폴더를 지정하세요.");
    const agents = args.flags.get("agent") ?? [];
    const bad = agents.find((a) => !isAgentId(a));
    if (bad) throw new VeyrixError("USAGE", `알 수 없는 에이전트입니다: ${bad}`, "claude, codex, pi, opencode, zcode, antigravity 중에서 고르세요.");
    const mode = (one(args, "mode") ?? "work") as Mode;
    if (mode !== "personal" && mode !== "work") throw new VeyrixError("USAGE", `알 수 없는 모드입니다: ${mode}`, "personal 또는 work를 쓰세요.");
    const linkMode = (one(args, "link-mode") ?? defaultLinkMode()) as LinkMode;
    if (!["symlink", "junction", "copy"].includes(linkMode)) throw new VeyrixError("USAGE", `알 수 없는 연결 방식입니다: ${linkMode}`, "symlink, junction, copy 중에서 고르세요.");
    const p = plan({ root: projectRoot(args), library: resolve(library), skills: args.flags.get("skill") ?? [], agents: agents as AgentId[], mode, linkMode });
    if (!args.bools.has("yes")) {
      out(json ? JSON.stringify({ preview: true, ...summary(p) }, null, 2) : `${p.root}\n${describe(p)}\n\n${p.blocked ? "업무 PC 모드라 멈췄습니다." : "적용하려면 --yes를 붙여 다시 실행하세요."}`);
      return p.blocked ? 3 : 0;
    }
    if (p.blocked) {
      out(json ? JSON.stringify({ preview: false, ...summary(p) }, null, 2) : `${describe(p)}\n\n업무 PC 모드라 멈췄습니다. 아무것도 쓰지 않았습니다.`);
      return 3;
    }
    const r = apply(p);
    out(json ? JSON.stringify({ preview: false, ...summary(p), ...r }, null, 2) : `${describe(p)}\n\n${r.applied ? `적용했습니다. 되돌리기: veyrix2 undo` : "바꿀 것이 없습니다."}`);
    return 0;
  }
  throw new VeyrixError("USAGE", `알 수 없는 명령입니다: ${args.cmd}`, "veyrix2 --help를 실행하세요.");
}

export function main(argv: string[], out: (s: string) => void = console.log): number {
  let args: Args;
  try {
    args = parse(argv);
    if (args.bools.has("version")) { out(VERSION); return 0; }
    if (args.bools.has("help")) { out(HELP); return 0; }
    const json = args.bools.has("json");
    if (!args.cmd || args.cmd === "setup") {
      if (interactive()) { void openScreens(args.cmd === "setup" ? "setup" : "auto"); return -1; }
      if (args.cmd === "setup") throw new VeyrixError("TTY_REQUIRED", "설정 화면은 터미널이 필요합니다", "터미널 창에서 veyrix2 setup을 실행하세요.");
      const s = status(process.cwd());
      out(json ? JSON.stringify(s, null, 2) : statusText(s));
      return 0;
    }
    if (args.cmd === "status") {
      const s = status(projectRoot(args));
      out(json ? JSON.stringify(s, null, 2) : statusText(s));
      return 0;
    }
    for (const b of ["untrack", "share", "personal", "enable", "disable", "force"]) if (args.bools.has(b)) args.flags.set(b, ["true"]);
    const input = { rest: args.rest, flags: args.flags, yes: args.bools.has("yes"), json, cwd: projectRoot(args) };
    // Commands that only read run without the lock; eval holds it only while it records its result.
    const readOnly = ["usage", "scorecard", "detect", "eval"].includes(args.cmd) || (args.cmd === "library" && ["list", "outdated"].includes(args.rest[0] ?? ""));
    const run = () => dispatch(args, input, json, out);
    return readOnly ? run() : withLock(`veyrix2 ${argv.join(" ")}`, run);
  } catch (e) {
    if (e instanceof VeyrixError) {
      out(JSON.stringify({ result: "BLOCKED", code: e.code, message: e.message, next_action: e.nextAction }, null, 2));
      return 2;
    }
    throw e;
  }
}

function summary(p: Plan) {
  return { root: p.root, noop: p.noop, blocked: p.blocked, ops: p.ops, conflicts: p.conflicts, notes: p.notes };
}

const interactive = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

async function openScreens(start: "setup" | "auto"): Promise<void> {
  const [{ render }, React, { App }] = await Promise.all([import("ink"), import("react"), import("./ui/App.js")]);
  const app = render(React.createElement(App, { cwd: process.cwd(), start }));
  await app.waitUntilExit();
}

const invoked = process.argv[1] ? realpathSync(process.argv[1]) : "";
if (invoked === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  if (argv[0] === "harness" && argv[1] === "log") {
    // Plain operator metadata: never import the verifier, inspect a project, or lift its runtime checks.
    const entry = new URL("../../tools/session-log.mjs", import.meta.url);
    const { sessionLog } = await import(entry.href);
    process.exitCode = await sessionLog(argv.slice(2));
  } else if (argv[0] === "harness") {
    const entry = new URL("../harness/dist/src/cli.js", import.meta.url);
    if (!existsSync(entry)) {
      console.error("Harness가 없는 CLI 빌드입니다. 통합 설치물을 사용하거나 cli/에서 npm run build:integrated를 실행하세요.");
      process.exitCode = 2;
    } else if (process.platform !== "linux" || process.version !== "v24.15.0") {
      console.error("Harness 실행에는 Linux와 Node v24.15.0이 필요합니다. 로컬 사용 기록만 필요하면 veyrix2 harness log --help (macOS/Linux, Node 22+).");
      process.exitCode = 2;
    } else {
      const harness = await import(entry.href);
      process.exitCode = await harness.main(argv.slice(1));
    }
  } else {
    const code = main(argv);
    if (code >= 0) process.exit(code);
  }
}
