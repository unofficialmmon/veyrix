# Shared Skills and explicit host adapters

## Decision and scope

Veyrix selects and pins Skills. Hosts discover and execute them. There is one
complete deployed tree per selected Skill under `.agents/skills/<id>/`.
Neither host selection nor disk audit proves host activation or model use.

The pipeline stays intact: CLI parses explicit input; `resolve` reads complete
snapshots from the bare Git cache; `plan` checks ownership/collisions; `apply`
writes the reviewed plan with recovery data. `sync` keeps the pin. Only an
explicit `update --ref <full-SHA> --apply` upgrades the project's source pin.

| Option | Decision |
| --- | --- |
| One target per host combination | Reject: mixes selection with connection. |
| Replace existing targets with mandatory hosts | Reject: breaks old manifests. |
| Neutral `skills-only` target with explicit `hosts` | Choose; legacy targets remain presets. |
| Copy each Skill into every host root | Reject: copies can diverge. |
| Link the whole host root | Reject: takes over a user-owned directory. |
| Link each selected Skill into ZCode/Claude Code | Choose: one source, bounded ownership. |

`target: pi` and `target: opencode-omo` retain their behavior. An absent target
still means `opencode-omo`. Only `target: skills-only` accepts `hosts`. Its default
is no adapters. Supported IDs: `claude-code`, `zcode`, `antigravity`, `pi`,
`opencode-omo`. A list can include all five. `veyrix hosts` reports the installed
CLI's adapters without a project or network. Pi adds its three prompt templates;
OpenCode/OMO adds its commands and owned grants. Role labels remain metadata for
other hosts. No orchestration, agents or global settings are installed.

## Official discovery contracts

ZCode/Antigravity pages were inspected on 2026-11-05 and Claude Code pages on
2026-11-13. Rolling documentation is not proof of a tested host build.

