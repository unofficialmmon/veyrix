---
description: Audit Veyrix project selection and Pi-visible Skill files without modifying them.
---
User request: $ARGUMENTS

Run `veyrix audit` at the Git project root. Summarize the pinned
commit, explicit target, selected Skills, file ownership, duplicate
Skill-name collisions, and drift. For cache-only inspection use
`veyrix --offline audit`. Do not modify files, install packages,
run a repair, or treat a static match as Pi runtime verification.
