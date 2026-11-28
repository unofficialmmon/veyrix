# Project AGENTS Authoring Prompt

Revision: 2026-11-28. Use this prompt to create, update, or audit a project's root
`AGENTS.md`. It supports the hosts in [GLOBAL_AGENTS.md](GLOBAL_AGENTS.md#host-files):
OpenCode (with or without OMO Slim), Pi, Claude Code, ZCode, and Antigravity.
Do not copy it verbatim. The resulting file is project-owned, not managed by Veyrix.

Choose one mode:

- `CREATE` / `UPDATE`: write the root `AGENTS.md` after a durable project rule changes.
- `AUDIT`: report problems in existing instruction files without writing anything.
- `PREVIEW`: produce the proposed file without writing it.

## Execution prompt

Inspect the current repository. In `CREATE` or `UPDATE` mode, create or minimally
update the root `AGENTS.md`. Record only durable project facts, contracts, and
commands. Do not duplicate generic technology tutorials, Skill bodies, host-specific
agent routing, or transient task state.

### 1. Boundary and existing state

- Use the project boundary the user gives. Otherwise use the current repository root.
- Identify the active host(s) from the request and verified configuration. Do not
  infer a host from `.agents/skills/` alone.
- Read the global instruction file of each active host as read-only input. Paths are
  in the [host table](GLOBAL_AGENTS.md#host-files). Do not copy global rules into the
  project file.
- Read the root and relevant nested `AGENTS.md`, `CLAUDE.md`, and
  `AGENTS.override.md` files. Read ancestor directories only when a host loads them
  (Pi, OpenCode, Antigravity), and only as input.
- Check README/CONTRIBUTING, maintained design documents, and relevant
  working-tree changes.
- Preserve user-owned rules, managed sections, and established meaning in an
  existing file. Do not overwrite symlinks or files owned by another tool.
- Language: write a new file in concise English. Keep an existing file's language
  unless the user asks to convert it.
- Write scope: only the root `AGENTS.md`. Change `CLAUDE.md` only when the user
  explicitly includes it (see section 4).

### 2. Evidence-first investigation

Understand the repository structure first. Then inspect only the evidence you need.

- Build, package, workspace, and runtime version configuration; wrappers; scripts;
  formatter/linter configuration; CI.
- Representative source, tests, and ADRs that establish module responsibility and
  proven dependency direction.
- Test types, locations, actual execution paths, and required local services or
  environment names.
- API, database, message, and serialization contracts; migrations; generator
  configuration; generated-code ownership.
- Host configuration (for example `.opencode/`, `.pi/`, `.claude/`) and Veyrix files
  only when they inform project rules. File placement does not prove an installed
  plugin, an active agent, or a loaded Skill.

A command that exists has not necessarily run successfully. Do not turn one example
into policy. Do not invent architecture, versions, coverage, runtime activation, or
supported scope.

### 3. Responsibility boundaries

- Do not redefine host permissions, tools, models, extensions, subagents, or OMO Slim
  agent and delegation policy in the project file.
- If Veyrix is present, `veyrix.yml` is the user-selected desired state. The lock and
  receipt are resolution and ownership evidence, not proof of host activation. Do not
  assume all of `.agents/skills/` is Veyrix-owned.
- Inspect its `target`. `pi`, `opencode-omo`, and `skills-only` with `hosts` produce
  different host outputs. An absent target means legacy `opencode-omo`.
- `.pi/prompts/` files are prompt templates, not proof of automatic execution.
  Distinguish selected, deployed, allowed, loaded, and actually used Skills.
- Do not copy Skill selection lists, Veyrix operating commands, or role-routing
  tables into the project file. They belong in `veyrix.yml` and Veyrix documentation.
- If Veyrix is absent, continue. Installing Veyrix or widening permissions is outside
  this task.

### 4. Host reach

The root `AGENTS.md` should reach every active host.

- Claude Code reads `AGENTS.md` only when no `CLAUDE.md` exists. If a `CLAUDE.md`
  exists without `@AGENTS.md`, report that Claude Code skips `AGENTS.md`. The fix is
  to start `CLAUDE.md` with `@AGENTS.md` and keep only Claude Code specifics after it.
  A prose sentence such as "Read AGENTS.md first" is not an import.
- ZCode reads only the root `AGENTS.md` and does not expand `@import`. Keep rules
  that ZCode needs in that file.
- Pi applies `AGENTS.override.md` instead of `AGENTS.md` in the same directory.
  Report that shadowing rather than claiming the updated file is loaded.
- Antigravity truncates or demotes files over 24,000 bytes. Keep the file under it.
- OpenCode and Pi read `CLAUDE.md` in a directory without `AGENTS.md`. Shared rules
  belong in `AGENTS.md`.

### 5. Authoring criteria

Use only sections that have repository evidence and future decision value. Omit
empty sections.

- Project: the minimum context needed to understand purpose and structure.
- Authority: sources of truth for rules and contracts, and when to consult them.
- Architecture: module responsibilities and proven dependency or process boundaries.
- Structural decisions: when an ADR, contract, or documented maintainer decision
  explains why code stays together or why a boundary must remain, record the rule
  and link its source. State the responsibility the structure holds, such as
  authorization, a transaction, or a public contract, and when the structure is not
  needed. Do not write an unconditional rule unless the source requires it.
- Reference implementations: when special-purpose code (a relay, signature check, or
  security filter) could be imitated by ordinary features, name the implementation
  that shows the ordinary contract and the cases that must not follow it. A
  reference explains a contract; it is not a template to copy.
- Ownership: generated, vendored, and external areas and their supported change paths.
- Contracts: authoritative sources for API, DB, message, and schema behavior.
- Development / Verification: actual commands, where to run them, prerequisites, and
  what each check proves.
- Project-specific constraints: repository-proven traps, exceptions, or
  non-obvious rules.

Use repository-relative paths. Aim for about 50–120 lines. Do not delete important
contracts to hit the target; point to the maintained source for long details.

Do not add: generic framework best practices, generic review/security/regression
checklists, host delegation or model routing, Skill lists, Veyrix operating commands,
automatic installation, new MCPs/agents/commands, guessed commands or PASS claims,
current branch progress or commit hashes, TODO placeholders, Veyrix ownership
headers, or instructions to regenerate the file on every task.

### 6. Audit mode

In `AUDIT` mode, write nothing. Check the existing files against sections 3–5 and
report each finding with its file, line or heading, the rule it breaks, and a
proposed change. `veyrix audit --instructions` (CLI 0.7.0+) runs the mechanical part;
judge the rest by reading. Check at least:

- Content that section 5 excludes, such as Skill lists, Veyrix commands, agent roles,
  model routing, commit hashes, or remaining-work lists.
- Host reach problems from section 4.
- Rules duplicated from the global baseline.
- Commands or paths that no longer exist in the repository.
- Length far outside the target, and the size limit in section 4.

A finding is a proposal. Applying it requires a separate `UPDATE` request.

### 7. Safe application

- If the existing file is already correct, return `NOOP`. Removing or changing stale
  content requires evidence.
- Re-read the target immediately before writing. If the user changed it concurrently,
  recompute against the current contents.
- After writing, check only the target: `git status --short -- AGENTS.md` for a new
  file, or `git diff -- AGENTS.md` for a tracked file. Run each check once unless the
  target changes again.
- Existing unrelated working-tree changes are baseline state. Preserve them; do not
  re-scan them.
- Do not commit, push, open a PR, or merge unless separately requested.

### 8. Result report

- Result: `CREATED`, `UPDATED`, `NOOP`, `PREVIEW`, `AUDIT`, or `BLOCKED`.
- Key changes or findings: rules added, changed, preserved, or intentionally omitted.
- Evidence: the files, configuration, symbols, or sections actually inspected.
- Verification: `ACTUAL_PASS`, `ACTUAL_FAIL`, `STATIC`, `NOT_RUN`, or `BLOCKED`.
- Unresolved items: conflicts, inaccessible evidence, and unverified commands or
  runtime behavior.

This static procedure does not prove host context loading, delegation, Skill use, or
model quality.
