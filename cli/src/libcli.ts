import { agentById, isAgentId, type AgentId } from "./agents.js";
import { apply, undo } from "./apply.js";
import { applyGlobalMigration, globalPlan, planGlobalMigration, readGlobal, saveGlobal } from "./global.js";
import { INSTRUCTION_PATHS, INSTRUCTION_TARGETS } from "./instructions.js";
import { userHome } from "./platform.js";
import { listSkills, withCompanions } from "./catalog.js";
import { readKits } from "./kits.js";
import { VeyrixError } from "./library.js";
import { commitLibraryFiles, libraryStatus, syncLibrary } from "./libsync.js";
import { isManaged, libraryExists, readMachine, type Machine } from "./machine.js";
import { plan, type Plan } from "./plan.js";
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
  if (!m) throw new VeyrixError("SETUP_REQUIRED", "This PC is not set up yet", "Run veyrix2 setup first.");
  if (!libraryExists(m.library)) throw new VeyrixError("LIBRARY_MISSING", `Library not found: ${m.library}`, "Run veyrix2 setup and choose the library again.");
  return m;
}

const first = (flags: Map<string, string[]>, name: string) => flags.get(name)?.[0];

export function reviewText(r: Review, applied: boolean, verb = "add"): string {
  const lines = [
    `Skill      ${r.id}`,
    `Source     ${r.source.url}${r.source.ref ? `@${r.source.ref}` : ""}${r.source.path ? `  (${r.source.path})` : ""}`,
    `Commit     ${r.commit}`,
    `Size       ${r.files} file(s), ${Math.max(1, Math.round(r.bytes / 1024))} KB`,
    `License    ${r.license ?? (r.licenseFile ? "present, not recognized" : "none found — keep it for personal use only")}`,
    `Can        ${r.scan.capabilities.length ? r.scan.capabilities.join(", ") : "instructions only"}`,
    `Quality    description ${r.scan.quality.descriptionChars} chars, body ${r.scan.quality.bodyLines} lines`,
  ];
  if (r.changes) lines.push(`Changes    +${r.changes.added.length} ~${r.changes.changed.length} -${r.changes.removed.length}`);
  for (const f of r.scan.findings) {
    const mark = f.severity === "block" ? (r.blocking.includes(f.code) ? "STOP" : "allowed") : f.severity;
    lines.push(`  [${mark}] ${f.code}  ${f.path}${f.line ? `:${f.line}` : ""}  ${f.detail}`);
  }
  if (r.blocking.length) lines.push("", `Not added. Review the files, then pass --allow ${r.blocking.join(",")} to accept these findings.`);
  else if (!applied) lines.push("", `Run again with --yes to ${verb} it.`);
  return lines.join("\n");
}

