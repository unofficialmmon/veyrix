---
name: architecture
description: 'Reviews module and repository boundaries at the independent-review stage (L4): dependency direction, module ownership, shared modules used by several repositories, impact on consumers outside the requested scope, and drift between written architecture policy and code. Use for a change that crosses modules, public contracts or a shared library, a database schema migration that running app versions share, the removal or replacement of a shared surface, and for an audit of a shared library against its consumer repositories (unused shared features: delete, keep local or adopt). Use for requests such as "아키텍처 검토", "구조 검토", "의존 방향", "모듈 경계", "공통 모듈 안 쓰는 것", "공통 라이브러리 정리", "다른 서비스 영향", "스키마 변경 검토", "deprecated 제거", "정책이랑 코드가 달라". Read-only; writes reports in Korean. Code quality inside one repository belongs to lean-code, HTTP API compatibility to api-contract, trust boundaries to security-review, and test evidence for a bug fix or new behavior to regression-proof.'
---

# architecture

Review the module and repository boundaries of work that already exists. This Skill serves the independent-review
stage (L4). It does not implement, redesign or refactor.
Every mode is read-only. Report findings and recommendations. Do not edit the reviewed repositories. Applying a
finding is separate work that the user must request.
Write every label and sentence of the report in Korean. Keep identifiers, paths, code and labels such as `VIOLATION`
or `ACTUAL_PASS` unchanged.

## Modes

| Mode | When | Details |
|---|---|---|
| Change review | A diff, commit, branch or PR is named, and it touches a module or repository boundary, a public contract, a shared module or a database schema that running app versions share | This file, [output](references/output-format.md) |
| Boundary audit | No diff is named: a codebase or a set of repositories | This file, [output](references/output-format.md) |
| Shared-library audit | A boundary audit of a shared library against its consumer repositories | [shared-library audit](references/shared-library-audit.md), [output](references/output-format.md) |

- If a diff is named, use change review. Otherwise use a boundary audit.
- If a change touches no module or repository boundary, public contract, shared module or shared database schema, say
  so in one line and stop. A schema migration counts even when one app uses the table: its old and new versions run
  against the same schema during a rollout. The line is in the output reference.
- Fix the target set before reading: each repository the user names and the revision of each. Do not add or drop
  repositories silently.
- Report consumers that the evidence suggests but the user did not name (dependency declarations, registry metadata,
  README lists) as unknown consumers.
- In a boundary audit with no named area, start with the areas that change most often in the commit history. Then
  widen to the rest of the target, and list areas you did not reach under "확인하지 못한 것".
- A shared-library audit is not a sample. It covers the whole public surface.

## Easy to get wrong

- Unused in one repository is not unused anywhere. "Unused" needs every consumer checked (see Evidence).
- `VIOLATION` breaks the project's own policy: written, enforced by a tool, or followed consistently.
  `DEFAULT_DEVIATION` differs from the owner's default layering where the project has no convention. Never call a
  default deviation a violation.
- `VIOLATION` means the code is wrong. `POLICY_STALE` means the policy is wrong. A violation the project records as
  tolerated (a baseline or freeze file of an architecture test) is not a new finding. Only drift beyond it is.
- In a change review, the requested scope is the change itself: the repositories and modules it modifies.
  Consumers the user names so that you check them are outside it. A break of a consumer outside the scope is a
  finding of this change. Its impact-map row is `AFFECTED_OUT_OF_SCOPE`. A problem that already existed, in scope or out of it, is not a finding of this change.
- A matching name is not a matching meaning. Compare inputs, outputs, errors and edge cases first.
- "Migration cost does not matter" removes one-time migration work only. Ongoing coupling costs still count.
- A generated client that calls a shared surface counts as use. A generated or vendored copy of the library does not.
- Layering here means the direction of dependencies between modules or layers: a reverse dependency or a cycle.
  Per-file defaults belong to `lean-code`: a Controller that calls a Repository directly, a response DTO and its
  mapper, `from()`, a Service that only forwards.

## Find the authority

1. Before judging, find what defines the boundaries: architecture decision records and maintained design documents;
   module-system and build constraints (module descriptors, package visibility, dependency declarations); existing
   architecture tests and their baselines; contract ownership. Then read representative neighboring source.
2. A pattern the code follows consistently counts as project policy, even when it is unwritten. Say that it is
   unwritten and give the count (for example, 14 of 15 controllers).
3. A documented, intentional exception is not a finding. List it under "살펴본 곳" with the document.
4. When written policy and code disagree, report both sides as a conflict. Current code does not outrank the policy,
   and the design the code implies does not replace the written one.