- [ZCode FAQ](https://zcode.z.ai/en/docs/qa): project Skills live at
  `.zcode/skills/<id>/SKILL.md`; personal Skills at `~/.zcode/skills/`.
- [ZCode Skills](https://zcode.z.ai/en/docs/skill): metadata is discovered first,
  bodies on demand; descriptions over 1024 characters are rejected and bodies
  over 100 KB may be truncated. Use `$<id>` or the Skills slash menu.
- [ZCode remote development](https://zcode.z.ai/en/docs/remote-development):
  project files and the agent run on the selected SSH/WSL host.
- [Antigravity Skills](https://antigravity.google/docs/skills): native discovery
  uses `.agents/skills/`; `.agent/skills` is a compatibility root. Personal roots
  include `~/.gemini/config/skills/` and the IDE's `~/.gemini/antigravity/skills/`.
- [Claude Code Skills](https://code.claude.com/docs/en/skills): project Skills use
  `.claude/skills/<id>/SKILL.md`, personal Skills use `~/.claude/skills`. Individual
  symlinked directories are supported (documented v2.1.203+). Project/personal
  command identity is the directory or markdown filename, not the display label.
  Legacy `.claude/commands` can conflict with a new same-name Skill.
- [Claude settings](https://code.claude.com/docs/en/settings): `CLAUDE_CONFIG_DIR`
  relocates user configuration. Veyrix inspects it read-only for collisions.

Antigravity needs no link; do not create `.agent/skills` mirrors. ZCode gets
`.zcode/skills/<id> -> ../../.agents/skills/<id>`; Claude Code gets
`.claude/skills/<id> -> ../../.agents/skills/<id>`. Complete resources remain
unchanged. ZCode's format limits are checked before deployment, using a
conservative 100,000-byte body bound; incompatible snapshots are not rewritten.

Claude may act on native `allowed-tools`, hooks, model fields and dynamic commands
when a Skill is invoked. Veyrix does not execute these during sync, change host
permissions, or certify their safety. Review each Skill before trusting/invoking
it. A Skill directory can itself contain plugin metadata with further runtime
effects. See [Claude-specific setup](CLAUDE_CODE.md).

## New project

```sh
veyrix init --target skills-only --host claude-code --host zcode --host antigravity \
  --profile react-vite --ref <FULL_REVIEWED_SOURCE_SHA> --dry-run
```

Choose the actual stack's profile. Review the plan, then repeat without `--dry-run`.
Use the existing `--addon` and `--accept-limitations` flags as needed. Add `--host pi`
or `--host opencode-omo` only when wanted. No-host `skills-only` deploys canonical
Skills and Veyrix state only. Run `veyrix audit` and `veyrix doctor` afterward.

## Existing project and removal

Do not reinitialize or edit the lock/receipt. Update only the desired host fields
in `veyrix.yml`, preserving all other existing fields:

```yaml
target: skills-only
hosts: [claude-code, zcode, antigravity, pi]
```

Retain `opencode-omo` too if its commands/grants are still needed. Run
`veyrix sync --dry-run`, review, then `veyrix sync`. Conversion removes only
previously owned wrappers/grants and preserves unrelated user config/comments.

The adapter belongs to the CLI, not the catalog. After a CLI upgrade, attaching
Claude does not require changing an otherwise compatible source pin. Update
catalog content separately only when needed.

Removing `zcode` or `claude-code` from `hosts` and syncing removes only its recorded,
unchanged links. Canonical Skills and other selected hosts remain. Removing a
native-discovery host does not disable that host's ability to read canonical files.
To return to a legacy target, remove `hosts` and explicitly set `target: pi` or
`target: opencode-omo`.

Neutral deployments use lock/receipt schema 2 with a `links` map. Legacy targets
retain schema 1. Older CLIs reject unknown host IDs instead of ignoring ownership;
use the updated CLI to remove the adapter before downgrading.

## Ownership, collision detection and recovery

An unowned link is not adopted, even if it already points to the expected target.
Files, directories, changed links, dangling foreign links, symlink parents and
junction parents block writes. Missing owned links can be restored. Removal never
follows a link or recursively deletes its destination. Modified canonical files
block even when edited through a host alias. Receipts check hashes and exact link
text, normalizing Windows separators. Missing links report drift; changed or
unowned paths block.

Collision inventory includes selected hosts' project/global roots, existing
legacy roots and `--extra-skill-root`. Owned aliases are not second owners. Claude
uses directory/file command identities and includes `CLAUDE_CONFIG_DIR` plus legacy
commands. This is conservative disk checking, not a complete host inventory:
enterprise/plugin/account-synced sources, nested workspaces, disabled-Skill
settings and remote catalogs need separate review. Start hosts at the Git root.

Dry-run writes no project files and does not probe symlink permissions. Apply
probes link creation in the cache before project writes. The actual project
filesystem may still reject a link; caught failures roll back owned writes and
preserve recovery records. This is not a crash-atomic multi-file transaction.
Do not run untrusted concurrent writers. Recovery records store link text rather
than copying destination contents.

## Platforms and fallback policy

References: [Python os.symlink](https://docs.python.org/3.11/library/os.html#os.symlink)
and [WSL filesystems](https://learn.microsoft.com/en-us/windows/wsl/filesystems).

- Linux/macOS: relative links avoid machine-specific absolute paths. A supporting
  filesystem and host are still required.
- WSL2: use the same Linux workspace where the agent runs, preferably the
  distribution filesystem. Do not assume Windows, NTFS, `/mnt/c`, UNC paths or
  copied worktrees follow WSL links identically.
- Native Windows: Python/Git and symlink permission are needed. Developer Mode or
  administrator-approved permission may be required; Veyrix never changes it or
  elevates privileges. Git-created text placeholders are blocked.
- No automatic copies, hard links or junction fallback. Use a native-discovery
  host or approved link-capable workspace instead. Manual Copy imports remain
  externally owned and can block later shared deployment.

## Actual host verification

1. Record host version, OS, filesystem and root. Run `veyrix audit` and
   `veyrix doctor`; these check disk/configuration only.
2. ZCode: Settings → Skills → Refresh; inspect source/enabled state and invoke a
   reviewed `$<id>` for a harmless read-only task.
3. Antigravity: inspect Customizations or the Skill menu. CLI users can use
   `/skills reload` and `/<id>`. Inspect actual loading evidence.
4. Claude: record `claude --version`, start at the project root and inspect `/skills`
   or the `/` menu. Invoke a reviewed `/<id>` read-only; confirm the expected
   SKILL.md and relative resource were read. Restart after first creating a
   top-level Skill directory that did not exist when the session started.
5. After add-on changes, sync and recheck each host. A listing proves discovery,
   not activation, instruction compliance or output quality.
6. Remove/re-add a link adapter; confirm discovery updates without changing manual
   Skills, settings, MCPs, CLAUDE.md or AGENTS.md.

Real host sessions and native Windows/macOS/WSL2 smoke are NOT_RUN in the CLI
fixture suite unless separately recorded with versions in `docs/VALIDATION.md`.
