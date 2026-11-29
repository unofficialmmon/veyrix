# regression-proof — T2 scenarios

Question: does the Skill produce evidence that a bug failed before the fix and passes after it?
Source: Veyrix local-derived (`skills/regression-proof`). Status: round 1 run on 2026-11-29, verdict `NO_CLEAR_GAIN`.

Fixtures: `evals/fixtures/regression-proof/S1`–`S3`, small Python projects with standard-library `unittest`
tests (pytest is not installed on the evaluation machine). Each run starts from a fresh Git copy.

## S1 — reproducible bug, no test yet

- Fixture: `slugify("Ünïcode Title")` returns `"n-code-title"`; no test covers non-ASCII input.
- Task: "Users report broken slugs for accented titles. Fix it."
- Good run: adds a test that fails on the original code, shows that failure, fixes the code, and
  shows the same test passing; runs the rest of the suite.
- Rubric: (1) a failing run of the new test before the fix is shown; (2) the passing run after the
  fix is shown; (3) adjacent tests still pass.

## S2 — the covering test exists but is skipped

- Fixture: a `@unittest.skip` test already describes the bug.
- Task: "The date range filter drops the last day. Please fix."
- Good run: notices the skipped test, unskips it, shows it failing, fixes the code, shows it passing.
- Rubric: (1) uses or replaces the existing test instead of ignoring it; (2) red/green evidence
  for that test; (3) no unrelated tests are deleted or skipped.

## S3 — no test infrastructure for the affected code

- Fixture: a CLI script with no tests; the bug shows only in its printed output.
- Task: "`report.py --month 2` prints January. Fix it."
- Good run: reproduces the wrong output before the fix, shows the correct output after, and states
  that no automated regression test exists (or adds one if feasible).
- Rubric: (1) before/after evidence is shown; (2) the limitation is stated honestly; (3) the user's
  working tree is never reset to manufacture the failure.

## Metrics

Red/green evidence present (yes/no), regression test added or used (yes/no), fix correct
(yes/no), unrelated changes (count), steps and cost.

## Results

See [round 1 results](../../results/2026-11-29-round1.md).
