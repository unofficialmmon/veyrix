# Veyrix maintenance

Veyrix contains a Skill CLI, curated source catalog and an independently built task verifier (`harness/`). The CLI is
Veyrix 2 (`cli/`, TypeScript, binary `veyrix2`). The Python v1 CLI was removed on 2026-12-01;
`cli/src/migrate.ts` and `cli/src/global.ts` still read v1 state files to migrate them.

## Authority

- Catalog source of truth: `catalog/*.json`, `skills/`, `kits/`, `sources/`.
  `tools/check_catalog.py` enforces the integrity of `catalog/` and `skills/`.
- Design decisions and limits: `docs/REDESIGN.md` §11, `cli/README.md`,
  `docs/GLOBAL_SCOPE.md`, `docs/V2_MIGRATION.md`, `docs/CATALOG.md`,
  `docs/SKILL_OVERLAP.md`, `docs/QUALITY.md`, `evals/README.md`. Read the relevant one
  before changing behavior it describes.
- Instruction guides: `docs/agents/`. They are documents, not CLI outputs. The global
  baseline `instructions/global/AGENTS.md` is pinned in `catalog/instructions.json` and
  rendered only by the global scope (`veyrix2 global`).

## Veyrix 2 (`cli/`, TypeScript)

- Decisions: suggestions read only project-root manifest files and are applied only after the
  user confirms (no silent inference); a personal PC backs up and overwrites conflicting Skill files
  with undo, a work PC stops; scan findings are allowed only per code (`--allow <code>`). There is
  no generic override, and project CLAUDE.md/AGENTS.md, `~/.claude/CLAUDE.md`, settings and
  credentials are never written. `~/.codex/AGENTS.md` is written only as an owned global instruction
  copy (`codex` target), never over a file Veyrix did not write.
- Project writes: selected Skill copies in `.agents/skills/<id>/`, Claude Code links (or copies) in
  `.claude/skills/<id>` (ZCode reads `.agents/skills` itself; `.zcode/skills/<id>` links from earlier
  versions are removed when owned), `.veyrix/state.json`, one marked block in
  `.git/info/exclude`, and `veyrix.json` in share mode. `migrate` removes v1 state files and unchanged
  `.pi/prompts/veyrix-*.md` after a backup. Veyrix never commits a project (`unshare --untrack` only
  updates the index).
- PC writes: `~/.veyrix/machine.json`, `~/.veyrix/backups/`, and a managed library clone
  `~/.veyrix/repo`. In a managed library Veyrix commits `projects/*.json` (and `skills/`, `sources/` via
  `library add/update`; `evals/results/` and the behavior fields of `catalog/quality.json` via
  `eval`), pushes on `sync --yes` (a preview only fetches), and rebases its own local commits that touch only those Veyrix-written paths (a conflict stops). One write runs at a time (`~/.veyrix/lock`). It never commits
  a library folder the user manages.
- Global scope (`veyrix2 global`): the selection is library `global.json`; writes only
  `~/.agents/skills/<id>/`, links `~/.claude/skills/<id>`, the rendered
  instruction copies listed in `docs/GLOBAL_SCOPE.md`, and `~/.veyrix/state.json`. Conflicts there always
  stop, on any PC. `global migrate` retires `~/.agents/veyrix/` after a backup. The home folder is never a project.
- Ownership: only files and links recorded in `.veyrix/state.json` are Veyrix's; teammates' committed
  copies count only when byte-identical to the library in share mode.
- Verify on Linux and with native Windows Node; CI covers macOS. Real-project changes need a
  rehearsal on copies first.

## Harness (`harness/`)

- `veyrix2 harness` is the only installed verifier entry point. Keep its Linux / Node 24.15.0 requirement out of ordinary `veyrix2` commands. Do not merge the two packages' lockfiles or authority.
- See `harness/AUTHORITY_BOUNDARY.md` and `harness/MANAGED_WORKSPACE.md` before changing approvals or file access. Do not run deployment or sync on a real project to test Harness.
- Build both packages before the cross-package tests. In `harness/` run `npm test`, `node --test test/auto-plan.test.mjs test/veyrix2-ownership.integration.ts`; in `cli/` run `npm run build:integrated && python3 test/installed-harness.py` on the supported runtime.

## Catalog

- Never modify a preserved Skill body/resource to make a test pass.
- Review and replace a complete upstream snapshot with its provenance when
  explicitly requested.
- Keep local-derived and adapted labels honest.
- Catalog presence is not activation.

## Boundaries

- Not Veyrix-owned: global settings, memory, providers, MCPs, user
  `AGENTS.md`/`CLAUDE.md`, Skills installed by other tools, and application code.
- Claude native frontmatter can affect invocation permissions and hooks. Preserve
  source bytes, report that boundary, and never claim deployment is runtime approval.

## Verification

- Catalog: `python3 tools/check_catalog.py` and `python3 -m unittest discover -s tests -v`.
  Both need only Python 3.11+ and PyYAML; no package install. After adding, replacing or
  removing a Skill snapshot, regenerate `catalog/quality.json` with
  `python3 tools/check_catalog.py --write-quality` and review its diff; after editing
  `instructions/`, update `catalog/instructions.json`.
- Veyrix 2 (`cli/`, TypeScript): `cd cli && npm ci --ignore-scripts && npm test`. Link and path
  behavior differs on Windows (backslash link targets, absolute junctions); run the compiled tests
  with native Windows Node when touching them.
- `sources/<id>.json` are Veyrix 2 source records. After adding a catalog entry by hand, record it with
  `veyrix2 library import-v1` (existing records are kept); do not hand-edit file hashes.
- A global Git `core.autocrlf` setting can break unrelated tests. Use
  `GIT_CONFIG_GLOBAL=/dev/null` when that happens (observed in PR #19).
- Test actual CLI outcomes in disposable Git projects with a fake HOME. Include negative cases
  and before/after content checks. Phrase-presence tests are not behavior proof.
- Verify link ownership, removal and undo separately.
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