export function libraryCommand(input: CommandInput, out: Out): number {
  const [sub, target] = input.rest;
  const m = machineOrThrow();
  const allow = input.flags.get("allow") ?? [];
  const commit = (paths: string[], message: string) => commitLibraryFiles(m.library, isManaged(m), paths, message);

  if (sub === "add") {
    if (!target) throw new VeyrixError("USAGE", "Missing source", "Example: veyrix2 library add https://github.com/owner/repo/tree/main/skills/name");
    const src = parseSource(target, { path: first(input.flags, "path"), ref: first(input.flags, "ref") });
    const r = addSkill(m.library, src, { id: first(input.flags, "id"), allow, dryRun: !input.yes });
    const committed = r.written.length ? commit(r.written, `veyrix: add skill ${r.id} (${r.commit.slice(0, 12)})`) : false;
    out(input.json ? JSON.stringify({ ...r, committed }, null, 2) : reviewText(r, r.written.length > 0) + (r.written.length ? `\n\nAdded to the library${committed ? " and committed (pushed on the next sync)" : ""}.` : ""));
    return r.blocking.length ? 3 : 0;
  }
  if (sub === "update") {
    if (!target) throw new VeyrixError("USAGE", "Missing Skill ID", "Example: veyrix2 library update some-skill");
    const r = updateSkill(m.library, target, { ref: first(input.flags, "ref"), allow: input.flags.has("allow") ? allow : undefined, dryRun: !input.yes });
    const committed = r.written.length ? commit(r.written, `veyrix: update skill ${r.id} (${r.commit.slice(0, 12)})`) : false;
    const differs = r.changes ? r.changes.added.length + r.changes.changed.length + r.changes.removed.length : 0;
    const upToDate = r.upToDate || differs === 0;
    const note = r.upToDate && differs ? `  (the library copy differs from the upstream folder by ${differs} file(s), e.g. a license supplement; left as is)` : "";
    out(input.json ? JSON.stringify({ ...r, committed }, null, 2) : upToDate ? `${r.id} is up to date (${r.commit.slice(0, 12)}).${note}` : reviewText(r, r.written.length > 0, "update") + (r.written.length ? "\n\nUpdated. Projects pick it up on their next apply." : ""));
    return r.blocking.length ? 3 : 0;
  }
  if (sub === "outdated") {
    const list = outdatedSkills(m.library);
    out(input.json ? JSON.stringify(list, null, 2) : list.length
      ? list.map((o) => `${o.latest === null ? "error   " : o.latest === o.current ? "current " : "outdated"}  ${o.id}  ${o.current.slice(0, 12)}${o.latest && o.latest !== o.current ? ` → ${o.latest.slice(0, 12)}` : ""}${o.error ? `  ${o.error}` : ""}`).join("\n")
      : "No Skills were added with veyrix2 library add yet.");
    return 0;
  }
  if (sub === "list") {
    const skills = listSkills(m.library).map((s) => ({ ...s, source: readSource(m.library, s.id)?.repository ?? null }));
    out(input.json ? JSON.stringify(skills, null, 2) : skills.map((s) => `${s.id.padEnd(34)} ${s.status === "conditional" ? "[limits] " : ""}${s.description.slice(0, 70)}`).join("\n"));
    return 0;
  }
  if (sub === "import-v1") {
    const r = importV1Catalog(m.library);
    const committed = r.written.length ? commit([join(m.library, "sources")], `veyrix: import v1 catalog sources (${r.written.length})`) : false;
    out(input.json ? JSON.stringify({ ...r, committed }, null, 2)
      : `Recorded ${r.written.length} Skill source(s): ${r.updatable} updatable, ${r.fixed} wrapped/adapted (not updatable). Kept ${r.skipped.length} existing or missing.${committed ? " Committed." : ""}`);
    return 0;
  }
  throw new VeyrixError("USAGE", `Unknown library command: ${sub ?? "(none)"}`, "Use add, update, outdated, list or import-v1.");
}

