# Global Claude Code Instructions

Revision: 2026-11-29. Template for `~/.claude/CLAUDE.md`. This file is user-owned.
Veyrix never writes it.

## Build the file

Choose one way to get the shared baseline into Claude Code:

- **With Veyrix:** `veyrix2 global instructions claude --yes` (v1 CLI 0.5.0+:
  `veyrix --global init --profile global-core --instruction-host claude-code`) renders the baseline plus `~/.agents/AGENTS.local.md` into the Veyrix-owned
  `~/.claude/rules/veyrix-global.md`. Claude Code loads user rules at launch. Then keep only
  the [Claude Code section](#claude-code-section) and tool-managed blocks in `~/.claude/CLAUDE.md`;
  a second copy of the baseline there only duplicates instructions.
- **Without Veyrix:** copy [`instructions/global/AGENTS.md`](../../instructions/global/AGENTS.md)
  and your overlay into `~/.claude/CLAUDE.md`, then append the Claude Code section.

Keep blocks that other tools manage, such as marker-delimited sections. Edit them only through
their owning tool.

This file loads in every Claude Code session for every project. OpenCode also reads
it when `~/.config/opencode/AGENTS.md` is missing. Keep it free of project state.

## Claude Code section

Copy from here.

```markdown
## Claude Code

- Claude Code reads a project `AGENTS.md` only when no `CLAUDE.md` exists in the
  working directory or above it. When a project has both files, `CLAUDE.md` should
  start with `@AGENTS.md`. Put only Claude Code specifics after the import. Do not
  copy `AGENTS.md` content into `CLAUDE.md`.
- `@path` imports resolve relative to the importing file and expand up to four hops.
  Paths inside code spans or fenced blocks are not imported.
- Do not store project state in this global file. Commit hashes, remaining work,
  device paths, and test tips belong in that project's `AGENTS.md`, `CLAUDE.md`,
  `CLAUDE.local.md`, or Claude Code auto memory.
- Veyrix links selected project Skills into `.claude/skills/<id>`. A plugin can
  provide Skills too. Do not deploy the same Skill ID through both paths.
- A Skill's native frontmatter, such as `allowed-tools`, hooks, or `model`, can
  change behavior when the Skill is invoked. Deployment is not runtime approval.
- When a plugin Skill prescribes a mandatory workflow, user and project instructions
  still take precedence.
- Permissions, plan mode, hooks, settings, and MCP configuration are host-owned.
  This file does not configure them.
```

## Facts and sources

Checked against [Claude Code memory](https://code.claude.com/docs/en/memory) on
2026-11-28:

- Load order runs from managed policy to `~/.claude/CLAUDE.md`, then project
  `CLAUDE.md` or `.claude/CLAUDE.md`, then `CLAUDE.local.md`. Files are concatenated;
  none overrides another.
- Native `AGENTS.md` reading starts in v2.1.277. The `/config` setting
  "Project instructions" controls it. An `@AGENTS.md` import never loads the file twice.
- Rules without `paths` frontmatter in `~/.claude/rules/` or `.claude/rules/` load
  at launch. User rules load before project rules.

Skill paths and Veyrix link ownership are in [docs/CLAUDE_CODE.md](../CLAUDE_CODE.md).
