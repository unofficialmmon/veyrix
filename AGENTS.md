# Veyrix maintenance

Veyrix is a CLI configurator and curated source catalog, not a second harness.

## Authority

- Catalog source of truth: `catalog/*.json`, `profiles/`, `addons/`, `skills/`.
  `tools/check_catalog.py` enforces their integrity.
- Design decisions and limits: `docs/ARCHITECTURE.md`, `docs/HOSTS.md`,
  `docs/CATALOG.md`, `docs/PROFILES.md`, `docs/SKILL_OVERLAP.md`,
  `docs/VALIDATION.md`. Read the relevant one before changing behavior it describes.
- Instruction guides: `docs/agents/`. They are documents, not CLI outputs. The global
  baseline `instructions/global/AGENTS.md` is pinned in `catalog/instructions.json` and
  rendered only by the global scope: `veyrix2 global` (v1: `veyrix --global` with `--instruction-host`).

## Invariants (v1 Python CLI, `src/veyrix`)

These apply to the v1 CLI. Veyrix 2 changes three of them by decision; see the next section.

- Preserve explicit profiles, bare-cache/exact-pin source reads, on-disk ownership
  and normal `sync` idempotency.
- Do not add automatic stack inference or upgrades.
- Keep target selection explicit. Do not silently migrate an existing project or
  adopt an unowned Pi Skill.
- Do not add a generic `--force` that bypasses ownership checks.

## Veyrix 2 (`cli/`, TypeScript)

Decisions and limits: `docs/REDESIGN.md` §11, `cli/README.md`, `docs/V2_MIGRATION.md`.

- Changed decisions: suggestions read only project-root manifest files and are applied only after the
  user confirms (no silent inference); a personal PC backs up and overwrites conflicting Skill files
  with undo, a work PC stops; scan findings are allowed only per code (`--allow <code>`). There is still
  no generic override, and project CLAUDE.md/AGENTS.md, `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`,
  settings and credentials are never written.
- Project writes: selected Skill copies in `.agents/skills/<id>/`, Claude Code links (or copies) in
  `.claude/skills/<id>` (ZCode reads `.agents/skills` itself; `.zcode/skills/<id>` links from earlier
  versions are removed when owned), `.veyrix/state.json`, one marked block in
  `.git/info/exclude`, and `veyrix.json` in share mode. `migrate` removes v1 state files and unchanged
  `.pi/prompts/veyrix-*.md` after a backup. Veyrix never commits a project (`unshare --untrack` only
  updates the index).
- PC writes: `~/.veyrix/machine.json`, `~/.veyrix/backups/`, and a managed library clone
  `~/.veyrix/repo`. In a managed library Veyrix commits `projects/*.json` (and `skills/`, `sources/` via
  `library add/update`; `evals/results/` and the behavior fields of `catalog/quality.json` via
  `eval`), pushes on sync, and rebases local commits that touch only those Veyrix-written paths (a conflict stops). It never commits
  a library folder the user manages.
- Global scope (`veyrix2 global`): the selection is library `global.json`; writes only
  `~/.agents/skills/<id>/`, links `~/.claude/skills/<id>`, the rendered
  instruction copies listed in `docs/GLOBAL_SCOPE.md`, and `~/.veyrix/state.json`. Conflicts there always
  stop, on any PC. `global migrate` retires `~/.agents/veyrix/` after a backup. The home folder is never a project.
- Ownership: only files and links recorded in `.veyrix/state.json` are Veyrix's; teammates' committed
  copies count only when byte-identical to the library in share mode.
- Verify on Linux and with native Windows Node; CI covers macOS. Real-project changes need a
  rehearsal on copies first.

## Catalog

- Never modify a preserved Skill body/resource to make a test pass.
- Review and replace a complete upstream snapshot with its provenance when
  explicitly requested.
- Keep local-derived and adapted labels honest.
- Catalog presence is not activation.

## Project writes and ownership

- Project writes are limited to the manifest/lock/receipt, selected complete Skill
  copies, explicit owned ZCode/Claude Code per-Skill links, host-specific CLI wrapper
  prompts, and selected OpenCode/OMO owned `skills_add` contributions.
