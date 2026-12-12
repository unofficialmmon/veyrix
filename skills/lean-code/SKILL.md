---
name: lean-code
description: Reviews a code change, audits one repository, simplifies code without changing behavior, or checks code comments against the owner's rules for simple code. The project's existing structure and conventions come first; the owner's defaults apply only where a project has none. Use for code review requests ("리뷰해 줘", "검토해 줘", "이 PR 봐 줘", "is this over-engineered"), audits of one repository ("지울 것 찾아 줘"), explicit simplification ("단순화해 줘", "코드 정리해 줘") and comment checks ("주석 점검", "주석 고쳐 줘"). Writes reports in Korean. Review, audit and comment checks change nothing.
---

# lean-code

Review code against the owner's standard of "simple". On request, simplify it without changing behavior. Check comments.
Write reports in Korean. Use short sentences and everyday words. Explain each technical term the first time it appears.
Assume the reader sees this code for the first time. The user asked for the report, so do not shorten it.

## Modes

| Mode | When | Changes code? | Details |
|---|---|---|---|
| Review | When asked to review a change, commit, branch or PR | No | [checklist](references/review-checklist.md), [comments](references/comments.md), [output](references/output-format.md) |
| Audit | When asked to check a whole repository or folder, or to find what to delete | No | [audit](references/audit.md) |
| Simplify | Only on an explicit request such as "단순화해 줘" or "코드 정리해 줘" | Yes. Behavior stays the same | [simplify](references/simplify.md) |
| Comments | When asked to check comments | Report only. Treat "주석 고쳐 줘" and "주석 정리해 줘" as fix requests and fix the comments | [comments](references/comments.md) |
| Apply | After a review, "2번과 5번 고쳐" | Only the picked findings | "Apply findings" below |

If the mode is unclear, treat the request as a review.

## Order of standards

