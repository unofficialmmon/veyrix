# Global scope (user-level Skills and instructions)

`veyrix2 global` deploys Skills and rendered global instructions under your home folder, for every
project on this PC. Open it with `g` on the project screen, or run `veyrix2` in your home folder (the home
folder is never a project). It is optional: projects keep the Skills they need in their own selection, so
a clean home folder (CI, another machine) still works.

Commands and screen: [cli/README.md § Global scope](../cli/README.md#global-scope-v7). Design and
host evidence: [GLOBAL_SCOPE_PLAN.md](GLOBAL_SCOPE_PLAN.md), [GLOBAL_SCOPE_P0.md](GLOBAL_SCOPE_P0.md)
(written for the removed v1 CLI; the measurements still apply).

```sh
veyrix2 global                                   # selection and what sync would change
veyrix2 global add verify-first --yes            # or remove; preview without --yes
veyrix2 global instructions claude zcode --yes   # or: none
veyrix2 global sync --yes                        # update the library, then apply
veyrix2 global undo
```

## Selection and ownership

- The selection is `global.json` in the library, so it follows you to every PC. Each PC applies it only
  for the agents it uses.
- The ownership record is `~/.veyrix/state.json`. Only files and links recorded there are Veyrix's.
- Conflicts always stop in the home folder, on a personal PC too: other tools install Skills and rules
  in the same folders, and Veyrix never replaces what it did not write.
- `global undo` stops with `UNDO_STALE` when an owned file or link changed after the last apply. After an
  `add`, `remove` or `instructions` apply it restores the previous `global.json` as well.

## What it writes

| Path | When |
| --- | --- |
| `~/.agents/skills/<id>/` | One complete copy per selected Skill. Codex, Pi, OpenCode and ZCode read it. |
| `~/.claude/skills/<id>` | Owned link, when this PC uses Claude Code. |
| Rendered instruction copies | For the agents listed in `instructions` (below). |
| `~/.veyrix/state.json`, `~/.veyrix/backups/` | Ownership record and undo data. |

Antigravity's personal Skill folder is not supported yet; Antigravity sees global Skills only through a
project. Disk state does not prove that an agent loaded or used a Skill; the canary check is in
[cli/README.md § Agent loading](../cli/README.md#agent-loading-checked-2026-12-01).

## Global instructions

| Part | Path | Owner |
| --- | --- | --- |
| Template | `instructions/global/AGENTS.md` in the library, sha256 in `catalog/instructions.json` | Library |
| Overlay | `~/.agents/AGENTS.local.md` (optional; read, never written) | You |
| Rendered source | `~/.agents/AGENTS.md` | Veyrix |
| `claude` | `~/.claude/rules/veyrix-global.md` | Veyrix |
| `codex` | `~/.codex/AGENTS.md` | Veyrix |
| `zcode` | `~/.zcode/AGENTS.md` | Veyrix |
| `pi` | `~/.pi/agent/AGENTS.md` | Veyrix |
| `opencode` | `~/.config/opencode/AGENTS.md` | Veyrix |
| `antigravity` | `~/.gemini/config/rules/veyrix-global.md`, with `trigger: always_on` frontmatter | Veyrix |

- Each target is an owned **copy**, not a link. P0 showed that another tool can silently replace a
  linked instruction file; copies are tracked by hash like other owned files.
- A template whose bytes differ from `catalog/instructions.json` stops (`TEMPLATE_HASH`).
- Edit the overlay, then `veyrix2 global sync` re-renders every copy. An edited rendered copy stops;
  change the overlay instead.
- An existing file at a target that Veyrix does not own stops the apply. Move what you need into the
  overlay and delete the file, or leave that agent out of `instructions`.
- An agent whose user folder is moved (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `PI_CODING_AGENT_DIR`,
  `OPENCODE_CONFIG_DIR`, `XDG_CONFIG_HOME`) is refused (`RELOCATED`).
- Codex reads only one global file: `~/.codex/AGENTS.override.md` if it is non-empty, otherwise
  `~/.codex/AGENTS.md`. The plan notes a non-empty override; Veyrix does not touch it. Codex stops adding
  instruction files once their combined size reaches 32 KiB (`project_doc_max_bytes`); its documentation
  does not say whether the global file counts toward that limit.
- Rendered copies over 32 KiB, or over 24,000 bytes for Antigravity, are refused.
- Veyrix never writes `~/.claude/CLAUDE.md` or `~/.gemini/GEMINI.md`. If you enable `claude`, keep the
  baseline in only one of `~/.claude/CLAUDE.md` and the rendered rule to avoid duplicates.
- Codex became a target on 2026-12-09. A copy you made by hand before then is not Veyrix's and stops
  the apply: check it against `~/.agents/AGENTS.md`, move personal lines into the overlay, delete it, then
  sync.
- Project `AGENTS.md` stays project-owned.

## Moving from v1

`veyrix2 global migrate --yes` takes over the files the v1 CLI wrote that are unchanged, saves the v1
selection to `global.json` and retires `~/.agents/veyrix/` after a backup. While v1 global state exists,
`veyrix2 global` stops with `V1_GLOBAL`. The record of this PC's migration is in
[V2_MIGRATION.md §6](V2_MIGRATION.md#6-전역-상태-이관-actual-2026-12-01).
