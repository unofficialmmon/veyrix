# Common quality layer

`lean-code`, `architecture`, `regression-proof` and `security-review` form the quality layer.
They are explicit selections, not a workflow engine; the global set (`global.json`) holds them,
and no kit selects them.

| Scope | Where |
| --- | --- |
| Code review, repository audit, simplification, comments | lean-code |
| Module and repository boundaries, shared modules, out-of-scope consumers, policy drift | architecture |
| Test evidence for bug fixes and new behavior | regression-proof |
| Changed trust boundaries | security-review |
| Completion verification | global instructions, "Verification and reporting" |

Choose only the relevant Skill. A small local correction does not trigger a
mandatory full audit. Read-only review does not authorize fixing, installing,
probing production, or changing permissions. Impact discovery does not expand
approved scope. Architecture checks use the project's actual authority first; where a
project has no convention, the owner's default layering in the global instructions applies.
`engineering-quality` left the global set on 2026-12-10 and stays in the library.

## Static Skill checks and evaluations

`catalog/quality.json` records a static (T1) result for every Skill: `PASS` or `WARN` with the
broken criteria. The criteria come from the Agent Skills specification and Anthropic's Skill
authoring guidance: name rules, description length, body length (500 lines, about 5000 tokens),
links that leave the Skill, missing or chained references, and backslash paths.
`tools/check_catalog.py --write-quality` regenerates the file; the normal check fails when it is
stale. Preserved Skill bodies are reported, never edited. `veyrix2 scorecard` shows the result
for each selected Skill.

A static `PASS` says nothing about whether a Skill improves results. Behavioral (T2) evaluations
compare runs with and without the Skill; the format and round-1 scenarios are in
[evals/](../evals/README.md). `behavior` stays `NOT_RUN` until a verdict is recorded in
`evals/results/summary.json`. Round 1 (2026-11-29) found `NO_CLEAR_GAIN` for
`verification-before-completion` and `regression-proof`. `veyrix2 eval` records later rounds.
`regression-proof` was rewritten on 2026-12-11; its round-1 result and the `IMPROVED` of 2026-12-01 belong to
the earlier body. The rewritten body's forced evaluation with `--model sonnet` is `IMPROVED` (+22 points, three
runs per case, bug-fix scenarios only, before the last wording fixes); with the default `claude-opus-5-5`, on an earlier body, it was
`NO_CLEAR_GAIN` (+4 points).

## Ownership

Each agent owns Skill loading and permissions. Project `AGENTS.md` and repository contracts define local policy;
Veyrix supplies reusable technical/quality guidance. Global and project AGENTS
remain user/project-owned. Optional templates in `docs/agents/` are documents,
not CLI-managed outputs.

Do not access a denied Skill by reading its files through another tool. Missing
Skills/tools and unknown runtime state remain explicit limitations, not reasons
to install companions or bypass host rules.

## Evidence

Use `ACTUAL_PASS`, `ACTUAL_FAIL`, `STATIC`, `NOT_RUN` and `BLOCKED` per
material claim. Regression evidence is strong only when the original failure and
fixed pass were observed for the intended defect and adjacent checks passed.
Never reset or revert a user's working tree to manufacture red/green evidence.
Security review is likewise scoped evidence, not blanket certification.

## Adoption and removal

Select the three Skills in `veyrix2` for a project (or globally). Turning them off
removes only Veyrix-owned copies and links. No custom agent or global installation
is introduced.

## Derivation and limits

The new content is a bounded rewrite inspired by
`unofficialmmon/agent-reference@2053b47cd291db5d00d7c9df9932764aca7b3859`:
`global/ENGINEERING.md`, `prompts/CHANGE_AUDIT.md`, evidence concepts from
`verification-before-completion`, and trust-boundary questions from
`security-and-hardening`. These are conceptual inputs, not reactivated workflow
bundles. The historical migration decisions remain unchanged.

Catalog tests cover metadata and hashes; `cli/` tests cover deployment and protection.
Delegation and comparative model output beyond the recorded evaluations remain NOT_RUN.
