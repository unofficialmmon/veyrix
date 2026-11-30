# Global Agent Instructions

Revision: 2026-11-29. This guide explains the global instruction baseline. The baseline
rules themselves live in one place: [`instructions/global/AGENTS.md`](../../instructions/global/AGENTS.md),
pinned and hashed in `catalog/instructions.json`.

| Part | Where | Owner |
| --- | --- | --- |
| Baseline rules | `instructions/global/AGENTS.md` | Veyrix catalog |
| Personal overlay (language, communication, tools) | `~/.agents/AGENTS.local.md` | You |
| Rendered copies for hosts | see [Host files](#host-files) | Veyrix, only for the agents you choose |

With Veyrix 2, `veyrix2 global instructions <agent>... --yes` renders the template plus your overlay
into owned copies, and `veyrix2 global sync --yes` keeps them in sync (v1 CLI 0.5.0+:
`veyrix --global init --profile global-core --instruction-host <host>`). Details:
[Global scope](../GLOBAL_SCOPE.md#global-instructions). Without Veyrix, copy the template and your
overlay into each host's global file yourself. For Claude Code, see [GLOBAL_CLAUDE.md](GLOBAL_CLAUDE.md).

Write agent-facing instructions in concise English. Put the response language in the overlay.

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
Skill discovery paths are in [docs/HOSTS.md](../HOSTS.md).

| Host | Global file | Veyrix `--instruction-host` target | Project file | Notes |
| --- | --- | --- | --- | --- |
| OpenCode | `~/.config/opencode/AGENTS.md`; without it, `~/.claude/CLAUDE.md` | `~/.config/opencode/AGENTS.md` (`opencode`) | `AGENTS.md` from the workspace up to the project root; `CLAUDE.md` in a directory without `AGENTS.md` | Files are combined; conflicts are not resolved. OMO Slim, when enabled, owns delegation and agent roles. |
| Pi | `~/.pi/agent/AGENTS.md` (`PI_CODING_AGENT_DIR` moves the agent directory) | `~/.pi/agent/AGENTS.md` (`pi`) | `AGENTS.md` or `CLAUDE.md` in the working directory and its parents | `AGENTS.override.md` replaces `AGENTS.md`/`CLAUDE.md` in the same directory only. |
| Claude Code | `~/.claude/CLAUDE.md`, `~/.claude/rules/*.md` | `~/.claude/rules/veyrix-global.md` (`claude-code`) | `CLAUDE.md` or `.claude/CLAUDE.md` | Reads `AGENTS.md` only when no `CLAUDE.md` exists (v2.1.277+, configurable). |
| ZCode | `~/.zcode/AGENTS.md` | `~/.zcode/AGENTS.md` (`zcode`) | `AGENTS.md` at the workspace root only | No subdirectory files and no `@import` expansion. |
| Antigravity | `~/.gemini/AGENTS.md`, `~/.gemini/GEMINI.md`, `~/.gemini/config/rules/*.md` | `~/.gemini/config/rules/veyrix-global.md` with `trigger: always_on` (`antigravity`) | `AGENTS.md` or `GEMINI.md` in the workspace and parents up to the repository root; `.agents/rules/*.md` | Rules are cumulative. Files in `rules/` need YAML frontmatter. Limit 24,000 bytes per file. |

Veyrix never writes `~/.claude/CLAUDE.md`, `~/.gemini/GEMINI.md` or `~/.codex/AGENTS.md`. Host
loading of the rendered copies is NOT_RUN.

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
