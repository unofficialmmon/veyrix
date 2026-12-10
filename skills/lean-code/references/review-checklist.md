# Review checklist

The order is correctness → security → load → tests → speed → bloat. Every line has to be read, tested and maintained,
so check bloat too. An item becomes a finding only with a concrete case.

## Correctness

- Wrong results, crashes, missed edge values (empty values, zero, the last item, rounding, time zones).
- Callers that the change broke.
- A fix that changes only one caller and leaves the shared function as it is.
- A fix in the wrong layer or one that treats only the symptom; handling that hides an invalid state.
- In an audit, also look for callers that do not match a return value, and for the same rule applied differently in two places.

## Security (basic checks)

- Injection, weak randomness, secrets in code or logs, missing validation of user input.
- Data loss: swallowed errors, wrong write order, missing transactions.
- Broken API, DB or authentication contracts.
- If an error looks swallowed, check the path to the global handler before you judge.
- If a trust boundary changed, write `security-review` under "넘길 곳" in the conclusion.

## Load

- Find the expected load in the README or deployment settings and judge against it. If there is none, state the assumption.
- Check-then-write races, every process repeating the same work, memory or lists that keep growing.
- A query per item (N+1), O(n²) on large inputs, per-process state that should be shared.

## Tests

- Risky new logic (branches, parsers, money, security, data writes, bug fixes) has no test that fails when it breaks.
- A test does not actually run the behavior it claims.
- Ask for one good test, not for coverage.
- Hand off proof that a fixed bug cannot recur to `regression-proof`.

## Speed

- Treat a large slowdown as a problem.
- Suggest small gains (repeated work inside a hot loop) as "있으면 좋은 것".

## Bloat

- Delete: dead code, unused options, flags and settings, speculative features.
- Reuse: a helper that already exists in the repository, two helpers that do the same job. Name the paths.
- Standard and platform: work that the standard library or the platform already does. A new dependency added for a few lines.
- yagni: an interface or abstraction with only one implementation, a factory with one product, config that nobody sets.
  Layers that the project's structure defines and response DTO + mapper do not belong here, even when they only forward.
- Merge: identical or near-identical code that must change together (default 2). Test code is excluded.
- Split: ask to split only a function or class that does several unrelated jobs, one job per unit. Do not suggest
  splitting by line count, or extracting helpers only to make functions shorter.
- Named constants: when there is no convention, report unnamed business numbers (default 4).

## Comments

- Check comments that the diff added or changed, and comments outside the diff that directly touch changed code, against [comments](comments.md).
  Look for comments that disagree with the code, change-history and chat-context comments, commented-out code and, when there is no convention,
  missing doc comments on new or changed public methods.

## Shortcuts and fix direction

- Do not report a shortcut that carries a `shortcut: <limit>, <when to change>` comment (older `ponytail:` comments count too). Report it
  if the expected load already exceeds that limit.
- Suggest the smallest fix direction. Prefer fixes that delete code.
- Do not suggest layers, frameworks or configuration that the problem does not need. The exception: when there is no convention, you may
  suggest the structure that the defaults table sets (the Service of default 5, the response DTO and mapper class of default 6, the global handler of default 8).