- `skills-only` separates Skill deployment from explicit `hosts`. Legacy targets
  remain unchanged presets.
- Antigravity reads `.agents/skills` directly. Never add duplicate copies or an
  implicit link fallback.
- Pi uses `.agents/skills` and `.pi/prompts`. Pi-only deployments must not create or
  edit OMO config. Preserve the OpenCode/OMO target as a backward-compatible path,
  but do not require it for Pi deployments.
- Preserve comments and all unrelated JSONC values.
- Block ambiguous `.json`/`.jsonc` ownership, unowned files, modified managed files
  and duplicate Skill owners before writes.
- The explicit global scope (`--global`) may write only `~/.agents/veyrix/`
  state, selected complete Skill copies under `~/.agents/skills/<id>`, owned
  links `~/.claude/skills/<id>` and `~/.zcode/skills/<id>`, and, for explicit
  `instruction_hosts`, rendered instruction copies (`~/.agents/AGENTS.md` and the
  host targets in `docs/GLOBAL_SCOPE.md`). It reads `~/.agents/AGENTS.local.md`
  but never writes it, and never writes `~/.claude/CLAUDE.md`. HOME is never a
  project, and one HOME cannot hold both scopes. Projects accept a global link only
  when it matches the global lock; the same ID in both scopes is diagnosed, never
  replaced. See `docs/GLOBAL_SCOPE.md`.
- Not Veyrix-owned: global settings, memory, providers, MCPs, user
  `AGENTS.md`/`CLAUDE.md`, Skills installed by other tools, and application code.
- Claude native frontmatter can affect invocation permissions and hooks. Preserve
  source bytes, report that boundary, and never claim deployment is runtime approval.

## Verification

- Run `python3 tools/check_catalog.py` and `python3 -m unittest discover -s tests -v`.
  After adding, replacing or removing a Skill snapshot, regenerate
  `catalog/quality.json` with `python3 tools/check_catalog.py --write-quality` and
  review its diff; after editing `instructions/`, update `catalog/instructions.json`.
  Tests import `veyrix`: install with `python3 -m pip install -e .` (as CI does) or
  set `PYTHONPATH=src`. Without either, every test module fails to import.
- Veyrix 2 (`cli/`, TypeScript): `cd cli && npm ci --ignore-scripts && npm test`. Link and path
  behavior differs on Windows (backslash link targets, absolute junctions); run the compiled tests
  with native Windows Node when touching them.
- `sources/<id>.json` are Veyrix 2 source records. After adding a v1 catalog entry, record it with
  `veyrix2 library import-v1` (existing records are kept); do not hand-edit file hashes.
- A global Git `core.autocrlf` setting can break unrelated tests. Use
  `GIT_CONFIG_GLOBAL=/dev/null` when that happens (observed in PR #19).
- Test actual CLI outcomes with disposable local Git remotes. Include negative cases
  and before/after content checks. Phrase-presence tests are not behavior proof.
- Verify Pi target init, sync, audit and target conversion with isolated Git
  fixtures, including duplicate roots and manual OMO config.
- Verify link ownership, removal and rollback separately.
- Verify the global scope with a fake HOME: the same project pin in a clean HOME
  and a HOME with global Skills, link verification against the global lock,
  duplicate IDs, and rollback.
- Keep source/packaging checks separate from host and model evidence.
- Record design decisions and limitations in docs instead of accumulating commands.

## Clear communication (ASD-STE100-inspired)

- Use short, direct sentences. Give one action or claim per sentence.
- Prefer active voice. Use consistent names for project concepts.
- Before multi-step changes, identify the target, scope, and completion check.
- State assumptions when a request is unclear. Do not widen the approved scope.
- Separate verified facts, assumptions, proposals, and unverified outcomes.
- Report changed files, checks actually run, results, and remaining limitations.
- Preserve exact code identifiers, CLI flags, paths, schema keys, status names,
  and upstream terms. Technical accuracy takes priority over word limits.
- Respond in Korean unless the user requests another language. Do not translate
  code identifiers or quoted source text.
- Apply these as practical clarity guidelines, not strict ASD-STE100 compliance
  or a limit on necessary technical detail.
