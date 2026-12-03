# Veyrix

A personal Skill library and per-project Skill deployment for coding agents: **Claude Code**, **Codex**,
**Pi**, **OpenCode**, **ZCode** and **Google Antigravity**, on Linux, macOS, Windows and WSL.

This repository is both the CLI (`veyrix2`, TypeScript, in [`cli/`](cli/README.md)) and the curated
library it deploys from: complete, pinned Skill snapshots with their licenses and provenance. Skill
deployment does not authorize a Harness task, install tools, change agent settings or write project
`AGENTS.md`/`CLAUDE.md`.

```text
library (this repository, one per user, synced across PCs)
  skills/<id>/  kits/  sources/  projects/<key>.json  global.json
        │
        ├─ project:  .agents/skills/<id>/        (Codex, Pi, OpenCode, ZCode, Antigravity read it)
        │            .claude/skills/<id> → link  (Claude Code)
        └─ global:   ~/.agents/skills/<id>/, ~/.claude/skills/<id>, rendered global instructions
```

`veyrix2 harness` runs the separate [task verifier](harness/README.md). Unlike `veyrix2 eval`, which evaluates a Skill with a model, `veyrix2 harness verify` runs one operator-reviewed project Gate. It neither deploys Skills nor approves a task.

## Install

Install **one prebuilt Veyrix package** with Node.js 22+ and npm. Use your usual user-owned npm prefix. No source checkout, TypeScript build, Docker, or separate recorder is needed. Git is used by Skill library workflows, not by session logging.