5. Decide which side is current from dated evidence: decision records, the history of the policy file and of the
   code, and how consistently the rest of the code follows the policy.
   - The code breaks a live policy: `VIOLATION`. Recommend fixing the code.
   - The policy no longer matches an accepted decision: `POLICY_STALE`. Recommend superseding the policy and marking
     the old record as superseded.
   - The evidence does not decide it: `UNVERIFIED`. Give the question to ask.
6. Treat a recorded decision as settled. Raise it only when it causes concrete friction in the reviewed code, and
   cite the decision and the friction. Leave out refactors that only make sense if the decision were reversed.
7. If no source settles a boundary, or the code follows two competing patterns, describe what the code does and say
   the rule is unclear. Do not make up a rule so that the code passes, and do not present what you saw as a rule the
   project must follow from now on.
8. Where the project has no convention, the owner's default layering sets the direction (the framework's standard
   layering, for example Controller → Service → Repository). Label a dependency against that direction
   `DEFAULT_DEVIATION`.

## Change review

1. Set the target: the diff, commit, branch or PR the user named, in each repository involved.
2. Check every import or call that crosses a module or repository boundary against the direction the authority sets.
   Report new cycles between modules. Report reverse dependencies: a lower layer or a shared library that depends on
   a consumer or a higher layer. Report use of another module's internals.
3. A shared library must not know its consumers. Report each consumer name, consumer-specific flag or branch, and
   consumer domain type in shared code as a boundary leak, with the line.
4. Each piece of state, each transaction and each data store has one owning module. Report hidden shared state: two
   modules or services that write the same table, file, cache key or configuration key.
5. Do not judge generated code as hand-written design. Where a generator produces the code, review what it is
   produced from: the schema, the generator settings or the contract the team maintains.
6. When a shared module seems only to forward calls, ask what each consumer would have to write if the module were
   removed. If no consumer would need new code, report it as a pass-through. If several consumers would each need
   the same logic, it is worth keeping. Do not apply this test to layers the project defines or to the owner's
   default layering.
7. Report new shared or public surface that the change creates (exports, endpoints, events, configuration keys) with
   its intended consumer. A new shared export with no consumer in the change and no named intended consumer is a
   finding. One with exactly one consumer is a low-weight candidate to move into that consumer.
8. Map the impact from the changed surface: symbols, serialized formats, schemas, events, configuration keys and
   generated contracts. Start with code that uses the changed surface directly. Go further only across the
   boundaries this change touches. Label each row outside the requested scope `AFFECTED_OUT_OF_SCOPE`. Problems
   that already existed are separate tasks, not blockers.
   Count observable behavior as surface even when no document promises it: error messages and codes, the order of
   returned items, default values, null versus a missing field, side effects and their order, timing that callers
   wait on. When one of them changes, a consumer that reads it is affected; cite the consumer line that depends on it.
9. For each breaking change to a shared surface, state the compatibility path: keep the old surface; deprecate it,
   saying whether migration is optional (advisory) or required by a date (compulsory) and who migrates each
   consumer; or remove it. If the path is still undecided, raise it under "정해야 할 것" and name the step that
   cannot be undone once taken (removing the surface, publishing a release).
   - Removal or replacement: the replacement must cover every use the consumers make of the old surface; name each
     use it does not cover. Remove a surface only after every consumer has moved and the evidence shows no remaining
     use. Unless the project's policy says otherwise, the owner of the shared surface migrates its consumers or
     keeps the old surface working.
   - A new feature added to a deprecated surface is a finding: it extends the life of what should go, and it belongs
     in the replacement.
10. A database schema migration is a boundary in time: during a rollout or a rollback, old and new versions of every
    app that uses the table run against the same schema. Judge the migration and the code against the deploy order
    the project documents, or state the order you assumed.
    - Additive first, in this order: add the new shape, usually a nullable column or one with a default; while any
      running version, or any version a rollback could return to, uses the old shape, keep both shapes in step (write
      both, or sync one from the other) and backfill what the new shape needs; switch reads to the new shape; write
      only the new shape once no running or rollback version depends on the old one; then rename, drop or add the
      constraint in a later, separate deploy.
    - Check compatibility in the code, not from the column type. Patterns to check: reading columns by position
      (`SELECT *` into a fixed list) and inserting without a column list. Report one only when the column mapping or
      a constraint actually breaks for that version. Before a constraint is added, check that the existing data and
      the writes of every running and rollback version satisfy it.
    - A rename in place, a drop, or a NOT NULL column without a default, in the same deploy as the code that needs
      it, breaks old instances that use the old shape or insert without the column. Whether the migration itself
      fails on a table with rows depends on the statement and the database; state it only as checked for that
      database and version.
    - Every migration has a way back: a down migration that does not break the version a rollback leaves running, or
      a stated reason it cannot be undone with the backup or forward-fix plan. Keep the app and the data apart: a
      down migration that drops a new column or table also drops what was written to it since the deploy. Prefer
      rolling the app back and leaving an additive change in place; otherwise say how that data is kept.
    - On a large table, keep two costs apart. A backfill holds its locks and its transaction until it commits; ask
      for batches that commit separately, and check that the migration tool does not wrap the DDL and every batch in
      one transaction. A DDL statement takes a lock, and what it blocks (reads, writes or both) and
      whether it rewrites the table depend on the statement and the database version; ask for the non-blocking
      form where one exists. Judge only what you checked in that database's documentation for its version, and
      say what you did not check. Use the table sizes the project records; if it records none, say so.
    - Report a running version that breaks during the rollout or a rollback as a consumer break. Name the apps and
      the statement.
