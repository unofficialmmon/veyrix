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
  for this project).
- **Find a Skill** searches IDs and descriptions and shows each Skill's evaluation verdict and `[제한]`
  for Skills with limitations; the review screen prints those limitations before you apply.

## Library (V3)

The library is the veyrix repository. In PC setup, choose one of:

- **Managed by Veyrix** (`~/.veyrix/repo`, cloned from the address you type). Changing a project's
  selection commits only that `projects/<key>.json` file locally; `y` on the project screen or
  `veyrix2 sync` fetches, fast-forwards and pushes. If both sides have new commits, Veyrix stops and asks
  you to resolve it with Git.
- **A folder you manage** (for example a development checkout). Veyrix writes selections there but never
  commits or pushes.

```sh
veyrix2 library add https://github.com/owner/repo/tree/main/skills/name   # preview: source, commit, license, abilities, findings
veyrix2 library add owner/repo/skills/name@v1.2.0 --yes                     # add (pinned to the exact commit)
veyrix2 library outdated                                                    # compare each added Skill with its source
veyrix2 library update name --yes                                           # re-download, rescan, replace
veyrix2 sync --yes                                                          # update the library, apply this project's saved selection
```

Adding a Skill downloads one commit, scans it and records `sources/<id>.json` (repository, ref, commit,
path, license, file hashes). Files are stored without execute bits. A repository-root license is copied
as `LICENSE.source.txt`. The scan reports abilities (`scripts`, `network`, `native-frontmatter`,
`binary`) and stops on hidden or direction-changing characters, download-and-run (`curl … | sh`),
decode-and-run and destructive commands. A stopping finding needs an explicit `--allow <code>`; there is
no general override. Passing the scan does not prove a Skill is safe.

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
