# Global scope (user-level Skills)

> **Veyrix 2** (`veyrix2 global`, 2026-12-01) replaces the v1 commands below; see
> [cli/README.md § Global scope](../cli/README.md#global-scope-v7). It keeps the same instruction
> template, overlay, rendered paths, size limits and relocation refusals. Differences: the selection is
> `global.json` in the library instead of `~/.agents/veyrix/veyrix.yml`; the ownership record is
> `~/.veyrix/state.json`; conflicts in the home folder always stop; the rendered header names `veyrix2`;
> project and global links never share a path, so the v1 cross-scope link exception is not needed.
> `veyrix2 global migrate` takes over the v1 state. The rest of this page describes the v1 CLI.

CLI 0.4.0 adds an explicit `--global` scope; 0.5.0 adds global instructions. It deploys user-level Skills under HOME with the same
pin, lock, ownership receipt, preview and rollback rules as a project. It is optional: projects keep
the Skills they need in their own pin, so a clean HOME (CI, another machine) still works.

Design and evidence: [GLOBAL_SCOPE_PLAN.md](GLOBAL_SCOPE_PLAN.md), [GLOBAL_SCOPE_P0.md](GLOBAL_SCOPE_P0.md).

## Use

```sh
# Preview, then apply with a reviewed full commit SHA.
veyrix --global init --profile global-core --addon verification-before-completion \
  --host claude-code --host zcode --ref <FULL_SHA> --dry-run
veyrix --global init --profile global-core --addon verification-before-completion \
  --host claude-code --host zcode --ref <FULL_SHA>

veyrix --global sync      # keeps the pin; NOOP when nothing changed
veyrix --global audit     # read-only drift check
veyrix --global update --ref <FULL_SHA> [--apply]
veyrix --global info
```

`global-core` is intentionally empty until candidates pass behavioral evaluation (plan §9.3). Select
global Skills explicitly with `--addon`. Conditional Skills still need `--accept-limitations`.

## What it writes

| Path | Owner |
| --- | --- |
| `~/.agents/veyrix/veyrix.yml`, `veyrix.lock.json`, `managed.json` | Veyrix global state |
| `~/.agents/skills/<id>/` | One complete selected Skill tree |
| `~/.claude/skills/<id>` | Owned relative symlink, only with `--host claude-code` |
| `~/.zcode/skills/<id>` | Owned relative symlink, only with `--host zcode` |

With `--instruction-host`, the rendered instruction copies in [Global instructions](#global-instructions)
are also owned. Nothing else under HOME is written. The CLI refuses any other planned path (`SCOPE`). Skills that other
tools installed in `~/.agents/skills` or `~/.claude/skills` stay untouched; selecting one of their IDs
blocks (`UNOWNED` or `SKILL_COLLISION`) instead of adopting it.

## Hosts

| Host | Global behavior |
| --- | --- |
| Pi, OpenCode, Codex | Read `~/.agents/skills` directly. Global Skills are visible there even without a host flag. |
| Claude Code | Needs `--host claude-code` (`~/.claude/skills/<id>`). Refused when `CLAUDE_CONFIG_DIR` relocates personal Skills. |
| ZCode | Needs `--host zcode` (`~/.zcode/skills/<id>`). Format limits are checked as in projects. |
| Antigravity | No global adapter yet; its CLI and IDE personal paths are unverified. |

Host discovery evidence is in [GLOBAL_SCOPE_P0.md §6](GLOBAL_SCOPE_P0.md#6-호스트-발견). Disk state
does not prove that a host loaded or used a Skill.

## Global instructions

CLI 0.5.0 renders the global instruction baseline for the hosts you list. The global scope may
deploy instructions without any Skill.

```sh
veyrix --global init --profile global-core \
  --instruction-host claude-code --instruction-host zcode --instruction-host pi \
  --ref <FULL_SHA>
```

| Part | Path | Owner |
| --- | --- | --- |
| Template | `instructions/global/AGENTS.md` at the pinned commit, hash in `catalog/instructions.json` | Veyrix catalog |
| Overlay | `~/.agents/AGENTS.local.md` (optional; read, never written) | You |
| Rendered source | `~/.agents/AGENTS.md` | Veyrix |
| `claude-code` | `~/.claude/rules/veyrix-global.md` | Veyrix |
| `zcode` | `~/.zcode/AGENTS.md` | Veyrix |
| `pi` | `~/.pi/agent/AGENTS.md` | Veyrix |
| `opencode` | `~/.config/opencode/AGENTS.md` | Veyrix |
| `antigravity` | `~/.gemini/config/rules/veyrix-global.md`, with `trigger: always_on` frontmatter | Veyrix |

- Each target is an owned **copy**, not a link. P0 showed another tool can silently replace a
  linked instruction file, and copies are tracked by hash like other owned files.
- Edit the overlay, then `veyrix --global sync` re-renders every copy. Editing a rendered copy, or
  another tool appending to it, is drift: sync stops with `MANAGED_MODIFIED` and keeps the file.
- An existing file at a target that Veyrix does not own stops the whole apply before any write
  (`HOST_INSTRUCTIONS_EXIST`). Move what you need into the overlay and delete the file, or leave that
  host out of `instruction_hosts`.
- A host whose configuration is relocated (`CLAUDE_CONFIG_DIR`, `PI_CODING_AGENT_DIR`,
  `OPENCODE_CONFIG_DIR`/`XDG_CONFIG_HOME`) is refused (`SCOPE`).
- Rendered copies over 32 KiB, or over 24,000 bytes for Antigravity, are refused
  (`HOST_INSTRUCTION_FORMAT`).
- Veyrix never writes `~/.claude/CLAUDE.md`, `~/.gemini/GEMINI.md` or `~/.codex/AGENTS.md`. If you
  enable `claude-code`, remove the same baseline from `~/.claude/CLAUDE.md` to avoid duplicates.
- Codex is not an instruction target in this version.
- Project `AGENTS.md` stays project-owned; projects cannot request `instruction_hosts`.

## Rules between scopes

- HOME is never a project. The global scope needs no `.git` and keeps its cache outside `~/.agents`.
- One HOME cannot hold both scopes: `--global` refuses a HOME with `veyrix.yml`/`veyrix.lock.json`, and
  a project at HOME is refused while global state exists (`SCOPE`).
- Project syncs accept a link in `~/.claude/skills` or `~/.zcode/skills` only when the global lock
  lists that exact path and the link still points to the expected target. A retargeted, extra or
  unverifiable link keeps blocking with `DISCOVERY`. Modified or unreadable global state is treated as
  unowned (fail closed).
- The same Skill ID in both scopes is diagnosed, never replaced: the project stops with
  `SKILL_COLLISION` and a message naming the global scope. Keep the ID in one of the two selections.
- Global-only profiles (`global-*`) are refused for projects; project profiles are refused globally.

## Upgrade note

The link exception is a CLI change. A project synced by Veyrix older than 0.4.0 still treats global
links as unowned and stops with `DISCOVERY`. Upgrade the CLI that manages your projects before adding
`claude-code` or `zcode` global links. Version 0.3.0 was published under one number across several
commits; check `veyrix --version` reports 0.4.0 or later.

## Limits

- Change global add-ons with `veyrix --global add/remove <id>` (CLI 0.6.0+, preview first). Change
  hosts or `instruction_hosts` by editing `~/.agents/veyrix/veyrix.yml`, then `veyrix --global sync`.
- A global selection needs at least one Skill or one instruction host. There is no uninstall command.
  Removing a Skill from the selection deletes its owned files, its empty directories and its links.
- Verification: fake-HOME CLI tests in `tests/test_global_scope.py` and the P0 baseline in
  `tests/test_global_scope_baseline.py`. Actual host loading remains NOT_RUN.
