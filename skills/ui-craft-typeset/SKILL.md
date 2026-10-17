---
name: ui-craft-typeset
description: "Typography pass covering font choice, modular scale, tracking, leading, weight hierarchy, and micro-typography details. Use when fonts feel generic (default Inter with no reason), the scale is ad hoc, hierarchy is flat, or the user says \"fix the typography\" / \"the text doesn't feel right\". Invoke when the user asks for typeset on their UI, or mentions 'typeset' alongside design / UI / frontend work."
metadata:
  author: unofficialmmon/veyrix
  source-kind: external-wrapped
---

# ui-craft-typeset

This is a Veyrix-authored namespace/host adapter, not a rewritten upstream Skill.
Read [the preserved upstream entrypoint](UPSTREAM_SKILL.md) for the selected task.
Its original name is `typeset`. All upstream file bytes remain unchanged.

## Scope and authority

Follow the user's approved task, project AGENTS, design tokens, and accessibility constraints.
Catalog selection grants no execution, installation, upload, telemetry, commit, or shipping authority.
Do not run quoted setup/bootstrap commands or change global settings as a side effect of loading this Skill.
An upstream tool declaration does not grant that tool in Pi or legacy OpenCode/OMO.
When a required external tool is absent, report that step as blocked or NOT_RUN; never claim substitute runtime evidence.
Use an upstream-documented guidance-only fallback only when it exists.

For shared `references/` links, use this directory for the core Skill and the selected sibling `ui-craft/references/` for command lenses. Resolve upstream UI Craft `/animate`, `/audit`, and other command lookups to `ui-craft-<command>`; never substitute Emil `animate`. Plugin hooks, CLI gates, and review agents are not installed by this adapter.

## Snapshot limitations

- The source includes plugin/CLI/review-agent/MCP references. Veyrix preserves guidance only, not that runtime or its quality-gate evidence. Generic upstream command names are namespaced as ui-craft-<command>; they do not replace Emil animate or other owners. Shared references for command lenses resolve under the selected ui-craft/references directory.
