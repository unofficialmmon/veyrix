# Veyrix 2 CLI (`veyrix2`)

TypeScript rewrite described in [docs/REDESIGN.md](../docs/REDESIGN.md). This folder is the **V1 engine**:
deploy, remove and re-sync Skills in a project without screens. Keyboard screens arrive in V2.
The Python v1 CLI (`veyrix`, `src/veyrix`) stays until projects are migrated.

## What the engine does

- Copies `<library>/skills/<id>/` byte for byte into `<project>/.agents/skills/<id>/`.
- Links each Skill for agents that do not read `.agents/skills`: Claude Code (`.claude/skills/<id>`) and
  ZCode (`.zcode/skills/<id>`). Link mode: `symlink` (macOS, Linux, WSL), `junction` (Windows default) or `copy`.
- Hides its files from Git with a block in `.git/info/exclude`, which Git never commits.
- Records what it wrote in `<project>/.veyrix/state.json` and changes nothing else. It writes only under
  `.agents/skills/`, `.claude/skills/`, `.zcode/skills/` and `.veyrix/`.
- Protection level: anything Veyrix did not write, or a file changed since Veyrix wrote it, is a conflict.
  `work` stops before writing; `personal` backs it up to `~/.veyrix/backups/` and overwrites.
- `undo` reverses the most recent apply when nothing changed since.

## Use

```sh
cd cli && npm ci --ignore-scripts && npm run build
node dist/src/cli.js apply --library .. --skill plain-code --agent claude,codex --project ~/work/order-api          # preview
node dist/src/cli.js apply --library .. --skill plain-code --agent claude,codex --project ~/work/order-api --yes    # apply
node dist/src/cli.js undo --project ~/work/order-api
node dist/src/cli.js detect
```

`--mode` defaults to `work` until the per-PC setup screen exists. Exit codes: `0` done or preview,
`2` input or state error (JSON with `code` and `next_action`), `3` blocked by the protection level.

## Test

```sh
npm test    # builds, then runs node:test against disposable Git projects and a fake HOME
```

Windows: the same compiled tests pass with native Windows Node (see the PR for the run). CI runs
Linux, macOS and Windows.
