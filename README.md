# Veyrix

Explicit shared Skill profiles for **Claude Code**, **ZCode**, **Google Antigravity**,
**Pi** and **OpenCode + OMO Slim (legacy-compatible)**. Veyrix is a project
configurator, not an agent harness. No APM, daemon, stack guessing, global
configuration rewrite or user-maintained source checkout.

```text
reviewed Git commit -> private bare-object cache -> explicit profile + add-ons
                                              -> .agents/skills/<id>/
                                              -> Antigravity: native discovery
                                              -> Claude Code/ZCode: owned per-Skill links
                                              -> Pi: .pi/prompts/
                                              -> legacy: OMO skills_add
```

## Veyrix 2 (`veyrix2`)

A TypeScript rewrite in [`cli/`](cli/README.md): run `veyrix2` in a project folder and pick Skills with
the keyboard. It keeps one library (this repository) across PCs, suggests kits from the project's files,
supports Claude Code, Codex, Pi, OpenCode, ZCode and Antigravity on Linux, macOS, Windows and WSL, and
does not commit deployed Skills unless you turn on share mode. v1 projects move with `veyrix2 migrate`.
Design and status: [docs/REDESIGN.md](docs/REDESIGN.md), migration record: [docs/V2_MIGRATION.md](docs/V2_MIGRATION.md).
The v1 CLI below stays for global instructions until Veyrix 2 has a global scope.
## Install or update the CLI

Use a reviewed **full Veyrix commit SHA**, not an unrelated PyPI package with a
similar name. Python 3.11+ and Git are required. With an existing uv:

```sh
uv tool install "git+https://github.com/unofficialmmon/veyrix.git@<FULL_VEYRIX_COMMIT>"
veyrix --version
veyrix hosts
```

Alternatively install that same pinned Git URL with `pipx install`. These native
installers manage the CLI environment; you do not maintain a working clone or run
`git pull`. Source catalog revisions are separately pinned in each project.
Private repositories use existing Git HTTPS credentials or SSH. Never put tokens
in `veyrix.yml`. Authenticated private-Git and macOS host smoke remain NOT_RUN.

To update the CLI itself, reinstall a reviewed new Git pin with the same installer:

```sh
uv tool install --force "git+https://github.com/unofficialmmon/veyrix.git@<FULL_REVIEWED_CLI_SHA>"
veyrix --version
veyrix hosts
```

Use `pipx install --force` instead for a pipx-owned installation. Do not create
competing installations. `veyrix update --ref ...` updates a project's Skill
source pin, **not** the installed CLI. CLI 0.3.0 adds `claude-code` and the
project-independent `veyrix hosts` command. See [Claude setup](docs/CLAUDE_CODE.md).

## Claude Code, ZCode and Antigravity together

Use the updated CLI from a reviewed full commit. From the Git project root:

```sh
veyrix init --target skills-only --host claude-code --host zcode --host antigravity \
  --profile react-vite --ref <FULL_REVIEWED_SOURCE_SHA> --dry-run
veyrix init --target skills-only --host claude-code --host zcode --host antigravity \
  --profile react-vite --ref <FULL_REVIEWED_SOURCE_SHA>
veyrix audit
```

Profile, `--addon` and limitation acceptance work as before. Each selected Skill
has one complete tree in `.agents/skills/`. Antigravity reads it directly; ZCode
gets a relative directory link at `.zcode/skills/<id>` and Claude Code at
`.claude/skills/<id>`. No Skill body or global configuration is rewritten. Add
`--host pi` and/or `--host opencode-omo` to retain those hosts' wrappers and OMO
grants. `skills-only` without hosts installs no host-specific files. Existing
targets remain unchanged; `--host` requires the neutral target.

For an existing project, explicitly set `target: skills-only` and
`hosts: [claude-code, zcode, antigravity]` in `veyrix.yml`, then preview and sync.
Keep all other manifest fields and each previous host whose wrappers or grants
should remain. Remove a link adapter from the list and sync to remove only its
owned links; canonical Skills stay selected. Adding Claude with the updated CLI
does not itself require changing a compatible existing source pin. Removing
`antigravity` does not disable its native discovery.

