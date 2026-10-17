---
name: ui-craft-unhappy
description: "State-first design pass — inventories and implements all non-happy states (loading, empty, error, partial, conflict, offline) before the happy path, and refactors impossible boolean state to proper state machines. Use when starting a new screen, reviewing an existing one for edge-case gaps, or when the user says \"handle the error state\" / \"add loading states\" / \"what happens when data is missing\". Invoke when the user asks for unhappy on their UI, or mentions 'unhappy' alongside design / UI / frontend work."
metadata:
  author: unofficialmmon/veyrix
  source-kind: external-wrapped
---

# ui-craft-unhappy

This is a Veyrix-authored namespace/host adapter, not a rewritten upstream Skill.
Read [the preserved upstream entrypoint](UPSTREAM_SKILL.md) for the selected task.
Its original name is `unhappy`. All upstream file bytes remain unchanged.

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
