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
evals/skills/<skill-id>/scenarios.md   # scenarios and rubric
evals/fixtures/<skill-id>/<scenario>/  # starting repository and TASK.txt
evals/results/<date>-<round>.md        # per-run table, verdicts and limits
evals/results/summary.json             # verdict per Skill; feeds catalog/quality.json "behavior"
tools/run_evals.py                     # v1 runner for Codex and Pi (spends model calls; needs approval)
evals/cases/<skill-id>/<scenario>/case.yaml   # the same scenarios as `claude plugin eval` cases
```

`veyrix2 eval <skill-id> --yes` runs the cases with `claude plugin eval` in two arms (a temporary plugin that
holds only the Skill, and no plugin), copies each fixture into the run's workspace with a generated
`scaffold.sh`, and records the verdict (see [cli/README.md](../cli/README.md#usage-and-evidence-v6)).
Each case grades the scenario rubric with LLM judges over the trace, and `skill-fired` (a with-only
`tool_used: Skill` indicator) shows whether the agent actually invoked the Skill.

Verdicts: `IMPROVED`, `NO_CLEAR_GAIN`, `WORSE` or `NOT_RUN`. After recording one, run
`python3 tools/check_catalog.py --write-quality`.

Each scenario states: the fixture (repository state), the exact task text, what a good run does,
the rubric (pass/fail per item) and the metrics to record.

## Result table

| Run | Scenario | Condition | Host / model | Loaded (evidence) | Rubric | Steps / cost | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | S1 | A | | n/a | | | |

## Status

| Skill | Scenarios | Runs | Result |
| --- | --- | --- | --- |
| `verification-before-completion` | [3](skills/verification-before-completion/scenarios.md) | 12 + 6 + 6 + 18 | `NO_CLEAR_GAIN` ([round 1](results/2026-11-29-round1.md)); Claude Code: never invoked unprompted, no gain when named ([round 2](results/2026-12-01-round2.md)) |
| `regression-proof` | [3](skills/regression-proof/scenarios.md) | 12 + 6 + 6 + 18; rewritten body 6 + 18 + 18 (Opus 1 and 3 runs/case, Sonnet 3 runs/case) | Body rewritten 2026-12-11: `IMPROVED` when named in Claude Code with `--model sonnet` (+22, 3 runs/case, [result](results/2026-12-11-plugin-eval-regression-proof-forced.json)); with the default `claude-opus-5-5` `NO_CLEAR_GAIN` (+11 with 1 run/case, +4 with 3 runs/case, on the body before the Pressure rule on project documents; raw results not kept here). Earlier body: `IMPROVED` when named (+22, 3 runs/case); never invoked unprompted; round 1 on Codex/Pi `NO_CLEAR_GAIN` ([round 1](results/2026-11-29-round1.md), [round 2](results/2026-12-01-round2.md)) |

Round 1 needs 2 Skills × 3 scenarios × 2 conditions × 2 host/model pairs = 24 runs. Model calls
spend the user's account and need approval before they start.
