---
name: gstack-design-review
description: "Designer's eye QA: finds visual inconsistency, spacing issues, hierarchy problems, AI slop patterns, and slow interactions — then fixes them. (gstack)"
metadata:
  author: unofficialmmon/veyrix
  source-kind: external-wrapped
---

# gstack-design-review

This is a Veyrix-authored namespace/host adapter, not a rewritten upstream Skill.
Read [the preserved upstream entrypoint](UPSTREAM_SKILL.md) for the selected task.
Its original name is `design-review`. All upstream file bytes remain unchanged.

## Scope and authority

Follow the user's approved task, project AGENTS, design tokens, and accessibility constraints.
Catalog selection grants no execution, installation, upload, telemetry, commit, or shipping authority.
Do not run quoted setup/bootstrap commands or change global settings as a side effect of loading this Skill.
An upstream tool declaration does not grant that tool in Pi or legacy OpenCode/OMO.
When a required external tool is absent, report that step as blocked or NOT_RUN; never claim substitute runtime evidence.
Use an upstream-documented guidance-only fallback only when it exists.


## Snapshot limitations

- This is a complete design-skill snapshot, not the gstack harness. Its preamble, browse binary, shared runtime paths, telemetry/onboarding, and native host tools are external. Do not execute bootstrap, setup, commits, telemetry, or shipping commands merely because the upstream text includes them. Runtime-dependent steps are blocked until separately reviewed prerequisites exist.
