# Behavioral evaluations (T2)

Static checks (`catalog/quality.json`) cannot show whether a Skill improves results. A T2
evaluation compares runs **with and without** the Skill. Required before a Skill becomes a
global default (`docs/GLOBAL_SCOPE_PLAN.md` §9.3); optional for isolated trials.

## Rules

- Change only one thing: the Skill is present (condition B) or absent (condition A).
  Same Veyrix pin, task text, fixture commit, host, model and settings.
- At least three scenarios per Skill. Run each scenario in each condition at least once per
  host/model pair; repeat when results disagree.
- Record whether the Skill was actually loaded in condition B, with the evidence (host log,
  transcript line or tool call). A run where it was not loaded stays in the table as `NOT_LOADED`.
- Judge with the scenario rubric before reading the other condition's result.
- Record cost and steps when the host reports them. A Skill that matches the baseline but costs
  much more is not an improvement.
- Results are `ACTUAL` only for the runs actually made. Do not extrapolate to other hosts or models.

## Files

```text
evals/skills/<skill-id>/scenarios.md   # scenarios, rubric and the result table
```

Each scenario states: the fixture (repository state), the exact task text, what a good run does,
the rubric (pass/fail per item) and the metrics to record.

## Result table

| Run | Scenario | Condition | Host / model | Loaded (evidence) | Rubric | Steps / cost | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | S1 | A | | n/a | | | |

## Status

| Skill | Scenarios | Runs | Result |
| --- | --- | --- | --- |
| `verification-before-completion` | [3](skills/verification-before-completion/scenarios.md) | 0 | NOT_RUN |
| `regression-proof` | [3](skills/regression-proof/scenarios.md) | 0 | NOT_RUN |

Round 1 needs 2 Skills × 3 scenarios × 2 conditions × 2 host/model pairs = 24 runs. Model calls
spend the user's account and need approval before they start.
