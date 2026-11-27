# Project AGENTS Authoring Prompt

Use this template when creating or updating a root `AGENTS.md` after a durable
project rule changes. It supports OpenCode (with or without OMO Slim) and Pi.
Do not copy it verbatim. The resulting file is project-owned, not managed by Veyrix.

Write the resulting project `AGENTS.md` in concise English. Preserve the meaning of
existing project-owned rules when updating them; do not translate or rewrite unrelated
project files.

## Execution prompt

Inspect the current repository and create or minimally update the root `AGENTS.md`.
Record only durable project facts, contracts, and commands. Do not duplicate
generic technology tutorials, Veyrix Skill bodies, host-specific agent routing,
or transient task state.

### 1. Boundary and existing state

- Prefer the project boundary explicitly given by the user. Otherwise, determine
  the current worktree/repository root.
- Identify the active host(s) from the request and verified configuration. Do not
  infer OpenCode, OMO Slim, or Pi from `.agents/skills/` alone.
- Read accessible, user-owned global instructions separately for each active host:
  - OpenCode: `$OPENCODE_CONFIG_DIR/AGENTS.md` when set; otherwise use
    `$XDG_CONFIG_HOME/opencode/AGENTS.md`, normally
    `~/.config/opencode/AGENTS.md`.
  - Pi: `$PI_CODING_AGENT_DIR/AGENTS.md` when configured; otherwise use
    `~/.pi/agent/AGENTS.md`. Check same-directory
    `AGENTS.override.md` when present.
- Treat global instructions as read-only cross-project guidance. They are not
  automatically shared between hosts. Do not copy generic rules into the
  project `AGENTS.md`; add only project-specific, durable information.
- Inspect the root and relevant nested `AGENTS.md` files within the project.
  Pi also loads applicable context from ancestor directories. Inspect those
  ancestors only when relevant, as read-only input; never expand write scope.
- Check whether the target directory has `AGENTS.override.md`. Pi prefers
  that file over a same-directory `AGENTS.md`. Report this shadowing rather
  than claiming that a new or updated `AGENTS.md` was loaded.
- Check README/CONTRIBUTING, maintained design documents, and relevant
  working-tree changes.
- If root `AGENTS.md` exists, preserve user-owned rules, managed sections,
  and established project meaning. Write in English unless requested otherwise.
- Do not overwrite symlinks or files owned by another tool.
- The only persistent file this authoring task may change is the target root
  `AGENTS.md`. If preview was requested, do not write it.

### 2. Evidence-first investigation

Understand repository structure first, then inspect only the evidence needed.

- Build, package, workspace, and runtime version configuration; wrappers; scripts;
  formatter/linter configuration; CI.
- Representative source, tests, and ADRs that establish major module responsibility
  and proven dependency direction.
- Test types, locations, actual execution paths, and required local service or
  environment names.
- API, database, message, and serialization contracts; migrations; generator
  configuration; generated-code ownership.
- Relevant host configuration (for example `.opencode/` or `.pi/`) and
  existing Veyrix/OMO files only when they inform project rules. Do not infer
  installed plugins or active agents from file placement alone.

Distinguish command existence from successful execution. Do not turn one
implementation example into policy. Do not invent architecture, versions, coverage,
runtime activation, or supported scope that cannot be established from evidence.

### 3. Responsibility boundaries

- Do not redefine OpenCode host/permission behavior or OMO Slim agent,
  delegation, and model policy. Do not configure Pi tools, extensions, models,
  or subagents through project `AGENTS.md`.
- Do not assume Pi inherits OMO roles or automatically invokes subagent plugins.
  Keep host-specific setup in the owning host's configuration and documentation.
- If Veyrix is present, treat `veyrix.yml` as the user-selected desired state.
  Inspect its `target`: `pi` and `opencode-omo` use different host outputs;
  an absent target retains legacy OpenCode/OMO behavior. The lock and managed
  receipt are resolution and ownership evidence, not host activation proof.