1. The structure and conventions written in the project instructions (`AGENTS.md` and similar).
2. If the instructions say nothing, the structure and conventions of most of the surrounding code.
3. Only when there is no convention, the [owner's defaults](references/defaults.md).

- Do not report complexity that comes from following an existing convention. Write one line per difference under
  "참고" (notes), before the conclusion. Put only these convention differences under "참고". Put other notes under
  "살펴본 곳" (areas checked) or "확인하지 못한 것" (not checked).
- Do not report layers that the project's structure defines (for example Controller → Service → Repository) or
  response DTOs, even when they only forward a call or copy fields.
- For Java style details (names, Optional, Lombok, JavaDoc tags), follow `java-style`. Do not repeat them here.
- Exclude generated code, vendored code, lockfiles and already applied DB migrations from findings,
  simplification and comment fixes. One exception: when a change adds or upgrades dependencies, check its manifest and
  lockfile changes as the checklist's Dependencies section says.

## Common rules

- Review, audit and comment checks only report. In these modes, do not install dependencies, run scripts with side
  effects, change tests or apply fixes. Commands you run to verify a point must have no side effects.
- No finding or simplification removes any of these: validation at a trust boundary, error handling that prevents
  data loss, security, accessibility, anything the user asked for. Moved or merged code keeps its error handling
  and validation.
- If a trust boundary changed (authentication, authorization, external input, secrets, files and uploads,
  external APIs, webhooks), hand off to `security-review`. Hand off test evidence for a bug fix or new behavior
  (a failure before the fix, a test shown to fail without the new code) to `regression-proof`. Hand off boundaries between modules or repositories (dependency direction, shared modules
  used by other repositories, impact on consumers outside the scope, drift between architecture policy and code)
  to `architecture`. If that Skill is missing or not allowed, say so. Do not claim a specialist review you did
  not do.
- Do not commit, push or create a PR.

## Review procedure

1. Set the target. Look at the change, commit, branch, PR or files the user named. If none is named, look at
   uncommitted changes; if there are none, look at the last commit. Include related untracked files. If the change
   is mixed with the user's earlier work, separate them only with evidence. If you are unsure, say so.
   Before you run any check, record what you review: the branch or ref, its short commit, and whether uncommitted
   changes are included. Checks run on the working tree, so say which edits your results cover.
2. Confirm the requested outcome and the acceptance criteria. Look for missing behavior and for scope the request
   did not ask for. If the original request is unknown, the scope verdict is `UNVERIFIED`. Do not infer the request
   from the implementation.
3. Read the diff and the code it connects to: callers and callees of changed functions, tests, the nearest project
   instructions and contracts. Follow where data comes in, where it is stored and where it goes out. If a
   signature, return value or behavior changed, find every caller. If a consumer outside the scope is affected,
   report it; do not fix it. Look for the expected load in the README or deployment settings. If there is none,
   state the load you assumed.
4. Check in this order: correctness → security → load → tests → dependencies → speed → structure and bloat.
   The items per category and the forms not to report are in the [checklist](references/review-checklist.md).
   Check comments that the diff added or changed, and comments that directly touch changed code, against
   [comments](references/comments.md).
5. Filter before reporting.
   - Each finding needs a concrete case: "with this input or situation, this result happens". For a violation of
     the owner's defaults, the case is "the default number, the location, and what changes if fixed". No case,
     no finding.
   - Reread the lines and confirm: whether a caller exists, whether the value can really be empty, whether the
     code is really unused. Say "unused" only after you searched tests, fixtures, configuration, and string and
     dynamic references.
   - Do not write taste, "고려해 보세요" ("consider ...") or vague worries. Do not report a change of form that the
     defaults table does not list (for example `for` ↔ `stream`). Raise maintainability only when there is a
     concrete cost of change or risk of defects.
   - A shortcut whose limit is stated in a `shortcut:` comment (older `ponytail:` comments count too) is a
     decision. Report it only when the expected load already exceeds that limit.
   - Report a problem only when this change creates it, makes it reachable or makes it worse. Leave out problems
     that existed before the change. If the user should know about one, mention it in one line under "살펴본 곳".
     Comments that directly touch changed code are still checked (step 4). Audits still cover the whole target.
   - Do not report a problem that a linter, formatter, type checker or CI job configured in this repository
     already reports on this code. If you cannot confirm that such a check runs on this code, report the problem.
     This applies to audits too.
   - Suggest the smallest fix. Prefer fixes that delete code. Do not suggest layers, frameworks or configuration
     that the problem does not need. The exception: when there is no convention, you may suggest the structure that
     the defaults table sets (the Service of default 5, the response DTO and mapper of default 6, the global
     handler of default 8).
6. Count as verification only what ran after the last relevant change. A passing formatter, compile, fixture or
   unrelated test is not evidence of the requested behavior. Do not weaken a failing test to make a finding go
   away. If a change called a refactoring also changed tests, treat that as a sign that behavior changed.
7. Report with the skeleton below. The labels and examples are in [output](references/output-format.md).

## Review output skeleton

Write every label and sentence of the report in Korean. Keep identifiers, paths, code and status labels such as
`ACTUAL_PASS` unchanged.

```text
검토한 대상: (브랜치·ref @ 짧은 커밋, 미커밋 변경 포함 | 제외)
이 변경이 하는 일: (2~3문장)
가정한 부하: (부하를 판정했을 때만)

꼭 고칠 것
1. **제목** (`파일:L10-24`)
   - 무엇인가: …
   - 문제: … (근거와 사례)
   - 고칠 방법: …
   - 안 고치면: …
고치면 좋은 것
있으면 좋은 것

참고: (관례를 따른 차이. 차이마다 한 줄)

결론: 바로 내도 됨 | N번과 M번을 먼저 고칠 것
줄일 수 있는 줄: -N줄
범위 판정: PASS | PARTIAL | FAIL | UNVERIFIED
검증: (주장마다 ACTUAL_PASS | ACTUAL_FAIL | STATIC | NOT_RUN | BLOCKED)
살펴본 곳: (지적 없이 확인한 중요한 영역)
확인하지 못한 것: (한 줄)
넘길 곳: (필요할 때만 security-review, regression-proof, architecture)
```

- 꼭 고칠 것 (must fix): bugs, security, data loss, failure under the expected load, default violations with real
  risk, comments that misstate security or data behavior, a dependency upgrade whose breaking change reaches this
  code, a new dependency whose license the project cannot use.
- 고치면 좋은 것 (should fix): risky code without tests, real slowness, duplication, code that mixes several jobs,
  code that should not exist (including code this change left unused), a refactor that only moves complexity, a
  special case wedged into a general path, the same switch repeated in several places, a new dependency that the
  standard library or an existing one already covers, unrelated dependency upgrades bundled in one change, default
  violations, comments that disagree with the code, change-history and chat-context comments,
  commented-out code.
- 있으면 좋은 것 (nice to have): small speed gains, shorter forms.
- Number findings continuously across groups. Leave out empty groups. Separate confirmed defects from unconfirmed
  concerns.
- "No findings" covers only the areas checked. It does not guarantee overall correctness or security.

## Apply findings ("2번과 5번 고쳐")

- Recheck each finding against the current code before you fix it. Before the first edit, restate what is in and
  out of scope. Do not fix findings that were not picked. List them as remaining.
- Cleanups that keep behavior (bloat, comments) follow the [simplify](references/simplify.md) rules.
- If a picked finding is a default violation, fix it by adding the structure the default sets (Service, response
  DTO and mapper, global handler). If the response shape, error responses or logs change, treat it as a behavior
  change and handle it like a bug fix below.
- Do a bug fix that changes behavior as normal implementation work. Add a test that fails if the fix breaks.
- When done, report what changed, the change in line count and the verification results, with evidence labels.

## Core of audit, simplify and comments

- Audit: same order and format as review, including the reviewed revision. Map the repository first, then start reading from the risky paths. Report at
  most 20 findings, and give the count of small findings left out. Do not give a scope verdict; do use evidence
  labels.
- Simplify: only when you are sure behavior (inputs, outputs, side effects and their order, errors, edge values)
  stays the same. Before deleting, confirm why the code exists. Make one change at a time and test each time. If
  a test fails, revert only your own last change. If there are no tests, first propose tests that pin the current
  behavior, and write them once approved. If refused, make only changes whose sameness you can confirm from the
  code alone, and record them as `STATIC`. Do not change public names, signatures, serialized fields or storage
  keys without approval.
- Comments: check each comment's claims against the code. Rewrite a wrong explanatory comment; do not delete it.
  Do not ask to delete comments that say what the code does. Report change-history and chat-context comments and
  commented-out code. When there is no convention, require a Korean doc comment in the language's format
  (Javadoc, JSDoc, KDoc and so on) on every public method. When you may change a comment that stays, word it
  with `natural-writing` if it is available; without it, word the comment as before.