11. A recommendation that makes consumers change (adopt, delete, move) names every consumer repository it touches and
    the evidence for each. Do not assume that consumer owners will migrate on their own.
12. For each public or shared surface, list unknown or undocumented consumers as a residual risk, even after a
    complete search. When only runtime evidence can settle use (switching a surface off for a trial, usage
    telemetry), recommend it as the next check.
13. Write each boundary finding as a checkable rule: an allowed direction, a forbidden dependency, no cycles, or an
    allowed layer access. Say where the rule is enforced, if anywhere (architecture test, module descriptor, build
    rule). Suggesting an enforcement tool is a proposal only.

## Boundary audit

- Apply "Find the authority" and change-review steps 2–6 and 11–13 to the whole target instead of a diff.
- Read [shared-library audit](references/shared-library-audit.md) before you classify any shared-library surface item
  by its use. In a shared-library audit, that is always. In a change review, read it when the change removes,
  renames or re-implements a shared export, or changes its meaning.

## Evidence

- Call a surface unused only after checking every named consumer, the library's own internal and test use, strings
  and configuration, reflection and dependency injection, generated code and re-exports. A search with no matches
  shows only that the search found nothing, not that the surface has no users.
- To conclude that a consumer is unaffected, prefer positive evidence over missing search hits: consumer contract
  tests, integration tests, dependency declarations, runtime records the user provides.
- Code-intelligence indexes and cached search results can be stale. Before reporting, re-read each
  cited use or non-use in the current source of the revision under review.
- Read each repository at the checkout or revision the user names; when none is named, at its main project root.
  Do not read an agent worktree, another branch or an old clone in its place.
- Record the repository, branch and commit you read, and whether uncommitted changes were included.
- Read another revision without changing the checkout (for example `git show <rev>:<path>`). Do not switch branches.
- For each consumer edge, record whether it was observed (a reference in source, a dependency declaration, a contract
  test) or inferred (a name match, documentation). Record the limit that applies: reflection, dynamic discovery,
  string configuration, an unavailable repository, runtime-only use.
- Run only checks that have no side effects and that the project already has: compilation with unused-code warnings,
  a dependency-graph command, existing architecture tests.

## Output

- Report with the skeletons and Korean labels in [output](references/output-format.md).
- Change review order: the boundaries the change touches; findings in three groups; the impact map; out-of-scope
  consumers; open decisions; conclusion; checks with evidence labels; repositories read; areas checked; what was not
  checked; handoffs.
- Every finding needs a concrete case: the import, call, reference or document line (repository, path, line) that
  breaks or fits the rule, and what changes if it is fixed. No case, no finding.
- Each finding names its boundary and its authority: a document, a tool rule, a pattern with its count, the owner's
  default, or a rule of this Skill.
- Group findings into "꼭 고칠 것", "고치면 좋은 것" and "있으면 좋은 것", as `lean-code` does. The assignment is in
  the output reference.
- "No finding" covers only the inspected boundaries and repositories at the recorded commits. It does not certify the
  whole system.
- End with what could not be decided and why: a repository not available, dynamic use, generated code not built, a
  policy without a date.

## Handoffs

- Code quality inside one repository belongs to `lean-code`: review, audit, simplification, comments and the owner's
  per-file defaults. Do not repeat its findings.
- Whether an HTTP API change breaks its contract (wire shape, compatibility, error format, retries) is
  `api-contract`'s judgment. Report here who depends on the changed surface and the compatibility path.
- A changed trust boundary (authentication, authorization, untrusted input, secrets, external calls) goes to
  `security-review`. Report only its dependency and ownership side here.
- Test evidence for a bug fix or new behavior (a failure before the fix, a test shown to fail without the new
  code), and whether the tests actually ran (not zero tests, skipped or mocked away), belong to `regression-proof`.
- Name handoffs under "넘길 곳". Do not start other Skills, agents or review rounds yourself.
- If a handoff Skill is missing or not allowed, say so in that line. Never claim a review that did not happen.
