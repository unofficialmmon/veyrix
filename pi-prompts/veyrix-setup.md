---
description: Initialize Veyrix Skill selection for Pi at an explicit reviewed commit.
---
Use the installed `veyrix` CLI and an explicit profile. User request: $ARGUMENTS

From the Git project root, inspect `veyrix profiles`, `veyrix profile show <id>`,
and `veyrix addons`. Ask the user to choose the profile and optional add-ons.
Do not infer the stack or accept Skill limitations silently.

Preview: `veyrix init --target pi --profile <id> --dry-run`, with explicit
`--addon` choices. If installed Git provenance is unavailable, require the
reviewed `--ref <full commit SHA>`. Apply only at the reviewed full SHA.
Pi reads the selected project Skills in `.agents/skills/` and Veyrix prompts
in `.pi/prompts/`. No Pi extension or OMO/OpenCode configuration is required.

Do not edit global settings, credentials, AGENTS.md, application code,
unowned Skills, or execute untrusted catalog scripts. Report the preview,
changed files, and that live Pi Skill invocation remains unverified.
