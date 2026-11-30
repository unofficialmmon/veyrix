#!/usr/bin/env node
import { resolve } from "node:path";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { detectAgents, isAgentId, type AgentId } from "./agents.js";
import { apply, undo } from "./apply.js";
import { VeyrixError } from "./library.js";
import { plan, type Plan } from "./plan.js";
import { defaultLinkMode, userHome, type LinkMode, type Mode } from "./platform.js";
import { gitRoot } from "./project.js";
import { status, statusText } from "./status.js";
import { globalCommand, libraryCommand, migrateCommand, scorecardCommand, shareCommand, syncCommand, usageCommand } from "./libcli.js";

export const VERSION = "2.0.0-alpha.0";

interface Args { cmd: string; rest: string[]; flags: Map<string, string[]>; bools: Set<string> }

function parse(argv: string[]): Args {
  const flags = new Map<string, string[]>();
  const bools = new Set<string>();
  const BOOL = new Set(["yes", "y", "json", "help", "version", "untrack", "share", "personal", "enable", "disable"]);
  let cmd = "";
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("-")) {
      const name = a.replace(/^-+/, "");
      if (BOOL.has(name)) { bools.add(name === "y" ? "yes" : name); continue; }
      const value = argv[++i];
      if (value === undefined) throw new VeyrixError("USAGE", `Missing value for ${a}`, "Run veyrix2 --help.");
      flags.set(name, [...(flags.get(name) ?? []), ...value.split(",").filter(Boolean)]);
    } else if (!cmd) cmd = a;
    else rest.push(a);
  }
  return { cmd, rest, flags, bools };
}

const HELP = `veyrix2 ${VERSION}

  veyrix2                  Open the project screen (first run opens PC setup). Prints status when not in a terminal.
  veyrix2 setup            Open the PC setup screen: agents, protection level, library.
  veyrix2 status [--json]  Print this project's status without changing anything.
  veyrix2 sync [--yes]     Update the library (when Veyrix cloned it) and apply this project's saved selection.
  veyrix2 share [--yes]    Share this project's Skills with the team: writes veyrix.json, stops hiding .agents/skills/.
  veyrix2 unshare [--untrack] [--yes]   Back to personal mode; --untrack also removes the copies from Git's index.
  veyrix2 migrate [--share|--personal] [--yes]   Move a Veyrix v1 project to Veyrix 2 without changing its Skills.
  veyrix2 usage [--days N] [--enable|--disable]  Skill calls from this PC's Claude Code transcripts (local only).
  veyrix2 scorecard [--days N]   Quality, evaluation verdict, calls and size of this project's Skills.

Global (Skills and instructions for every project, under your home folder):
  veyrix2 global                        Show the global selection and what sync would change.
  veyrix2 global sync [--yes]           Update the library, then apply the global selection.
  veyrix2 global add|remove <id>... [--yes]
  veyrix2 global instructions <agent>...|none [--yes]   claude, zcode, pi, opencode, antigravity
  veyrix2 global migrate [--yes]        Take over the Veyrix v1 global state (~/.agents/veyrix).
  veyrix2 global undo

  Library:
  veyrix2 library add <source> [--path DIR] [--ref REF] [--id ID] [--allow CODE,...] [--yes]
      <source>: https://github.com/o/r/tree/<ref>/<path>, o/r/<path>[@ref], or any Git URL.
      Scans the Skill first; findings that stop it need an explicit --allow.
  veyrix2 library update <id> [--ref REF] [--allow CODE,...] [--yes]
  veyrix2 library outdated | list
  veyrix2 library import-v1     Record the v1 catalog's sources so outdated/update know them.

  For scripts:
  veyrix2 apply --library DIR --skill ID[,ID] [--agent ID[,ID]] [--mode personal|work]
                [--link-mode symlink|junction|copy] [--project DIR] [--yes] [--json]
  veyrix2 undo [--project DIR] [--json]
  veyrix2 detect [--json]

  Agents: claude, codex, pi, opencode, zcode, antigravity
`;

function one(args: Args, name: string): string | undefined {
  const v = args.flags.get(name);
  if (v && v.length > 1) throw new VeyrixError("USAGE", `--${name} takes one value`, "Run veyrix2 --help.");
  return v?.[0];
}

function projectRoot(args: Args): string {
  const dir = resolve(one(args, "project") ?? process.cwd());
  return gitRoot(dir) ?? dir;
}