ZCode and Claude Code require directory-symlink support. Veyrix blocks unsupported
environments instead of silently copying or adopting existing files. Native
Windows/macOS/WSL2 and actual host loading are not certified by CLI tests. Claude
native frontmatter can affect permissions, hooks and dynamic commands at invocation;
review Skills before trusting them. Veyrix changes no Claude settings, MCPs or
CLAUDE.md. See [host adapters and runtime checks](docs/HOSTS.md).

## New Pi project (no OMO plugin required)

Pi discovers Skills under `.agents/skills/<id>/`. Veyrix can install curated
Skills plus Pi-native prompt templates without a Pi extension, subagent framework,
or any OpenCode/OMO configuration. Veyrix does **not** own user `AGENTS.md`,
Pi models, login, permissions or runtime behavior.

From a Git project root:

```sh
veyrix profiles
veyrix profile show react-vite
veyrix addons
veyrix init --target pi --profile react-vite --dry-run
veyrix init --target pi --profile react-vite
# In Pi, after starting or reloading the project:
/veyrix-sync
/veyrix-audit
```

If the installed Git source pin cannot be established, supply the reviewed full
commit with `--ref <FULL_VEYRIX_COMMIT>` to preview and apply. Pi templates live
under `.pi/prompts/`. Try `/veyrix-setup` for assisted selection. The CLI
remains the source of truth; slash prompts do not auto-approve destructive changes.

To convert a Veyrix-managed legacy project, change `veyrix.yml` to include
`target: pi` (JSON or YAML syntax), then run `veyrix sync --dry-run` and `veyrix sync`.
This removes only Veyrix-owned OpenCode commands and OMO grants. It does not
uninstall OpenCode, modify global settings, or remove other owners' files.
To revert later, remove `target` or set it to `opencode-omo`.
See [Pi target and migration](docs/PI.md).

## First legacy OpenCode + OMO project

Work at the Git project root. Inspect the available catalog before selecting a
profile or add-on:

```sh
veyrix profiles
veyrix profile show java-spring-maven
veyrix addons
```

When the CLI was installed from the same reviewed Git repository/commit, `init`
can reuse that immutable installed commit. For a Maven Spring project using MyBatis:

```sh
veyrix init --profile java-spring-maven --addon mybatis --dry-run
veyrix init --profile java-spring-maven --addon mybatis
```

If installed-source provenance is unavailable or the selected repository differs,
Veyrix fails with `PIN_REQUIRED`; provide the reviewed full SHA explicitly:

```sh
veyrix init --profile java-spring-maven --addon mybatis \
  --ref <FULL_VEYRIX_COMMIT> --dry-run
```

For Emil without Taste, select independent add-ons (requires a source pin with
these definitions). Keep the profile appropriate to the actual stack:

```sh
veyrix init --profile react-vite --addon emil-design-eng \
  --addon animate --addon review-animations --dry-run
```

For existing projects, replace unwanted bundles in `veyrix.yml` before an
explicit source update; do not edit managed Skill files or the lock/receipt.
See [independent design selection and safe migration](docs/DESIGN_SELECTION.md).

For the complete optional Taste/Emil craft bundle:

```sh
veyrix init --profile react-vite --addon frontend-craft --dry-run
```

Remove `--dry-run` only after reviewing the intended changes. No unrelated Skill
is selected. `java-spring` deliberately does not assume Maven; use the explicit
`java-spring-maven` profile or `maven` add-on. Kotlin/Swift coverage is currently
partial: known-problem concurrency snapshots are deferred, not silently replaced.

## Day-to-day

```sh
veyrix hosts                       # installed CLI adapters; no project/network needed
veyrix profiles                    # list profiles at the current/installed pin
veyrix profile show <PROFILE_ID>   # inspect one profile
veyrix addons                      # list add-ons and limitations
veyrix search <TERM>...            # find add-ons by ID, Skill IDs and descriptions
veyrix add <ADDON_ID>              # preview adding an add-on; --apply writes manifest + Skills
veyrix remove <ADDON_ID>           # preview removing an add-on; --apply deletes its owned files
veyrix outdated <PATH>... --ref <REF>  # compare several project pins with one ref; read-only
veyrix audit --instructions        # lint AGENTS.md/CLAUDE.md; no Veyrix state needed; read-only
veyrix doctor                      # cache-only static diagnostics; never repairs
veyrix sync --dry-run              # current manifest, existing commit
veyrix sync                        # materialize only planned owned changes
veyrix --offline sync              # same operation from a warm cache
veyrix audit                       # project read-only; may populate source cache
veyrix info                        # CLI version, source pin, selected IDs and limitations
veyrix update --ref <TAG_OR_SHA>   # preview only; does not change the project
veyrix update --ref <FULL_SHA> --apply
```