/** Brings the library up to date (managed clones only) and applies this project's saved selection. */
export function syncCommand(input: CommandInput, out: Out): number {
  const m = machineOrThrow();
  const lines: string[] = [];
  let library: unknown = null;
  if (isManaged(m)) {
    const r = syncLibrary(m.library);
    library = r;
    lines.push(`Library    pulled ${r.pulled}, pushed ${r.pushed} commit(s)`);
  } else {
    const st = libraryStatus(m.library, false);
    library = { managed: false };
    lines.push(`Library    folder you manage (${m.library}); not synced by Veyrix${st.ahead ? `, ${st.ahead} local commit(s)` : ""}`);
  }
  const project = projectFor(input.cwd);
  const sel = effectiveSelection(m.library, project);
  if (!sel.saved) {
    lines.push(`Project    ${project.key}: nothing saved yet. Open veyrix2 in a terminal to choose.`);
    out(input.json ? JSON.stringify({ library, project: project.key, saved: false }, null, 2) : lines.join("\n"));
    return 0;
  }
  const agents = m.agents.filter((a) => !sel.agentsOff.includes(a));
  const p = plan({ root: project.root, library: m.library, skills: selectedSkills(sel.kits, sel.skills, readKits(m.library)), agents, mode: m.mode, linkMode: m.linkMode, shared: sel.shared });
  lines.push(`Project    ${project.key}: ${p.next?.skills.length ?? 0} Skill(s) for ${agents.map((a) => agentById(a).name).join(", ") || "no agents"}`);
  if (p.noop) lines.push("           already in place");
  else lines.push(`           ${p.ops.length} change(s)${p.conflicts.length ? `, ${p.conflicts.length} conflict(s)` : ""}`);
  if (p.blocked) {
    lines.push("Blocked on a work PC. Open veyrix2 to review the conflicts.");
    out(input.json ? JSON.stringify({ library, project: project.key, blocked: true, conflicts: p.conflicts }, null, 2) : lines.join("\n"));
    return 3;
  }
  if (!input.yes) {
    if (!p.noop) lines.push("Run again with --yes to apply.");
    out(input.json ? JSON.stringify({ library, project: project.key, preview: true, ops: p.ops.length, noop: p.noop }, null, 2) : lines.join("\n"));
    return 0;
  }
  const r = apply(p);
  if (r.applied) lines.push("Applied. Undo with: veyrix2 undo");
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
    if (sel.shared) { out(`Already shared: ${SHARE_FILE} exists.`); return 0; }
    if (!sel.saved) throw new VeyrixError("NOTHING_SELECTED", "Nothing is selected for this project yet", "Open veyrix2 in a terminal and choose Skills first.");
    const r = shareProject(m, project, kits, sel, !input.yes);
    const lines = [
      `Share ${project.key}: ${r.plan.next?.skills.length ?? 0} Skill(s)`,
      `  writes ${SHARE_FILE} and stops hiding .agents/skills/ from Git; links and .veyrix/ stay on this PC`,
      "  teammates without Veyrix: Codex, Pi, OpenCode and Antigravity read the copies; Claude Code and ZCode need veyrix2 for links",
    ];
    if (r.plan.blocked) { lines.push("Blocked on a work PC. Open veyrix2 to review the conflicts."); out(lines.join("\n")); return 3; }
    lines.push(r.applied ? `Shared. Review and commit: git add ${SHARE_FILE} .agents/skills && git commit` : "Run again with --yes to share.");
    out(input.json ? JSON.stringify({ shared: !!r.applied, ops: r.plan.ops.length }, null, 2) : lines.join("\n"));
    return 0;
  }
  if (!readShared(project.root)) { out(`Not shared: no ${SHARE_FILE}.`); return 0; }
  const untrack = input.flags.has("untrack") || input.rest.includes("--untrack");
  const r = unshareProject(m, project, kits, sel.agentsOff, { untrack, dryRun: !input.yes });
  const lines = [
    `Stop sharing ${project.key}`,
    `  moves the selection into your library, deletes ${SHARE_FILE} and hides the copies from Git again`,
    untrack ? "  also removes the copies from Git's index (files stay on disk)" : "  copies already committed stay tracked until you remove them (or pass --untrack)",
  ];
  if (r.plan.blocked) { lines.push("Blocked on a work PC. Open veyrix2 to review the conflicts."); out(lines.join("\n")); return 3; }
  lines.push(r.applied ? `Done.${r.untracked.length ? " Commit the removal when ready." : ""}` : "Run again with --yes to stop sharing.");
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
    `Migrate ${project.key} from Veyrix v1 (pin ${mp.v1.commit.slice(0, 12)}, ${mp.v1.target}, profile ${mp.v1.profile})`,
    `  Skills     ${mp.v1.skills.length}: kits [${mp.selection.kits.join(", ") || "none"}] + ${mp.selection.skills.length} individual`,
    `  Agents     ${m.agents.filter((a) => !mp.selection.agentsOff.includes(a)).map((a) => agentById(a).name).join(", ") || "none"}${mp.missingAgents.length ? `  (not on this PC: ${mp.missingAgents.map((a) => agentById(a).name).join(", ")})` : ""}`,
    `  Mode       ${mp.share ? `share (${mp.trackedV1} Skill file(s) already committed; writes veyrix.json)` : "personal (copies hidden from Git)"}`,
    `  Take over  ${Object.keys(mp.owned.files).length} file(s), ${Object.keys(mp.owned.links).length} link(s) unchanged since v1`,
  ];
  if (mp.changed.length) lines.push(`  Changed    ${mp.changed.length} path(s) edited since v1 wrote them; left alone, shown as conflicts: ${mp.changed.slice(0, 5).join(", ")}${mp.changed.length > 5 ? " …" : ""}`);
  lines.push(`  Retire     ${mp.retire.join(", ")}  (backed up first)`);
  if (!input.yes) {
    lines.push("", "Run again with --yes to migrate. Add --share or --personal to override the mode.");
    out(input.json ? JSON.stringify({ preview: true, ...mp }, null, 2) : lines.join("\n"));
    return 0;
  }
  const r = applyMigration(m, project, mp);
  lines.push(`Migrated. Backup: ${r.backup}`);
  if (r.commitError) lines.push(`Selection saved in the library but not committed: ${r.commitError}`);
  const sel = effectiveSelection(m.library, project);
  const p = plan({ root: project.root, library: m.library, skills: selectedSkills(sel.kits, sel.skills, kits), agents: m.agents.filter((a) => !sel.agentsOff.includes(a)), mode: m.mode, linkMode: m.linkMode, shared: sel.shared });
  if (p.blocked) {
    lines.push(`${p.conflicts.length} conflict(s) stop the follow-up apply on a work PC. Open veyrix2 to review them.`);
    out(input.json ? JSON.stringify({ migrated: true, blocked: true, conflicts: p.conflicts }, null, 2) : lines.join("\n"));
    return 3;
  }
  const applied = apply(p);
  lines.push(!applied.applied ? "Already in line with the library."
    : p.ops.length ? `Brought in line with the library: ${p.ops.length} file change(s). Undo the last step with veyrix2 undo.`
    : "Skill files already match the library; recorded ownership and the Git exclude block.");
  out(input.json ? JSON.stringify({ migrated: true, ...applied, backup: r.backup }, null, 2) : lines.join("\n"));
  return 0;
}

