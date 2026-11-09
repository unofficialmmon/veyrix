# Pi target: deploy Veyrix Skills without an OMO plugin

Veyrix is a Python source-pinned project configurator, not a Pi extension or
orchestrator. It copies selected complete Skill directories to `.agents/skills/`
and three native Pi prompt templates to `.pi/prompts/`. Pi discovers both
locations. No changes are made to `~/.pi/agent`, credentials, models, MCP
bridges or project `AGENTS.md`.

## New project

Install the Veyrix CLI from a reviewed full Git commit (Python 3.11+, Git;
`uv tool install` or `pipx install`). From a Git project root:

```sh
veyrix profiles
veyrix profile show react-vite
veyrix addons
veyrix init --target pi --profile react-vite --dry-run
veyrix init --target pi --profile react-vite
veyrix audit
```

The manifest will include `target: pi`. Additional add-ons require
`--addon NAME`; conditional Skills require explicit
`--accept-limitations SKILL_ID`. If installed-source Git provenance is not
available, set `--ref <FULL_REVIEWED_COMMIT_SHA>`.

Inside Pi, invoke `/veyrix-setup`, `/veyrix-sync` or `/veyrix-audit`
after resources are loaded. These expand prompts, not guaranteed actions.
`/skill:<name>` is Pi's Skill invocation path. Verify actual availability
and behavior on the target Pi version; Veyrix's static audit does not.

## Migrating an existing Veyrix project

First review any OMO commands, grants and separately owned Skills.
Do not delete or reinitialize Veyrix state or the managed Skill directory.

Change `veyrix.yml` to add:

```yaml
target: pi
```

Then run:

```sh
veyrix sync --dry-run
veyrix sync
veyrix audit
```

The change retains selected `.agents/skills/` and the existing pinned commit.
The CLI replaces only Veyrix-owned OpenCode commands with Pi prompts and
removes only Veyrix-owned OMO `skills_add` grants. It preserves unrelated
OMO options and grants. An unmodified Veyrix-only generated OMO config
may be removed entirely. If the config was already deleted externally, it is
not recreated during conversion. No global OpenCode or OpenChamber installation
is uninstalled. To return to the legacy target, set
`target: opencode-omo` (or remove `target`), preview then sync.

## Sharing with other hosts

To keep Pi prompts while also connecting ZCode and Antigravity, explicitly use
`target: skills-only` and `hosts: [pi, zcode, antigravity]`. Do not add `hosts`
to `target: pi`; that preset remains unchanged. The same canonical Skill trees
serve all three hosts. Preview and sync before reloading each host. See
[shared-host adapters and removal semantics](HOSTS.md).

## Scope and limits

- Pi's on-demand Skill discovery replaces OMO role routing. The source
  catalog's `fixer`, `designer`, `oracle`, `librarian` group labels
  are metadata, not executable Pi agents or grants.
- Veyrix does not install community Pi packages or build an agent runtime.
  Install any reviewed Pi extensions separately as needed.
- Veyrix never auto-adopts duplicate Skills. Pi and OpenCode/Claude global
  and project Skill roots are inventoried for selected IDs.
- Existing CLI flags and legacy OMO support remain available in this repository.
- Static sync/audit and CI are not evidence of Pi runtime invocation or quality.
- The project `.pi/prompts` directory is managed per file. User prompts
  outside the three Veyrix file names are never overwritten.

For use without Veyrix, Pi's native package system can install reviewed
Skills/extensions directly. For Veyrix's explicit profile/catalog and source
pinning, use the installed Python CLI.
