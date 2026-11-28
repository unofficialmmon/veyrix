# Global scope (user-level Skills)

CLI 0.4.0 adds an explicit `--global` scope. It deploys user-level Skills under HOME with the same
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

Nothing else under HOME is written. The CLI refuses any other planned path (`SCOPE`). Skills that other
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

- No global instruction files yet (plan P2). No `add/remove/search/outdated` commands yet (P3).
- As in projects, a selection must resolve to at least one Skill, and there is no uninstall command.
  Removing a Skill from the selection deletes its owned files, its empty directories and its links.
- Verification: fake-HOME CLI tests in `tests/test_global_scope.py` and the P0 baseline in
  `tests/test_global_scope_baseline.py`. Actual host loading remains NOT_RUN.