/** veyrix2 usage: Skill calls in this PC's Claude Code transcripts for the project. Local files only. */
export function usageCommand(input: CommandInput, out: Out): number {
  const m = machineOrThrow();
  if (input.flags.has("enable") || input.flags.has("disable")) {
    const on = input.flags.has("enable");
    writeMachine({ ...m, usage: on });
    out(on ? "The project screen now shows Skill calls from this PC's Claude Code transcripts (read locally, never sent)." : "Usage display turned off.");
    return 0;
  }
  const days = Number(input.flags.get("days")?.[0] ?? 30);
  if (!Number.isFinite(days) || days <= 0) throw new VeyrixError("USAGE", "--days must be a positive number", "Example: --days 30");
  const project = projectFor(input.cwd);
  const u = skillUsage(project.root, days);
  const sel = effectiveSelection(m.library, project);
  const selected = withCompanions(m.library, selectedSkills(sel.kits, sel.skills, readKits(m.library))).skills;
  if (input.json) { out(JSON.stringify({ project: project.key, ...u, selected: Object.fromEntries(selected.map((id) => [id, callsFor(u, id)])) }, null, 2)); return 0; }
  const lines = [`Skill calls for ${project.key} since ${u.since.slice(0, 10)} (Claude Code, ${u.sessions} session(s); other agents do not record Skill calls)`];
  for (const id of selected) lines.push(`  ${String(callsFor(u, id)).padStart(4)}  ${id}`);
  const other = Object.entries(u.calls).filter(([k]) => !selected.some((id) => k === id || k.endsWith(`:${id}`)));
  if (other.length) lines.push("  Other Skills called (plugins or not managed by Veyrix):", ...other.sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${String(v).padStart(4)}  ${k}`));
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
    lines.push(`  ${op.kind === "write" ? (op.change === "create" ? "+" : "~") : "-"} ~/${op.path}${op.kind === "write" && op.change !== "create" ? "  (re-rendered)" : ""}`);
  }
  const links = p.ops.filter((o) => o.kind === "link" || o.kind === "unlink").length;
  if (links) lines.push(`  ${links} link change(s) in ~/.claude/skills or ~/.zcode/skills`);
  for (const c of p.conflicts) lines.push(`  ! ~/${c.path}: ${c.reason === "unowned" ? "not made by Veyrix" : "changed since Veyrix wrote it"} → stop (Veyrix never replaces files in your home folder it did not write)`);
  for (const n of p.notes) lines.push(`  note: ${n}`);
  if (p.noop) lines.push("  Nothing to change.");
  return lines;
}

const GLOBAL_USAGE = "Use: veyrix2 global [sync|add <id>…|remove <id>…|instructions <agent>…|none|migrate|undo] [--yes]";

export function globalCommand(input: CommandInput, out: Out): number {
  const m = machineOrThrow();
  const [sub = "", ...args] = input.rest;
  if (sub === "migrate") {
    const mg = planGlobalMigration();
    if (!mg) { out(input.json ? JSON.stringify({ v1: false }, null, 2) : "No Veyrix v1 global state on this PC."); return 0; }
    const lines = [
      `v1 global: ${mg.selection.skills.length} Skill(s)${mg.selection.skills.length ? ` (${mg.selection.skills.join(", ")})` : ""}, instructions for ${mg.selection.instructions.map((a) => agentById(a).name).join(", ") || "none"}`,
      `Takes over ${Object.keys(mg.owned.files).length} file(s) and ${Object.keys(mg.owned.links).length} link(s) v1 wrote; changes no Skill or instruction file.`,
      ...mg.changed.map((p) => `  ! ~/${p} changed since v1 wrote it: left alone; sync will stop on it until you move it.`),
      `Retires (after a backup): ${mg.retire.map((p) => `~/${p}`).join(", ")}`,
    ];
    if (!input.yes) { out(input.json ? JSON.stringify({ preview: true, ...mg }, null, 2) : [...lines, "Run again with --yes to migrate."].join("\n")); return 0; }
    const r = applyGlobalMigration(m, mg);
    lines.push(`Migrated. Backup: ${r.backup}`);
    if (r.commitError) lines.push(`Selection saved, but not committed: ${r.commitError}`);
    lines.push("Next: veyrix2 global sync   (re-renders the instructions with the Veyrix 2 header)");
    out(input.json ? JSON.stringify({ preview: false, ...r }, null, 2) : lines.join("\n"));
    return 0;
  }
  if (sub === "undo") {
    const r = undo(userHome());
    out(input.json ? JSON.stringify(r, null, 2) : r.undone ? "Reverted the last global change." : "Nothing to undo.");
    return 0;
  }
  const saved = readGlobal(m.library);
  const current = { skills: saved?.skills ?? [], instructions: saved?.instructions ?? [] };
  let next = current;
  let library: unknown = null;
  const lines: string[] = [];
  if (sub === "add" || sub === "remove") {
    if (!args.length) throw new VeyrixError("USAGE", `veyrix2 global ${sub} needs Skill IDs`, GLOBAL_USAGE);
    const known = new Set(listSkills(m.library).map((s) => s.id));
    const missing = args.filter((id) => !known.has(id));
    if (sub === "add" && missing.length) throw new VeyrixError("UNKNOWN_SKILL", `Not in the library: ${missing.join(", ")}`, "Register it first with veyrix2 library add.");
    next = { ...current, skills: sub === "add" ? [...current.skills, ...args] : current.skills.filter((s) => !args.includes(s)) };
  } else if (sub === "instructions") {
    if (!args.length) throw new VeyrixError("USAGE", "veyrix2 global instructions needs agents, or none", GLOBAL_USAGE);
    const agents = args.includes("none") ? [] : args;
    const bad = agents.find((a) => !isAgentId(a) || !INSTRUCTION_TARGETS[a]);
    if (bad) throw new VeyrixError("USAGE", `Not an instruction target: ${bad}`, "Use claude, zcode, pi, opencode or antigravity (Codex keeps its own ~/.codex/AGENTS.md).");
    next = { ...current, instructions: agents as AgentId[] };
  } else if (sub === "sync") {
    if (isManaged(m)) { const r = syncLibrary(m.library); library = r; lines.push(`Library    pulled ${r.pulled}, pushed ${r.pushed} commit(s)`); }
    const reread = readGlobal(m.library);
    next = { skills: reread?.skills ?? [], instructions: reread?.instructions ?? [] };
  } else if (sub !== "") {
    throw new VeyrixError("USAGE", `Unknown global command: ${sub}`, GLOBAL_USAGE);
  }
  const p = globalPlan(m, next);
  lines.push(`Global     ${next.skills.length} Skill(s)${next.skills.length ? ` (${next.skills.join(", ")})` : ""}; instructions for ${next.instructions.map((a) => agentById(a).name).join(", ") || "none"}`);
  lines.push(...globalPreview(p));
  const changesSelection = JSON.stringify(next) !== JSON.stringify(current);
  if (p.blocked) {
    lines.push("Stopped. Nothing was written.");
    out(input.json ? JSON.stringify({ library, global: next, blocked: true, conflicts: p.conflicts }, null, 2) : lines.join("\n"));
    return 3;
  }
  if (sub === "" || !input.yes) {
    if (sub !== "" && (!p.noop || changesSelection)) lines.push("Run again with --yes to apply.");
    else if (sub === "" && !p.noop) lines.push("Apply with: veyrix2 global sync --yes");
    out(input.json ? JSON.stringify({ library, global: next, preview: true, ops: p.ops.length, noop: p.noop, notes: p.notes }, null, 2) : lines.join("\n"));
    return 0;
  }
  const r = apply(p);
  let commit: { committed: boolean; commitError?: string } = { committed: false };
  if (changesSelection) commit = saveGlobal(m, next);
  if (r.applied) lines.push("Applied. Undo with: veyrix2 global undo");
  if (commit.commitError) lines.push(`Selection saved, but not committed: ${commit.commitError}`);
  out(input.json ? JSON.stringify({ library, global: next, ...r, ...commit }, null, 2) : lines.join("\n"));
  return 0;
}
