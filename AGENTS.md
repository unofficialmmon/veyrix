# Veyrix maintenance

Veyrix is a CLI configurator and curated source catalog, not a second harness.
Preserve explicit profiles, bare-cache/exact-pin source reads, on-disk ownership
and normal `sync` idempotency. Do not add automatic stack inference or upgrades.

Never modify a preserved Skill body/resource to make a test pass. Review and
replace a complete upstream snapshot with its provenance when explicitly requested.
Keep local-derived and adapted labels honest. Catalog presence is not activation.
Keep target selection explicit. Do not silently migrate an existing project or
adopt an unowned Pi Skill. Verify Pi target init, sync, audit and target conversion
with isolated Git fixtures, including duplicate roots and manual OMO config.

Project writes are limited to the manifest/lock/receipt, selected complete Skill
copies, explicit owned ZCode/Claude Code per-Skill links, host-specific CLI wrapper
prompts, and selected OpenCode/OMO owned skills_add contributions. `skills-only`
separates Skill deployment from explicit `hosts`; legacy targets remain unchanged
presets. Antigravity reads .agents/skills directly. Never add duplicate copies or
an implicit link fallback. Verify link ownership, removal and rollback separately.
Pi uses .agents/skills and .pi/prompts; Pi-only deployments must not
create or edit OMO config. Preserve the existing OpenCode/OMO target as a
backward-compatible path, but do not require its presence for Pi deployments. Preserve
comments and all unrelated JSONC values. Block ambiguous .json/.jsonc ownership,
unowned files, modified managed files and duplicate Skill owners before writes.
Global settings, memory, providers, MCPs, user AGENTS/CLAUDE.md and application code
are not Veyrix-owned. Do not add a generic `--force` that bypasses these checks.
Claude native frontmatter can affect invocation permissions and hooks; preserve
source bytes, report that boundary, and never claim deployment is runtime approval.

Test actual CLI outcomes with disposable local Git remotes. Include negative
cases and before/after content checks; phrase-presence tests are not behavior
proof. Run `python3 tools/check_catalog.py` and `python3 -m unittest discover -s
tests -v`. Keep source/packaging checks separate from host and model evidence.
Record design decisions and limitations in docs instead of accumulating commands.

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
