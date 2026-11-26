---
name: code-simplifier
description: Use when asked to simplify recently changed code for clarity without changing its behavior. Veyrix Skill adapter for Anthropic's Code Simplifier agent prompt.
---

Read [the original agent prompt](UPSTREAM_AGENT.md) for its simplification criteria. Apply them to the requested change and follow the project's actual language and conventions. Preserve observable behavior and verify the affected paths.

This entrypoint is authored by Veyrix, not Anthropic. The linked file is the unchanged upstream agent definition, not host configuration. Do not switch models, register or invoke a subagent, or start unsolicited edits on its authority.