Apply requires a full SHA; named refs are supported only in previews. `sync`
never chooses a newer commit. Change add-ons with `add`/`remove` (CLI 0.6.0+; preview
first, `--apply` to write) or edit `veyrix.yml` and sync at the same pin. `add`/`remove`
refuse a hand-formatted `veyrix.yml` (`MANIFEST_FORMAT`) instead of rewriting your comments.
They never change the pin or the profile. Updating source and changing selection are
distinct actions. All of these accept `--global` for user-level Skills.

CLI results are JSON. Exit codes: `0` success/preview, `1` audit/doctor drift,
`2` blocked/error. `NOOP` means no project content changed, not that a host
loaded or used a Skill. `STATIC_MATCH` and doctor `HEALTHY` are static
configuration/disk results, not runtime or security certification.

## Files and ownership

| File | Owner |
| --- | --- |
| `veyrix.yml` | User's explicit desired profile/add-ons/source |
| `veyrix.lock.json` | Veyrix's resolved commit, IDs, source hashes and limitations |
| `.agents/veyrix/managed.json` | Veyrix file hashes, explicit link ownership and selected OMO grants |
| `.agents/skills/<id>/` | One complete selected Skill tree, shared by host adapters |
| `.claude/skills/<id>` | Owned relative directory symlink, only for explicit `claude-code` host |
| `.zcode/skills/<id>` | Owned relative directory symlink, only for explicit `zcode` host |
| `.pi/prompts/veyrix-{setup,sync,audit}.md` | Pi-native reusable prompts, only for Pi target/adapter |
| `.opencode/oh-my-opencode-slim.jsonc` | Shared file for OpenCode/OMO target/adapter; only owned `skills_add` grants change |
| `.opencode/commands/veyrix-{setup,sync,audit}.md` | Legacy OpenCode commands, only for OpenCode/OMO target/adapter |
| `AGENTS.md`, `CLAUDE.md`, application files, global host settings, MCPs, plugins, memory | User / existing tools; never rewritten by sync |

