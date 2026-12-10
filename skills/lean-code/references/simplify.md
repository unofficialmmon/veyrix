# Simplify

Simplify only when explicitly asked. Keep behavior the same.
When you apply review findings, the items that keep behavior also follow these rules.

## Scope

- The code the user named; if none is named, recently changed code.
- Do no drive-by refactoring outside the scope. Do not mix simplification with adding features or fixing bugs.
- Do not change the existing structure and conventions. Follow the [owner's defaults](defaults.md) only when there is no convention.
- Use the defaults only to choose the form of a change. A simplification request alone is not a reason to add layers, types, a global handler
  or new comments to match the defaults. List such differences under "바꾸지 않은 것". When you apply a defaults finding that the user picked
  in a review, follow "Apply findings" in SKILL.md.
- For comments, only rewrite confusing comments, concisely. Add comments only when there is a request to fix comments.

## Before you start

- Check that these stay the same: inputs, outputs, side effects and their order, error behavior, edge values.
  If you are not sure, do not make the change.
- Before you delete or change code, understand why it exists: its responsibility, callers, callees, edge values and error paths, tests,
  `git blame`.
- Do not simplify in these cases: you do not understand the code yet; it is already clean; it is a performance-critical hot path (check
  hand-tuned loops first); the module will be rewritten soon.
- Do not make a change of form that the defaults table does not list (for example `for` ↔ `stream`). The same
  rule holds for review findings.
- If the target has no tests, first propose tests that pin the current inputs and outputs. Write them once approved.
  State that your confidence reaches only as far as those tests cover.
- If writing tests is refused, make only changes whose sameness you can confirm from the code alone (renaming locals,
  deleting unused imports and so on). Record verification as `STATIC`, and list the other candidates under "바꾸지 않은 것".

## What to change

| Signal | Direction of the change |
|---|---|
| Nesting of 3 or more levels | To guard clauses. Only when this fits the local style |
| Nested ternaries | To `if`, `switch` or a lookup table |
| Boolean flag arguments | To an options object or separate functions. Only for functions that are not exported. Public signatures only after approval |
| Repeated conditional expressions | To a named predicate |
| A function that does unrelated jobs | Split by job. Line count is not the criterion |
| The same 3 lines in two places | To a helper (default 2). Only when passing the difference as an argument keeps the behavior of both places the same. Test code is excluded |
| Confirmed dead code, a factory that makes factories, a strategy with only one strategy | Delete |
| Assertions of types that are already inferred, wrappers that add no value | Delete. Layers that the project's structure defines and response DTO + mapper are not wrappers |

## Traps

- Simplifying is not shortening. Prefer explicit code over abbreviations that need decoding.
- Do not create nested ternaries or dense one-liners. Unfolding a cryptic one-liner into named steps is also simplification.
- Do not inline a helper that gave a concept a name. The exception: a React custom hook used in only one place when there is no convention (default 7).
  Do not merge unrelated logic.
- Keep abstractions that hold a real domain boundary, a public contract, a test seam with two or more real adapters, a platform boundary or
  a security boundary.
- Do not add dependencies, abstractions, broad `try/catch`, logging, caches, retries or defensive branches that the existing behavior does not need.
  The exception: when you apply a defaults finding that the user picked.
- Delete an in-method catch that overlaps the global handler only when you have confirmed that the error response and logs stay the same.
- Merging a diverged duplicate pair into one is a bug fix, not a cleanup. Report it; do not fix it.
- Leftover debug output and toggles such as `if (true)` are code. Deleting them changes behavior. Only report them.
- Report behavior problems that you find while simplifying. Do not fix them.

## Names and public contracts

- Rename only local variables and helpers that are not exported. Use the domain terms already present in nearby code, tests, DB fields
  and UI labels.
- Do not change these without approval: exported or public names, signatures, serialized fields, string literals, regular expressions,
  test titles, assertions, fixtures, snapshots, storage keys, DB columns.
- When you rename, also search the places the type checker does not see (e2e tests, build scripts, sibling packages, string-based dynamic access).
- When you move or merge code, move the existing comments with it unless they are wrong.

## Progress and checks

- Change one thing at a time and run the tests each time. If they fail, revert only your own last change and think again.
- When you apply review findings, recheck each finding against the current code. Do not fix findings that were not picked.
- When done, check:
  - The existing tests pass without changes. If tests must change to pass, behavior changed.
  - The build has no new warnings, and lint and the formatter pass.
  - You did not delete or weaken error handling.
  - No dead code, such as unused imports, is left.
  - Before and after compared, the code is really easier to read and has no new pattern that is at odds with the codebase. Otherwise revert.
- Report in the simplify section of [output format](output-format.md). Do not commit.