- Do not assume all of `.agents/skills/` is Veyrix-owned. Identify verified
  managed IDs separately from other Skills, even when Pi discovers that root.
- Pi `.pi/prompts/` files are prompt templates, not proof of automatic
  execution or delegated agent workflows.
- Distinguish selected, materialized, allowed, loaded, and actually used Skills.
  Do not copy Skill selection or role-routing lists into project `AGENTS.md`.
- If Veyrix is absent, continue authoring. Installing Veyrix, selecting a
  profile, or widening permissions is outside this task.

### 4. Authoring criteria

Use only sections that have repository evidence and future decision value. Omit empty
sections.

- Project: minimum context needed to understand the purpose and structure.
- Authority: sources of truth for rules/contracts and when they must be consulted.
- Architecture: module responsibilities and proven dependency/process boundaries.
- Structural decisions: If an ADR, contract, or documented maintainer decision
  explains why related code should stay together or why a boundary must remain,
  record that project-specific rule and link its source. State the responsibility
  the structure holds, such as authorization, a transaction or a public contract,
  and when the structure is not needed. Do not write an unconditional rule such as
  "every feature goes through a service method" unless the source requires it.
  Otherwise, omit it.
- Reference implementations: If the repository contains special-purpose code that
  ordinary features could imitate, such as a relay, signature check or security
  filter, name the implementation that demonstrates the ordinary contract. State
  which contract it demonstrates, such as JSON binding and validation, and which
  cases must not follow it. A reference explains a contract; it is not a template
  to copy whole. Omit this when no such ambiguity exists.
- Ownership: generated/vendor/external areas and supported modification paths.
- Contracts: authoritative sources for API/DB/message/schema behavior.
- Development / Verification: actual commands, execution location, prerequisites, and
  what each check proves.
- Project-specific constraints: repository-proven traps, exceptions, or non-obvious
  rules.

Prefer repository-relative paths. Aim for roughly 50–120 lines when that is enough,
but do not delete important existing contracts merely to hit a line target. For long
details, point to the maintained source and state when it should be read.

Do not add generic framework best practices, common review/security/regression
checklists, host-specific delegation rules, automatic installation, new
MCPs/agents/commands, guessed commands/architecture/test PASS claims,
current branch progress, TODO placeholders, Veyrix ownership headers, or
instructions to regenerate AGENTS on every task.

### 5. Safe application

If the existing document is already correct, return `NOOP`. Updating or deleting
stale content requires evidence. Re-read the target immediately before writing; if a
concurrent user change occurred, recompute against the current contents.

After writing, verify only the authorized target and do not re-audit unrelated dirty
or untracked files that were already present.

- If `AGENTS.md` was newly created, read it once and run
  `git status --short -- AGENTS.md`. An untracked `?? AGENTS.md` is sufficient
  target-state evidence. Do not use or retry `git diff --no-index` variants merely
  to manufacture a diff for the new file.
- If an existing tracked `AGENTS.md` was modified, inspect
  `git diff -- AGENTS.md` once.
- Run each final verification check at most once unless the target changes again or
  the first check returns an actual error that requires a different check.
- Existing unrelated working-tree changes are baseline state: preserve them, but do
  not repeatedly re-scan them to prove they remained untouched.

Do not commit, push, open a PR, or merge unless separately requested.

### 6. Result report

- Result: `CREATED`, `UPDATED`, `NOOP`, `PREVIEW`, or `BLOCKED`.
- Key changes: rules added, changed, preserved, or intentionally omitted.
- Evidence: material facts/rules and the files, configuration, symbols, or sections
  actually inspected.
- Verification: distinguish `ACTUAL_PASS`, `ACTUAL_FAIL`, `STATIC`,
  `NOT_RUN`, and `BLOCKED`.
- Unresolved items: conflicts, inaccessible evidence, investigation limits, and
  unverified runtime or commands.

This static authoring procedure does not prove OpenCode/Pi context loading,
OMO delegation, Pi subagent invocation, Skill use, or model quality.