function describe(p: Plan): string {
  const lines: string[] = [];
  const sym: Record<string, string> = { write: "+", delete: "-", deleteTree: "-", link: "→", unlink: "×" };
  for (const op of p.ops) {
    const label = op.kind === "write" ? (op.change === "create" ? "add" : op.change) : op.kind === "link" ? `link ${op.target}` : op.kind;
    lines.push(`  ${sym[op.kind]} ${op.path}  (${label})`);
  }
  for (const c of p.conflicts) {
    const what = c.reason === "unowned" ? "not made by Veyrix" : "changed since Veyrix wrote it";
    lines.push(`  ! ${c.path}: ${what} → ${c.resolution === "overwrite" ? "back up, then overwrite" : p.input.scope === "global" ? "stop" : "stop (work PC)"}`);
  }
  for (const n of p.notes) lines.push(`  note: ${n}`);
  if (p.noop) lines.push("  Nothing to change.");
  return lines.join("\n");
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
      if (args.cmd === "setup") throw new VeyrixError("TTY_REQUIRED", "Setup needs a terminal", "Run veyrix2 setup in a terminal window.");
      const s = status(process.cwd());
      out(json ? JSON.stringify(s, null, 2) : statusText(s));
      return 0;
    }
    if (args.cmd === "status") {
      const s = status(projectRoot(args));
      out(json ? JSON.stringify(s, null, 2) : statusText(s));
      return 0;
    }
    for (const b of ["untrack", "share", "personal", "enable", "disable"]) if (args.bools.has(b)) args.flags.set(b, ["true"]);
    const input = { rest: args.rest, flags: args.flags, yes: args.bools.has("yes"), json, cwd: projectRoot(args) };
    if (args.cmd === "library") return libraryCommand(input, out);
    if (args.cmd === "global") return globalCommand(input, out);
    if (args.cmd === "sync") return syncCommand(input, out);
    if (args.cmd === "share" || args.cmd === "unshare") return shareCommand(input, out, args.cmd === "share");
    if (args.cmd === "migrate") return migrateCommand(input, out);
    if (args.cmd === "usage") return usageCommand(input, out);
    if (args.cmd === "scorecard") return scorecardCommand(input, out);
    if (args.rest.length) throw new VeyrixError("USAGE", `Unexpected argument: ${args.rest[0]}`, "Run veyrix2 --help.");
    if (args.cmd === "detect") {
      const found = detectAgents(userHome());
      out(json ? JSON.stringify(found, null, 2) : found.map((a) => `${a.detected ? "found  " : "missing"}  ${a.name.padEnd(12)} ${a.path}`).join("\n"));
      return 0;
    }

    if (args.cmd === "undo") {
      const r = undo(projectRoot(args));
      out(json ? JSON.stringify(r, null, 2) : r.undone ? "Reverted the last change." : "Nothing to undo.");
      return 0;
    }

    if (args.cmd === "apply") {
      const library = one(args, "library");
      if (!library) throw new VeyrixError("USAGE", "--library is required", "Point --library at a folder that contains skills/<id>/.");
      const agents = args.flags.get("agent") ?? [];
      const bad = agents.find((a) => !isAgentId(a));
      if (bad) throw new VeyrixError("USAGE", `Unknown agent: ${bad}`, "Use claude, codex, pi, opencode, zcode or antigravity.");
      const mode = (one(args, "mode") ?? "work") as Mode;
      if (mode !== "personal" && mode !== "work") throw new VeyrixError("USAGE", `Unknown mode: ${mode}`, "Use personal or work.");
      const linkMode = (one(args, "link-mode") ?? defaultLinkMode()) as LinkMode;
      if (!["symlink", "junction", "copy"].includes(linkMode)) throw new VeyrixError("USAGE", `Unknown link mode: ${linkMode}`, "Use symlink, junction or copy.");
      const p = plan({ root: projectRoot(args), library: resolve(library), skills: args.flags.get("skill") ?? [], agents: agents as AgentId[], mode, linkMode });
      if (!args.bools.has("yes")) {
        out(json ? JSON.stringify({ preview: true, ...summary(p) }, null, 2) : `${p.root}\n${describe(p)}\n\n${p.blocked ? "Blocked on a work PC." : "Run again with --yes to apply."}`);
        return p.blocked ? 3 : 0;
      }
      if (p.blocked) {
        out(json ? JSON.stringify({ preview: false, ...summary(p) }, null, 2) : `${describe(p)}\n\nBlocked on a work PC. Nothing was written.`);
        return 3;
      }
      const r = apply(p);
      out(json ? JSON.stringify({ preview: false, ...summary(p), ...r }, null, 2) : `${describe(p)}\n\n${r.applied ? `Applied. Undo with: veyrix2 undo` : "Nothing to change."}`);
      return 0;
    }
    throw new VeyrixError("USAGE", `Unknown command: ${args.cmd}`, "Run veyrix2 --help.");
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
  const code = main(process.argv.slice(2));
  if (code >= 0) process.exit(code);
}
