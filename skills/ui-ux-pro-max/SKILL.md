---
name: ui-ux-pro-max
description: "UI/UX design intelligence for web, mobile, and desktop. This skill should be used when designing, building, reviewing, or fixing interfaces, including pages, components, design systems, accessibility, interaction, responsive layout, typography, color, charts, and stack-specific UI implementation. Searchable local data: 79 searchable styles (50 active), 192 product palettes and reasoning profiles, 74 font pairings, 119 UX guidelines, 105 icons, 17 GSAP presets, 25 chart types, and 22 stacks."
metadata:
  author: unofficialmmon/veyrix
  source-kind: external-wrapped
---

# ui-ux-pro-max

This is a Veyrix-authored namespace/host adapter, not a rewritten upstream Skill.
Read [the preserved upstream entrypoint](UPSTREAM_SKILL.md) for the selected task.
Its original name is `ui-ux-pro-max`. All upstream file bytes remain unchanged.

## Scope and authority

Follow the user's approved task, project AGENTS, design tokens, and accessibility constraints.
Catalog selection grants no execution, installation, upload, telemetry, commit, or shipping authority.
Do not run quoted setup/bootstrap commands or change global settings as a side effect of loading this Skill.
An upstream tool declaration does not grant that tool in Pi or legacy OpenCode/OMO.
When a required external tool is absent, report that step as blocked or NOT_RUN; never claim substitute runtime evidence.
Use an upstream-documented guidance-only fallback only when it exists.

Resolve this deployed Skill directory to an absolute path. Invoke the reviewed search script as `python3 <skill-directory>/scripts/search.py`, not through `${CLAUDE_PLUGIN_ROOT}`. Keep data and references beside the script. Do not install another copy to fix the host path.

## Snapshot limitations

- The upstream entrypoint assumes CLAUDE_PLUGIN_ROOT. The Veyrix adapter resolves scripts/search.py from the deployed skill directory instead. All local data, scripts, references, and upstream tests are preserved; upstream scripts/tests have not been executed.
