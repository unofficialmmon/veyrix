# Global Agent Instructions

Revision: 2026-12-08. This guide explains the global instruction baseline. The baseline
rules themselves live in one place: [`instructions/global/AGENTS.md`](../../instructions/global/AGENTS.md),
pinned and hashed in `catalog/instructions.json`.

| Part | Where | Owner |
| --- | --- | --- |
| Baseline rules | `instructions/global/AGENTS.md` | Veyrix catalog |
| Personal overlay (language, communication, tools) | `~/.agents/AGENTS.local.md` | You |
| Rendered copies for hosts | see [Host files](#host-files) | Veyrix, only for the agents you choose |

With Veyrix 2, `veyrix2 global instructions <agent>... --yes` renders the template plus your overlay
into owned copies, and `veyrix2 global sync --yes` keeps them in sync. Details:
[Global scope](../GLOBAL_SCOPE.md#global-instructions). Without Veyrix, copy the template and your
overlay into each host's global file yourself. For Claude Code, see [GLOBAL_CLAUDE.md](GLOBAL_CLAUDE.md).

Write agent-facing instructions in concise English. Put the response language in the overlay.

## Layers

Instructions and Skills come in four layers. Each layer holds only what is true at its level, and a
lower layer does not repeat a higher one. Precedence follows the baseline's "Scope and authority":
the current request, then project instructions, then the global baseline, then Skill guidance.

| Layer | Holds | Where | Owner | How to change |
| --- | --- | --- | --- | --- |
| 1. Global instructions | Working rules that hold for every host and project | Baseline + overlay, rendered per host (see [Host files](#host-files)). Claude Code loading mechanics: `~/.claude/CLAUDE.md` ([GLOBAL_CLAUDE.md](GLOBAL_CLAUDE.md)) | Catalog (baseline), you (overlay and Claude file) | Baseline by pull request; edit the overlay; then `veyrix2 global sync --yes` |
| 2. Global Skills | Procedures that every project uses | Library `global.json` → `~/.agents/skills/<id>/`, links in `~/.claude/skills/<id>` | Library | `veyrix2 global add\|remove <id> --yes` |
| 3. Project Skills | Stack and role Skills for one repository | Library `projects/<key>.json` (kits and Skills) | Library | Project screen, then `veyrix2 sync` on each PC |
| 4. Project instructions | Durable facts and contracts of one repository | Project `AGENTS.md`; `CLAUDE.md` absent or starting with `@AGENTS.md` | Project | [PROJECT_AGENTS_AUTHORING_PROMPT.md](PROJECT_AGENTS_AUTHORING_PROMPT.md) |

- Rules go in instructions; procedures go in Skills. "Attach evidence before claiming completion" is a
  rule. How to check a change is a Skill.
- Write one baseline for every host. Do not write host-specific behavior rules. A host gets its own
  section only for loading mechanics; today that is Claude Code.
- Use the same overlay on every PC.
- A global Skill must help in every project whatever the stack, must not share a role with another
  selected Skill ([SKILL_OVERLAP.md](../SKILL_OVERLAP.md), `catalog/conflicts.json`), and needs
  evidence or broad existing use. The set chosen on 2026-12-01 was `engineering-quality`,
  `regression-proof`, `security-review` and `source-driven-development`; `lean-code` and `veyrix-fit`
  joined later. On 2026-12-10 `source-driven-development` left the global set: it should fire when an
  agent feels sure enough to write from memory, so it rarely triggers, and the baseline's
  version-check rule and the docs MCP instructions already load every session. It stays in the
  library for per-project or explicit use. The same day `architecture` replaced
  `engineering-quality`: code review had moved to `lean-code`, completion verification moved to
  the baseline's "Verification and reporting", and `architecture` reviews module and repository
  boundaries. `engineering-quality` stays in the library. Also on 2026-12-10 `intake` joined: a
  user-invoked Skill that turns a request into a confirmed brief before work starts. Because a host
  blocks or hides a user-invoked Skill from the model, the baseline line for it only tells the user to
  start it when a change request lacks the why or the completion criteria, and to ask directly when
  the user cannot or does not want to. Antigravity does not read the personal Skill folder yet, so
  there the direct questions are the only path. Left out:
  `systematic-debugging` (Claude Code already has it from the superpowers plugin),
  `verification-before-completion` (`NO_CLEAR_GAIN`, and it conflicts with `engineering-quality`),
  `test-driven-development` (conflicts with projects that do not commit tests) and `ponytail`
  (a session mode that changes reply style; the baseline's "Simplicity" covers the rules).
- A Skill in `global.json` is not repeated in a project selection.
- Project Skills: kits for the stack, then one Skill per role.
- Project instructions follow the authoring prompt's criteria: its sections, 50–120 lines, concise
  English. Project rules that override Skill defaults go under project-specific constraints. Examples
  are fonts, environment variable policy, generated code and framework upgrades. Facts shared by
  several repositories, such as the service topology, go in each repository's `AGENTS.md`, not in a
  parent-folder file, because hosts differ in whether they read parent folders.

## Overlay example

Copy this into `~/.agents/AGENTS.local.md` and edit it. It is the owner's current preference.
Delete tool lines you do not use.

```markdown
## Communication

- Respond in Korean unless the user requests another language. Do not translate
  code identifiers, paths, CLI flags, schema keys, status names, or quoted source.
- Use short, direct sentences with one action or claim each. Prefer active voice and
  consistent names for project concepts.
- Before multi-step changes, state the target, scope, and completion check.
- State assumptions when a request is unclear. Separate verified facts, assumptions,
  proposals, and unverified outcomes.
- Technical accuracy takes priority over brevity.

## Tools

- Use the cheapest precise tool that is actually available. Avoid redundant calls.
- Prefer host-native search, read, and edit tools. Do not assume one host's tool names in another.
- Tool availability does not imply authorization.
- LSP: prefer it for definitions, references, implementations, types, and call hierarchy.
- CodeGraph: in a repository with a `.codegraph/` directory, query it before grep or broad
  file reads. Without that directory, skip it; indexing is the user's decision.
- Serena: before a symbol operation, verify that the active Serena project is the target repository.
- ast-grep: use it for syntax-aware search and repeated structural rewrites.
- RTK: let it optimize supported shell output. Bypass it only when it hides required output.
```

## Host files

Instruction files are not shared between hosts. Each host needs its own copy. Facts were
checked against official documentation on 2026-11-28; re-check them when a host updates.
Skill discovery paths are in [cli/README.md](../../cli/README.md#engine-v1) and
[Global scope](../GLOBAL_SCOPE.md#what-it-writes).

| Host | Global file | Veyrix target (`veyrix2 global instructions` ID) | Project file | Notes |
| --- | --- | --- | --- | --- |
| OpenCode | `~/.config/opencode/AGENTS.md`; without it, `~/.claude/CLAUDE.md` | `~/.config/opencode/AGENTS.md` (`opencode`) | `AGENTS.md` from the workspace up to the project root; `CLAUDE.md` in a directory without `AGENTS.md` | Files are combined; conflicts are not resolved. OMO Slim, when enabled, owns delegation and agent roles. |
| Pi | `~/.pi/agent/AGENTS.md` (`PI_CODING_AGENT_DIR` moves the agent directory) | `~/.pi/agent/AGENTS.md` (`pi`) | `AGENTS.md` or `CLAUDE.md` in the working directory and its parents | `AGENTS.override.md` replaces `AGENTS.md`/`CLAUDE.md` in the same directory only. |
| Codex | `~/.codex/AGENTS.override.md` if non-empty, otherwise `~/.codex/AGENTS.md` (`CODEX_HOME` moves the folder) | `~/.codex/AGENTS.md` (`codex`) | `AGENTS.override.md`, then `AGENTS.md`, then `project_doc_fallback_filenames`, one per directory from the project root to the working directory | Only the first non-empty global file is read. Codex stops adding files once their combined size reaches 32 KiB (`project_doc_max_bytes`). Checked 2026-12-09. |
| Claude Code | `~/.claude/CLAUDE.md`, `~/.claude/rules/*.md` | `~/.claude/rules/veyrix-global.md` (`claude`) | `CLAUDE.md` or `.claude/CLAUDE.md` | Reads `AGENTS.md` only when no `CLAUDE.md` exists (v2.1.277+, configurable). |
| ZCode | `~/.zcode/AGENTS.md` | `~/.zcode/AGENTS.md` (`zcode`) | `AGENTS.md` at the workspace root only | No subdirectory files and no `@import` expansion. |
| Antigravity | `~/.gemini/AGENTS.md`, `~/.gemini/GEMINI.md`, `~/.gemini/config/rules/*.md` | `~/.gemini/config/rules/veyrix-global.md` with `trigger: always_on` (`antigravity`) | `AGENTS.md` or `GEMINI.md` in the workspace and parents up to the repository root; `.agents/rules/*.md` | Rules are cumulative. Files in `rules/` need YAML frontmatter. Limit 24,000 bytes per file. |

Veyrix never writes `~/.claude/CLAUDE.md` or `~/.gemini/GEMINI.md`. Host loading of the rendered
copies is NOT_RUN.

Host boundaries:

- Each host owns its tools, context discovery, permissions, and execution. Do not add
  agent roles, fixed invocation sequences, or recurring review workflows to global instructions.
- Do not assume a host delegates to subagents or loads plugins unless they are
  installed, enabled, and allowed.

`CLAUDE.md` is not Claude-only. OpenCode reads `~/.claude/CLAUDE.md` when its own
global file is missing. OpenCode and Pi read a project `CLAUDE.md` when no
`AGENTS.md` is in that directory. Keep a project's shared rules in `AGENTS.md` and
only Claude Code specifics in `CLAUDE.md`.

Sources: [OpenCode rules](https://opencode.ai/docs/rules/),
[Claude Code memory](https://code.claude.com/docs/en/memory),
[ZCode Agent](https://zcode.z.ai/en/docs/agents),
[Antigravity rules](https://antigravity.google/docs/rules),
[Antigravity discovery](https://antigravity.google/docs/customization-discovery/),
[Pi configuration](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/configuration.md).
