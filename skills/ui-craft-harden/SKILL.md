---
name: ui-craft-harden
description: "Production-readiness pass — audits and implements the full non-happy-path matrix: loading skeletons, empty states, error messages, partial data, i18n, offline, permissions, and first-run guidance. Use when preparing a surface for production or when the user says \"it crashes on empty data\" / \"there's no loading state\" / \"harden this\". Invoke when the user asks for harden on their UI, or mentions 'harden' alongside design / UI / frontend work."
metadata:
  author: unofficialmmon/veyrix
  source-kind: external-wrapped
---

# ui-craft-harden

This is a Veyrix-authored namespace/host adapter, not a rewritten upstream Skill.
Read [the preserved upstream entrypoint](UPSTREAM_SKILL.md) for the selected task.
Its original name is `harden`. All upstream file bytes remain unchanged.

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