With `veyrix --global` (CLI 0.4.0+), the same rules apply to user-level Skills: state in
`~/.agents/veyrix/`, Skill trees in `~/.agents/skills/<id>`, and owned links in
`~/.claude/skills/<id>` or `~/.zcode/skills/<id>` only for explicit hosts. Projects keep the
Skills they need in their own pin. CLI 0.5.0+ can also render the global instruction baseline
plus your `~/.agents/AGENTS.local.md` overlay into owned per-host copies with
`--instruction-host`; it never writes `~/.claude/CLAUDE.md`. See [Global scope](docs/GLOBAL_SCOPE.md).
Veyrix 2 replaces these commands with `veyrix2 global` ([cli/README.md](cli/README.md#global-scope-v7)).

Existing `.json` OMO files, APM deployments, duplicate same-ID Skills and unknown
files are **not automatically migrated or adopted**. An explicit ownership
migration must happen first. Repeated setup must not "fix" this by deleting copies.
The CLI does not run imported scripts, install application dependencies or execute
Skills to test their existence. See [ownership and recovery](docs/ARCHITECTURE.md).

## Catalog and quality

There are **220 available/conditional Skill directories**. Twenty AI-product design
guides were [removed on 2026-11-28](docs/CATALOG.md#removed-skills-2026-11-28). The historical
95-entry migration inventory remains unchanged. Later additions retain source
records in `catalog/additions.json`. The [simplicity and architecture
add-ons](docs/PROFILES.md#simplicity-and-architecture), [Worpsense design
add-ons](docs/WORPSENSE_DESIGN_SKILLS.md), and [Superpowers
add-ons](docs/SUPERPOWERS_SKILLS.md) are opt-in.

There are **15 explicit profiles (14 project profiles and the intentionally empty
global `global-core`) and 224 optional add-ons**. Existing profiles
and add-ons keep their previous selections, except that `java-spring-maven` adds
the [`plain-code` pilot](docs/PLAIN_CODE_PILOT.md). Existing pins are unchanged
until an explicit update. The two newer profiles are
`frontend-web` and `react-native-expo`. Design selection includes 16 use-case
recipes and 67 separately selectable TypeUI styles; these are not an automatic
pipeline or always-loaded instructions.

Complete upstream trees and notices are preserved. Where names collide or need
host adaptation, an explicitly Veyrix-authored `SKILL.md` routes to the unchanged
`UPSTREAM_SKILL.md`; every original file has a recorded Git blob and tree identity.
No source body is rewritten to satisfy tests. Read the limitations of
conditional entries and accept only selected IDs. Acceptance does not authorize
runtime installation, network transfers, telemetry, or global changes.

For a new Pi landing-page project, using a reviewed full Veyrix source commit:

```sh
veyrix init --target pi --profile frontend-web --addon design-landing \
  --accept-limitations impeccable --ref <FULL_REVIEWED_VEYRIX_SHA> --dry-run
```

Impeccable engine/hooks/live-browser runtime remain external. Stitch, Superdesign,
UI Skills registry and gstack runtime setup also remain external. Vercel React
Native has MIT declaration evidence rather than a standalone upstream license
file; its entry is conditional.

- [Claude Code setup and CLI/project update distinction](docs/CLAUDE_CODE.md)
- [CLI review, improvements and validation boundaries](docs/REVIEW_2026_11.md)
- [Design suite, all 16 recipes, namespaces and runtime limits](docs/DESIGN_SKILLS.md)
- [Shared hosts, ownership and platform limits](docs/HOSTS.md)
- [Pi support, migration and limitations](docs/PI.md)
- [Profiles and add-ons](docs/PROFILES.md)
- [Node SaaS official skill snapshots and scope](docs/NODE_SAAS_SKILLS.md)
- [Android / Kotlin stack add-ons and reviewed exclusions](docs/ANDROID_KOTLIN_SKILLS.md)
- [Overlapping Skills, conflict warnings and TypeUI families](docs/SKILL_OVERLAP.md)
- [Essential UX](docs/UX.md)
- [Common quality layer](docs/QUALITY.md)
- [Global AGENTS baseline](docs/agents/GLOBAL_AGENTS.md)
- [Global Claude Code baseline](docs/agents/GLOBAL_CLAUDE.md)
- [Global scope for user-level Skills](docs/GLOBAL_SCOPE.md)
- [Project AGENTS authoring prompt](docs/agents/PROJECT_AGENTS_AUTHORING_PROMPT.md)
- [Catalog provenance and the writing / Diagram Design add-ons](docs/CATALOG.md#writing-and-diagram-add-ons)
- [Migration decisions and existing-project migration](docs/MIGRATION.md)
- [External tools stay external](docs/EXTERNAL_TOOLS.md)
- [Tests and unverified host behavior](docs/VALIDATION.md)
- [Implementation decisions and recovery checkpoint](docs/IMPLEMENTATION.md)

## Development

```sh
python3 -m pip install -e .
python3 tools/check_catalog.py
python3 -m unittest discover -s tests -v
```

The CLI tests use disposable local Git remotes and projects. They do not modify
user projects or certify Claude Code/ZCode/Antigravity/Pi/OpenCode/OMO runtime
behavior or output quality. CI additionally builds and installs the wheel in an
isolated virtual environment, then runs it outside the source checkout.

## Curated free Penpot and competitor-research Skills

Pinned Skills: `penpot-foundations`, `penpot-build-screen`, `penpot-anti-slop`
(Penpot AI Kit, CC BY 4.0), and `discover-competitive-analysis`
(product-on-purpose/pm-skills, Apache 2.0). Source trees, original licenses and
required shared references retain source-blob provenance. For editable screens,
select `--addon design-penpot` with explicit acceptance for the three Penpot
Skills. Select `--addon discover-competitive-analysis` independently for research.
Authenticated Penpot MCP and an active browser plugin are external prerequisites,
not installed by Veyrix. See [free design/research adoption](docs/FREE_DESIGN_RESEARCH_SKILLS.md).
