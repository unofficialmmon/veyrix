---
description: Safely reconcile Veyrix-selected Skills for Pi at the current pin.
---
User request: $ARGUMENTS

At the current Git project root, run `veyrix sync --dry-run` and review
all proposed file changes and ownership conflicts. Apply `veyrix sync`
only to the approved current selection. Do not upgrade the source commit,
remove unowned files, rewrite AGENTS.md, or change global Pi settings.
If `veyrix.yml` targets OpenCode/OMO, do not silently change targets.
Report the actual changed files, limitations, and status.
A static match does not prove that Pi invoked a Skill.