Once this candidate is pushed, sign in to GitHub, open the [release branch's CI runs](https://github.com/unofficialmmon/veyrix/actions/workflows/ci.yml?query=branch%3Arelease%2Fcli-alpha2), and select a successful push. Under **Artifacts**, download **`veyrix-cli-2.0.0-alpha.2.tgz`**. This is the complete Veyrix package, not the repository's **Code → Download ZIP**. CI artifacts expire; a branch push is not a GitHub Release. Install the `.tgz` **without extracting it**. For example, on macOS:

```sh
npm install --global --ignore-scripts "$HOME/Downloads/veyrix-cli-2.0.0-alpha.2.tgz"
veyrix2 --version  # 2.0.0-alpha.2
```

On **macOS/zsh** or Linux/Bash, opt into intervention history in a fresh terminal. Inspect `veyrix2 harness log shell --assist` before evaluating its output:

```sh
eval "$(veyrix2 harness log shell --assist)"
pi                              # or claude / codex (review Veyrix's hooks in /hooks once)
veyrix2 harness log review      # after exit: original request ID, rule, model tool, decision, observed reply status
veyrix2 harness log improvements # possible misses and your notes in this launch directory
```

Use `--assist --excerpts` instead **only if you want short request/reply text stored locally**. The legacy `shell` without `--assist` records launches, not interventions. See the [cross-host guide](cli/README.md#review-an-intervention-across-pi-codex-and-claude-code) for rule coverage, original sessions and feedback. No separate recorder.

For future terminals, add only the activation line to your own shell startup file if desired. Installation does not modify it. [Feedback, privacy and disconnection](cli/README.md#local-sessions-on-macos-and-linux). Only the **Gate verifier** requires Linux and Node 24.15.0.

### Build from source (maintainers)

To reproduce the integrated package on Linux with Node **24.15.0**, from the repository root:

```sh
npm --prefix harness ci --ignore-scripts
cd cli && npm ci --ignore-scripts && npm run build:integrated
npm pack --ignore-scripts            # veyrix-cli-<version>.tgz; does not install or publish
```

To try the tarball without replacing your current install, stay in `cli/` and use a temporary prefix on the supported Linux runtime:

```sh
prefix=$(mktemp -d)
npm install --global --prefix "$prefix" --ignore-scripts "./veyrix-cli-$(node -p 'require("./package.json").version').tgz"
"$prefix/bin/veyrix2" harness --help
```

For a release, use the `veyrix-cli-<version>.tgz` artifact from the **successful `push` CI run of the exact `main` commit** to be tagged. That run installs the same `.tgz` on Linux and macOS. Attach that file to the matching `v<package version>` GitHub Release without rebuilding it. CI itself has read-only repository permissions and does not publish a release. Do not publish this private npm package to a registry.

The tarball exposes only `veyrix2`. Replace `vh <args>` in external scripts with `veyrix2 harness <args>`. Do not rename Pi's `/vh` command, `vh_verify` tool, flags, or stored records. The Harness runtime restriction does not apply to ordinary `veyrix2` commands. For rollback, select the previous CLI prefix and standalone Harness build; keep the same evidence directory. Pending tasks are not resumed, and old readers do not support tasks created with the new v2 ownership profile. No automatic migration, release or uninstall is required.

The Python v1 CLI (`veyrix`) was removed on 2026-12-01. v1 projects and v1 global state move with
`veyrix2 migrate` and `veyrix2 global migrate`; see [docs/V2_MIGRATION.md](docs/V2_MIGRATION.md).

## Use

Run `veyrix2` in a project folder. The first run opens PC setup: which agents this PC uses, the protection
level (personal: back up and overwrite with undo; work: stop) and the library folder. Afterwards it opens
the project screen.

- **Project screen**: kits whose signals match the project's root manifest files are pre-checked with
  their evidence (for example `pom.xml: spring-boot`). Nothing is written until you confirm.
- **Find a Skill** (`s`): search IDs and descriptions, see each Skill's evaluation verdict and limits.
  `Tab` registers a new Skill from GitHub.
- **Team sharing** (`t`): writes `veyrix.json` and lets you commit `.agents/skills/` copies. Veyrix never
  commits a project.
- `veyrix2 status`, `veyrix2 apply`, `veyrix2 undo` and `veyrix2 --help` for scripting.

Keys, screens and exit codes: [cli/README.md](cli/README.md).

## Library

The library is this repository. Veyrix can manage its own clone (`~/.veyrix/repo`; selections are
committed and pushed on sync) or use a folder you manage (never committed). Add and update Skills with
`veyrix2 library add|outdated|update`; each addition is pinned to one commit, scanned and recorded in
`sources/<id>.json`. See [cli/README.md § Library](cli/README.md#library-v3).

## Global scope

`veyrix2 global` (or `g` on the project screen) deploys Skills and rendered global instructions under
your home folder. The selection is `global.json` in the library. See
[docs/GLOBAL_SCOPE.md](docs/GLOBAL_SCOPE.md).

## Evaluation

`veyrix2 eval <id> --yes` runs a Skill's cases in `evals/cases/` with `claude plugin eval`, with and
without the Skill, and records the verdict in `evals/results/summary.json` and `catalog/quality.json`.
It spends model calls. `veyrix2 scorecard` shows the static check, verdict, calls and size of each
selected Skill. Rules and results: [evals/README.md](evals/README.md), [docs/QUALITY.md](docs/QUALITY.md).

## Catalog

- `skills/<id>/`: complete Skill snapshots. Preserved bodies are never edited.
- `catalog/skills.json`, `catalog/additions.json`: files, hashes, provenance, licenses, status and
  limitations. `catalog/migration.json`: the ledger of the 95 IDs reviewed from agent-reference.
  `catalog/conflicts.json`: Skills that contradict each other ([docs/SKILL_OVERLAP.md](docs/SKILL_OVERLAP.md)).
  `catalog/quality.json`: static checks and recorded behavior verdicts. `catalog/instructions.json`:
  the hash of the global instruction template.
- `kits/`: Skill groups suggested by project signals. `sources/`: Veyrix 2 source records.

Catalog presence is not activation, and a static PASS is not proof of better output. Conditional Skills
carry limitations that the review screen prints before you apply.

## Documents

- Design: [docs/REDESIGN.md](docs/REDESIGN.md), [docs/STRATEGY.md](docs/STRATEGY.md),
  [docs/V2_V0.md](docs/V2_V0.md), [docs/V2_MIGRATION.md](docs/V2_MIGRATION.md)
- Catalog decisions: [docs/CATALOG.md](docs/CATALOG.md), [docs/MIGRATION.md](docs/MIGRATION.md),
  [docs/PROFILES.md](docs/PROFILES.md), [docs/SKILL_OVERLAP.md](docs/SKILL_OVERLAP.md),
  [docs/DESIGN_SKILLS.md](docs/DESIGN_SKILLS.md), [docs/NODE_SAAS_SKILLS.md](docs/NODE_SAAS_SKILLS.md),
  [docs/ANDROID_KOTLIN_SKILLS.md](docs/ANDROID_KOTLIN_SKILLS.md),
  [docs/SUPERPOWERS_SKILLS.md](docs/SUPERPOWERS_SKILLS.md),
  [docs/WORPSENSE_DESIGN_SKILLS.md](docs/WORPSENSE_DESIGN_SKILLS.md),
  [docs/FREE_DESIGN_RESEARCH_SKILLS.md](docs/FREE_DESIGN_RESEARCH_SKILLS.md),
  [docs/EXTERNAL_TOOLS.md](docs/EXTERNAL_TOOLS.md)
- Quality and evaluation: [docs/QUALITY.md](docs/QUALITY.md), [docs/PLAIN_CODE_PILOT.md](docs/PLAIN_CODE_PILOT.md),
  [evals/README.md](evals/README.md)
- Global scope research: [docs/GLOBAL_SCOPE_PLAN.md](docs/GLOBAL_SCOPE_PLAN.md),
  [docs/GLOBAL_SCOPE_P0.md](docs/GLOBAL_SCOPE_P0.md)
- Instruction guides: [docs/agents/](docs/agents/GLOBAL_AGENTS.md)

## Development

```sh
cd cli && npm ci --ignore-scripts && npm test   # Veyrix 2
python3 tools/check_catalog.py                  # catalog integrity (needs PyYAML)
python3 tools/check_catalog.py --write-quality  # regenerate catalog/quality.json after a Skill change
python3 -m unittest discover -s tests -v        # catalog tests
```

License: MIT for Veyrix-authored code and documents. Skills keep their own licenses; see [NOTICE](NOTICE).
