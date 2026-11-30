# Veyrix 2 CLI (`veyrix2`)

TypeScript rewrite described in [docs/REDESIGN.md](../docs/REDESIGN.md). The Python v1 CLI (`veyrix`,
`src/veyrix`) stays until projects are migrated.

## Screens (V2)

Run in a terminal:

```sh
veyrix2          # first run: PC setup (agents, protection level, library); afterwards: the project screen
veyrix2 setup    # open PC setup again
veyrix2 status   # print the same facts as text (also what `veyrix2` prints outside a terminal)
```

Keys: `↑↓` move, `Space` on/off, `Enter` next / review and apply, `Esc` back, `s` find a Skill,
`a` agents for this project, `k` all kits, `x` leave out conflicting Skills (work PC), `z` undo, `q` quit.

- **PC setup** (`~/.veyrix/machine.json`, never synced): which of the six agents this PC uses, the
  protection level (personal: back up and overwrite; work: stop), and the library folder.
- **Project screen**: the project is identified by its Git remote (`github.com/owner/repo`), so every PC
  finds the same selection. On a first visit, kits whose signals match are pre-checked with their
  evidence, e.g. `pom.xml: spring-boot`. Nothing is written until you confirm.
- **Kits** live in the library's `kits/<id>.json`: a list of Skills plus `match` rules
  (`{"file": ["pom.xml"], "contains": "spring-boot"}`; any rule matches). Only files at the project root
  are read; project code is never run. The initial kits mirror the v1 profiles and add-ons.
- **Selections** are saved in the library's `projects/<key>.json` (kits, added Skills, agents turned off
  for this project). Committing and pushing the library is V3.
- **Find a Skill** searches IDs and descriptions and shows each Skill's evaluation verdict and `[제한]`
  for Skills with limitations; the review screen prints those limitations before you apply.

## Engine (V1)

- Copies `<library>/skills/<id>/` byte for byte into `<project>/.agents/skills/<id>/`.
- Links each Skill for agents that do not read `.agents/skills`: Claude Code (`.claude/skills/<id>`) and
  ZCode (`.zcode/skills/<id>`). Link mode: `symlink` (macOS, Linux, WSL), `junction` (Windows default) or `copy`.
- Hides its files from Git with a block in `.git/info/exclude`, which Git never commits.
- Records what it wrote in `<project>/.veyrix/state.json` and writes only under `.agents/skills/`,
  `.claude/skills/`, `.zcode/skills/` and `.veyrix/`.
- Protection level: anything Veyrix did not write, or a file changed since Veyrix wrote it, is a conflict.
  `work` stops before writing; `personal` backs it up to `~/.veyrix/backups/` and overwrites.
- `undo` reverses the most recent apply when nothing changed since.

Scripting commands (no screens): `veyrix2 apply`, `veyrix2 undo`, `veyrix2 detect` — see `veyrix2 --help`.
Exit codes: `0` done or preview, `2` input or state error (JSON with `code` and `next_action`),
`3` blocked by the protection level.

## Test

```sh
cd cli && npm ci --ignore-scripts && npm test
```

Tests drive the screens with `ink-testing-library` and check the files they produce in disposable Git
projects with a fake HOME. CI runs Linux, macOS and Windows.
