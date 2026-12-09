---
name: veyrix-fit
description: Audit how Veyrix is set up in the current project and report which library Skills fit it, by category (UI design, documents, removing AI tells from prose, project development), including whether the Skills reach Claude Code. Read-only; nothing is applied. Use only when the user asks for a Veyrix skill review, with `recheck` after a contract, stack or library change.
disable-model-invocation: true
---

# Veyrix fit report

Produce one report: how Veyrix is set up in this project, and which Skills from the user's
Veyrix library fit it. The user decides; you change nothing.

## Arguments

- none or `init`: full review.
- `recheck`: review only what changed since the project's selection was last saved (step 5).
- Any other words replace the default categories, e.g. `recheck ui docs` or `init testing`.

Default categories:

1. **UI design**: visual direction, review, polish, motion, accessibility.
2. **Documents**: READMEs, specs, contracts, diagrams, slides.
3. **AI tells in prose**: rewriting text that reads machine-written (not code cleanup).
4. **Project development**: the stack, testing, review, security, architecture.

## Hard rules

- Read only. Do not run `veyrix2 apply`, `sync`, `share`, `unshare`, `migrate`, `undo`, `global add`,
  `global remove`, `global sync`, `library add`, `library update` or `eval`. Do not edit files.
- Recommend only Skill IDs that exist in the library (`veyrix2 library list`). Never invent an ID.
  If a category has no fitting Skill, say so.
- Cite evidence for every recommendation: a file path, a manifest dependency or a quoted
  contract line. "Generally useful" is not evidence.
- Pick one Skill per role. Read the library's `docs/SKILL_OVERLAP.md` and `catalog/conflicts.json`;
  do not recommend two Skills that the overlap guide puts in the same role.
- Do not recommend a Skill already in the global selection (`veyrix2 global`); every project gets it.
- Write the report in the language the user writes in. Keep IDs, paths and commands verbatim.

## Steps

1. **Current state.** Run `veyrix2 status --json` in the project root. Record: `project.key`,
   `machine.library`, `machine.mode`, `saved` (kits, skills), `applied`, `suggested` (kits whose
   root-file signals match), `agents.wanted`, `agents.off`, `agents.applied`, `shared`, `next`.
   If `veyrix2` is missing or fails, stop and report the error.
2. **Claude Code connection.** Claude Code is connected when `claude` is in `agents.wanted` and
   `agents.applied`, and `.claude/skills/<id>` (a link, or a copy in `copy` link mode) exists for
   each applied Skill. Run `ls -la .claude/skills/` to check. Report a missing link, a link to a missing target,
   or `claude` in `agents.off` as a finding. Applying the saved selection is the fix.
3. **Global selection.** Run `veyrix2 global` and note the Skills every project already gets.
4. **Project profile.** Read the project's root manifests (`package.json`, `pom.xml`,
   `build.gradle*`, `pyproject.toml`, `pubspec.yaml`, ...), `AGENTS.md`/`CLAUDE.md`, and the contract
   or spec documents those files name. Note the stack, the UI surface (web, mobile, none), the
   documents the project maintains, and any rules that limit Skill choice.
5. **Recheck only.** Find what changed since the selection was saved:
   - Saved on: `git -C <library> log -1 --format=%cs -- projects/<key>.json`, where the file name is
     `project.key` with every `/` replaced by `__`. No file means the selection was never saved: run
     the full review instead.
   - Project changes since then: `git log --since=<date> --stat` in the project; read changed
     contract, spec, manifest and instruction files.
   - New library Skills since then: `git -C <library> log --since=<date> --format='%cs %s' -- skills sources kits`.
   - Unused Skills: `veyrix2 usage --days 30` (Claude Code transcripts on this PC only; zero calls
     is a hint, not proof).
   Report only additions, removals and changes, each tied to one of these findings.
6. **Candidates.** For each category, list the library Skills from `veyrix2 library list` whose
   description fits. Read the `SKILL.md` of each serious candidate under `<library>/skills/<id>/`
   before you recommend it. Note `[제한]` (limitations) from the list and anything the Skill would
   do that the project's rules forbid.
7. **Evidence of quality (optional).** `veyrix2 scorecard` shows the static check, evaluation
   verdict, calls and size of the project's selected Skills. Use it for the keep/remove decision.

## Report format

```
## Veyrix state
project key · mode · library · saved kits/skills · applied · Claude Code connection: OK / finding

## <Category>
| Skill | Status | Evidence | Overlap or limits |
|-------|--------|----------|-------------------|
| <id>  | selected / recommend / remove / hold | <path or quote> | <role, [제한], conflicts> |

## Summary
- Add: <ids>
- Remove: <ids>
- Keep: <ids>
- Not covered: <categories with no fitting Skill>
- To apply: open `veyrix2` in the project root, toggle the Skills, press Enter to review and apply.
```

Status values: `selected` (saved and applied), `recommend` (add), `remove` (saved but no longer
fits), `hold` (fits partly; say what would decide it).

End with one question: which of the proposed additions and removals to apply. Wait for the answer.
