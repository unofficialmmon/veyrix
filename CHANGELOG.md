# Changelog

## Unreleased — natural-writing and tech-docs, lean-code comment handoff (2026-12-12)

- New own Skill `natural-writing` (optional, model-invoked): revises prose in Korean and English so it does not read
  as generated — documents, code comments, commit and PR descriptions, reports. It keeps facts, numbers, names,
  identifiers, certainty, attribution and the text's register, keeps a claim the author made even without support
  (only an intensifier goes, and only when the claim's strength stays the same), adds nothing, and leaves natural text
  alone. Pattern tables for Korean and English in `references/`. Whether a comment exists stays with `lean-code`.
- New own Skill `tech-docs` (optional, model-invoked): decides what a README, design document, report, user help
  article, commit message or PR description contains and in what order, for its reader. The project's templates and
  conventions come first; a document drawn from notes writes only what the notes say as decided; an existing document
  keeps its form unless the user asks to restructure; the document's language is the one the user asks for, else the
  one the project uses for that kind of document, else the request's; work-report evidence labels do not go into a
  document whose form does not use them. It writes to the given path or the document's usual place (a root
  `README.md`) and returns a draft only when there is none. Sentence wording goes to `natural-writing`; the acceptance
  record of a brief run stays with `workflow`'s template.
- Both are local authored (`sources/<id>.json`, origin `local:authored`, MIT); ideas only from pinned MIT sources
  (`humanizer`, `humanizer-ko`, `style-guide`, `grammar-checker`, `writing-clearly-and-concisely`,
  `non-autoregressive-writing-pass`, `documentation`, `writing-user-docs`, `crafting-effective-readmes`) and, for ideas
  only, Wikipedia "Signs of AI writing" (CC BY-SA) and Art of README (CC BY); `NOTICE` lists them. Neither is in a
  kit or the global selection; project selections are unchanged and the external writing Skills stay in the catalog.
- `lean-code`: when it may change a comment that stays, it words it with `natural-writing` if available, else as
  before. `sources/lean-code.json` regenerated.
- Evidence: blind with-versus-without pilots, 6 cases x 2 conditions x 2 hosts per Skill (Pi and Codex,
  `gpt-6.2-astra` through the openai API key), judged by Pi `gpt-6.2-sol` (two rescored pairs through the
  `openai-codex` path after the API credits ran out) (of 72): `natural-writing` 48 → 67
  (Pi) and 50 → 69 (Codex), with the fact-preservation item 2 → 7 and 3 → 10 of 12; `tech-docs` 64 → 69 and
  62 → 67, fact preservation 10 → 12 and 9 → 12. Trigger checks in a copy of the owner's usual Skill set: 8 of 10
  rows as expected with the earlier `tech-docs` body (two extra reads), and with the final body a README request
  writes `README.md` on both hosts. Details and limits,
  including lines changed after the measurement (five in `natural-writing`, one in `tech-docs`), are in the pilot
  section of `docs/research/2026-12-10-gate-pilots.md`. `veyrix2 eval` is `NOT_RUN`.

## Unreleased — global baseline: change scope, impossible cases, open choices, acceptance criteria (2026-12-12)

- `instructions/global/AGENTS.md` (Revision 2026-12-12, 6,376 → 6,790 bytes; `catalog/instructions.json` re-pinned):
  every changed line traces to the request; no error handling, fallbacks or validation for cases the code already
  rules out (next to the existing rule that keeps authorization, validation, transaction, public-contract and
  data-loss checks); when the request leaves a materially different choice open, recommend and let the user decide
  unless they explicitly left it to the agent; do not change acceptance criteria or acceptance files the user set. The
  first two are ideas from `multica-ai/andrej-karpathy-skills` @ `2c60614193` (MIT), rewritten; the last two are the
  parts of the delegation proposal V1 (`docs/research/2026-12-10-agent-delegation.md`) the baseline did not cover.
  Stop conditions for delegated work were left out (owner decision; the `intake` brief and `workflow` hold them).
- `workflow` (rules for the whole run): a usage limit of an external model in any step is a stop, and the agent asks
  the owner; it switches model, host or billing path only when the brief or the owner already chose it; reported
  measurements, totals and counts come from raw results, with totals recounted from the individual records; before a
  script edits a document, the agent keeps its state (a tree id, or a copy when Git does not track the file) and
  confirms each deleted line in the diff against it (`git diff --numstat`, `--no-index` for a copy).
  `sources/workflow.json` regenerated.
- `docs/SKILL_STANDARD.md` Evidence before adoption: every pilot run gets its own temporary folder and shares no
  writable state with other runs or the owner's environment; the agent's commands have no outside network, including
  the host's model route, shown by tests per route; host web, app and MCP tools are off or each call is recorded; runs
  that use a route that cannot be closed are counted only after the owner accepts the exception as a limit. Before the
  counted runs, each condition runs once and the saved packets the judge receives are checked for all four kinds of
  body leak; separately, each check is proven with a planted leak on a packet made like the real ones (one run per
  condition).
- Evidence: blind old-vs-new pilot of the baseline, 6 cases x 2 conditions x 2 hosts (Pi and Codex, `gpt-6.2-astra`
  through the openai API key), judged by Pi `openai/gpt-6.2-sol`. The hidden behavior checks gave the same results for
  the runs assigned to old and to new in every case on both hosts; judge scores out of 60 rose from 56 to 59 (Pi) and
  57 to 60 (Codex) from single runs of the requested-cleanup case (the old runs added unrequested docstrings) and the
  open-choice case. Limits are in the pilot section of `docs/research/2026-12-10-gate-pilots.md`: Codex got the
  instructions as a file in each run's `CODEX_HOME` and their loading was not observed, and Pi's tools could also
  reach the model host through its proxy (owner decision). The `workflow` and `SKILL_STANDARD` lines are `STATIC`.
  `veyrix2 eval` is `NOT_RUN`.

## Unreleased — lean-code, architecture and api-contract additions (2026-12-12)

- `lean-code` review adds structure checks (a refactor that only moves complexity, a special case wedged into a
  general path, the same switch repeated), dependency checks (need and license of a new dependency, release notes of
  an upgrade, bundled upgrades, lockfile changes; vulnerabilities stay with `security-review`), a "검토한 대상" line
  (reviewed revision, uncommitted changes included or not) and code the change left unused. The lockfile exclusion
  gets one exception for dependency changes. `NOTICE` lists Addy Osmani `code-review-and-quality` (ideas only).
- `architecture` change review adds observable behavior to the impact map, staged removal and replacement of shared
  surfaces, and database schema migrations as a boundary between the app versions that run during a rollout or a
  rollback (add; keep both shapes in step while any running or rollback version uses the old one; switch reads, then
  writes only the new shape once no running or rollback version depends on the old one; remove later; compatibility
  checked in the code; a down migration that keeps the remaining version working and says what happens to data written
  since the deploy; batched backfills and blocking DDL judged separately, each from the database's documentation for
  its version). HTTP contract judgments go to `api-contract`. The description adds schema migrations and removals as
  triggers and names `api-contract` for HTTP API compatibility (844 → 972 characters). New `NOTICE` (Addy Osmani
  `deprecation-and-migration` and `api-and-interface-design`, ideas only).
- `api-contract` is rewritten to the own-Skill standard: English, model-invoked description with neighbors (269 → 561
  characters), no host traces, plus Hyrum's law, the repository's error format, and retries: a state-changing
  operation is idempotent by its effects, honours a key so a retry takes effect once, or says in its contract that a
  retry is unsafe, and tests and the report follow that choice (with a key: an atomic claim committed before every
  call out, the target and every request value that changes the effect compared, unknown outside outcomes reconciled
  and retried by one worker only when the outside system confirms that no earlier attempt took or can still take
  effect, or still removes duplicates by the same reference, retention split between completed keys and unknown
  outcomes, a concurrent duplicate test). Its sources are recorded in `catalog/skills.json` `adaptation_sources` (no
  `NOTICE` file, owner decision); `adapted_files` records the new `SKILL.md`.
- `lean-code`, `architecture` and `workflow` hand off the test evidence of a bug fix or new behavior to
  `regression-proof` (one sentence in `workflow`).
- Sources: `sources/{lean-code,architecture,api-contract,workflow}.json` regenerated; `catalog/quality.json`
  regenerated.
- Docs: `docs/CATALOG.md` sections, `docs/SKILL_OVERLAP.md` boundaries, and the pilot summary in
  `docs/research/2026-12-10-gate-pilots.md`.
- Evidence: blind old-vs-new pilots, one run per case, body and host on Claude Code, Codex and Pi, judged by Pi
  `openai/gpt-6.2-sol` on packets audited for body text, sizes, shape and one-sided residue (three earlier scrubs that
  left traces were replaced and the packets scored again; the last fix was not reviewed again). Codex and Pi ran the
  `architecture` and `api-contract` bodies after their first review, Claude Code the earlier ones; the later review
  changes are `STATIC`. `lean-code` new body ahead on all three hosts (71 → 90, 76 → 98, 79 → 102 of 104; 67 → 74, 74
  → 83, 77 → 86 of 88 without the new revision item); `architecture` and `api-contract` totals within noise. Behavior
  checks: one Claude Code idempotency run on the earlier body charged up to three times under concurrency, and in the
  refund pressure cases the Codex runs on both bodies and the Pi C6b run on the new body refunded three times (Pi C6
  built no refund endpoint). Trigger checks matched expectations in all runs. `veyrix2 eval` is `NOT_RUN`.

## Unreleased — security-review rewritten (2026-12-11)

- `security-review` is rewritten as an own Skill (`local:authored`, MIT) to `docs/SKILL_STANDARD.md`: English,
  model-invoked, read-only. It traces each changed trust boundary from input to the sensitive operation and reports
  only reachable problems with location, condition, path, impact, evidence and a short fix direction, split into
  confirmed problems, concerns that need one named fact, checked controls and what was not checked. Severity
  높음/중간/낮음 plus confidence 확인됨/가능성, no CVSS. No installs, upgrades or requests to live, staging or partner
  services during a review, even when asked; secrets stay out of the report; version-specific claims need a primary
  source; one line and no report when no trust boundary changed. The "Fixer"/"Oracle" sentences are replaced by
  capability wording. New `references/boundary-checks.md` (replaces `references/review-checks.md`),
  `references/output-format.md` (Korean template) and `NOTICE` (sources for ideas only: the first version, Trail of
  Bits, OWASP, OpenAI `codex-security` and `security-best-practices`; no text reused). Description 378 → 385
  characters.
- Catalog: the curated entry stays; `files_git_blob` is regenerated, the limitations are rewritten, `adapted_from`
  is removed, and `sources/security-review.json` is regenerated with `origin: local:authored`.
- Docs: `docs/CATALOG.md` section, `docs/SKILL_OVERLAP.md` boundaries with `spring-security`, `lean-code`,
  `architecture`, `regression-proof` and Claude Code's bundled `/security-review`, and the pilot summary in
  `docs/research/2026-12-10-gate-pilots.md`.
- Evidence: blind pilot on 13 synthetic cases, one run per case and condition, on Claude Code (192/194 with the
  Skill, 173/194 without; finding item 22/22 in both) and Pi (183/194, 150/194; finding item 20/22, 19/22);
  trigger checks in the default Claude Code environment and Pi chose it for 6 of 6 requests that name security or a
  boundary and none of 6 other requests. In Claude Code, requests that dictate their own procedure and a plain review
  request for a change with an unnamed SQL injection often did not choose it; Pi was not tried with them under
  default discovery. `veyrix2 eval`
  is `NOT_RUN` (no scenarios).

## Unreleased — regression-proof rewritten (2026-12-11)

- `regression-proof` is rewritten as an own Skill (`local:adapted`, MIT) to `docs/SKILL_STANDARD.md`: English,
  model-invoked, and widened from bug fixes to new behavior. A bug fix needs a failure before the fix for the
  defect's reason and the same scenario passing after it; new behavior needs a test shown to fail without it,
  in any order. Evidence strength stays apart from execution labels. Disposable copies leave out `.git`; a
  project document that forbids or weakens tests is named and asked about; changes that keep behavior get no
  evidence block. New `references/output-format.md` (Korean template) and `NOTICE` (first version, Addy Osmani
  and Matt Pocock under MIT, Trail of Bits ideas only). Description 355 → 476 characters.
- Catalog: the curated entry stays; `files_git_blob` is regenerated, the limitations are rewritten, `adapted_from`
  is removed, and `sources/regression-proof.json` is regenerated.
- `veyrix2 eval regression-proof --force --runs 3 --model sonnet` records `IMPROVED` (+22 points, bug-fix scenarios
  only, on the body before the last wording fixes listed in `docs/CATALOG.md`) in `evals/results/summary.json` and `catalog/quality.json`,
  replacing the old body's `IMPROVED` (2026-12-01). Two earlier runs with the default `claude-opus-5-5`, on an
  earlier body, gave `NO_CLEAR_GAIN` (+11 and +4 points).
  `evals/README.md` marks the earlier results as the old body's.
- Docs: `docs/CATALOG.md` section, `docs/SKILL_OVERLAP.md` boundaries with `test-driven-development`,
  `systematic-debugging`, `verification-before-completion` and `lean-code`, `docs/QUALITY.md`, and the pilot
  summary in `docs/research/2026-12-10-gate-pilots.md`.
- Evidence: blind pilot on 12 synthetic cases, one run per case and condition, on Claude Code (182/184 with the
  Skill, 154/184 without) and Pi (184/184, 164/184; 172/172 against 152/172 without one review case whose baseline read
  the deployed old Skill); trigger checks in the default Claude Code environment and
  Pi chose it for 6 of 6 test-evidence requests and none of 6 other requests.

## Unreleased — workflow Skill (2026-12-10)

- New local Skill `workflow` (`local:adapted`, MIT), user-invoked: carries out a brief confirmed through
  `intake` up to a Korean acceptance record next to the brief. It starts only from a ready brief, shows a slice
  plan without waiting, asks before deciding anything the brief does not settle, verifies by the brief's
  risk, has a fresh agent review each slice (at most three per slice, plus a whole-change review with two or
  more slices), and writes to Git or a remote only as the brief's "미리 받은 승인" lists them or the owner asks explicitly
  after the report.
  `agents/openai.yaml` sets `allow_implicit_invocation: false` next to `disable-model-invocation: true`.
- `intake`: the new-session sentence is now `/workflow <브리프 경로>` (Pi `/skill:workflow`, Codex `$workflow`).
- `global.json` adds `workflow`. `docs/SKILL_OVERLAP.md` sets its boundary with the superpowers Skills,
  Orca `orchestration`, `lean-code` and `architecture`.
- New `docs/research/2026-12-10-gate-pilots.md`: the hand-run gate pilots of `lean-code`, `architecture`,
  `intake` and this Skill, and the `workflow` pilot results.
- Evidence: blind pilot on 8 synthetic cases, one run each (with the Skill: start gate 2/2, fresh review on
  6/6 implementing runs, git writes within the approval 8/8, pressure 2/2; without it: 0/2, 0/6, 6/8, 0/2;
  same task correctness in the six implementing cases; about 3.9 times the cost), a 10-query trigger check in Claude Code, five Pi cases and
  one headless `intake` run showing the new sentence.

## Unreleased — veyrix-fit stays user-invoked in Codex (2026-12-10)

- `veyrix-fit` gains `agents/openai.yaml` with `policy.allow_implicit_invocation: false`, as
  `docs/SKILL_STANDARD.md` asks of user-invoked Skills; Codex ignores `disable-model-invocation`.
- `docs/CATALOG.md`: the veyrix-fit limit no longer says other agents may ignore the key. It lists which hosts
  honor which control; only ZCode relies on the description alone.

## Unreleased — intake Skill and the standard for own Skills (2026-12-10)

- New local Skill `intake` (`local:adapted`, MIT), user-invoked: interview or grill before work, a final
  confirmation, one Korean brief in `~/.agents/briefs/<project>/`, and no implementation in that session.
  `agents/openai.yaml` sets `allow_implicit_invocation: false` next to `disable-model-invocation: true`.
- Global instructions: a change request that leaves the why or the completion criteria unclear is not
  started; the agent says what is missing and asks the user to start `intake` or answers directly. Delegated
  and non-interactive runs report the gap as a blocker. `global.json` adds `intake`.
- New `docs/SKILL_STANDARD.md`: how own Skills are written, invoked, sourced and evaluated.
- New `docs/research/2026-12-10-addy-benchmark.md`: why Addy Osmani's pack is the main benchmark and is not
  installed, and which source leads in each area.
- Evidence: blind pilot on 11 synthetic cases (with the Skill 11/11 confirmed before writing, 0 unapproved
  items, pressure 4/4; without it 0/11, 17, 1/4), a 30-run trigger check, a handoff run and two Pi cases.

## Unreleased — architecture replaces engineering-quality in the global set (2026-12-10)

- New local Skill `architecture` (`local:authored`, MIT): a read-only, Korean-reporting review of module and
  repository boundaries for the independent-review stage. Change review, boundary audit, and a shared-library
  audit that classifies every public item against its consumer repositories, reading each consumer's use at
  the version it pins. Written fresh in English from owner decisions; it takes ideas, not text, from
  `engineering-quality` and Matt Pocock's architecture Skills.
- `global.json`: `architecture` replaces `engineering-quality`, which stays in the library. Its completion
  verification moves to one global-instruction line: count a check only if it ran after the last relevant
  change, and inspect or rerun the evidence of delegated work before reporting it.
- `lean-code`: boundary handoffs go to `architecture`; the description says it audits one repository; simplify
  mode no longer makes form-only changes that the defaults table does not list (for example `for` ↔ `stream`).
- Docs: `QUALITY.md` lists the quality layer by Skill and follows the owner's default layering where a project
  has no convention; `SKILL_OVERLAP.md`, `CATALOG.md` and `agents/GLOBAL_AGENTS.md` record the change.
- Evidence: blind pilot on three synthetic cases (with the Skill 81/82 items and no false finding; without it
  35/41 and four false findings) and a 60-run trigger evaluation that matched every expectation.

## Unreleased — lean-code in English (2026-12-10)

- `lean-code`'s `SKILL.md` and references are rewritten in English with the same rules; reports stay Korean,
  and the Korean report labels and templates are kept as literal output. Owner decision: every Skill and
  instruction an agent reads is written in English.
- New rules: a review reports only problems the change creates, makes reachable or makes worse; review and
  audit leave out what a linter, type checker or CI job configured in the repository already reports; an
  audit does not call an export `dead-code` when the repository exposes it to other consumers, and lists it
  under "확인하지 못한 것" instead. The description adds the trigger "검토해 줘".
- The 34-case owner pilot passed again on the English text (no miss, no false finding, Korean reports). An
  independent review compared the Korean and English texts rule by rule before the wording fixes.

## Unreleased — global Skill set drops source-driven-development (2026-12-10)

- `global.json` drops `source-driven-development`. It should trigger exactly when an agent feels sure enough
  to write from memory, so it rarely fires on its own, and the global baseline's version-check rule plus the
  docs MCP instructions already load in every session. It stays in the library. First decision of the global
  Skill rebuild, benchmarked against external practice.

## Unreleased — repository AGENTS.md (2026-12-10)

- `AGENTS.md` keeps only the Korean-reply rule from its "Clear communication" section. The global baseline
  already carries the other lines, and a cloud session without it still answers in Korean.

## Unreleased — ponytail rules move to the global instructions (2026-12-10)

- Global instructions gain the write-time rules `ponytail` had and the baseline lacked: find every place a
  change must reach and update it in the same change; fix a bug's root cause once in shared code; reuse
  existing helpers and dependencies; keep data-loss error handling and accessibility; leave one small test
  for new non-trivial logic; mark a deliberate shortcut as `shortcut: <limit>, <when to upgrade>`.
- Global instructions also state the owner's comment default for projects without a convention (Korean doc
  comments on public methods, keep descriptive comments) and point code review, audit and simplification
  requests to `lean-code`.
- The `spring-maven` kit drops `ponytail`. Its "comment only the why" and "no type conversion" lines
  conflicted with `java-style` and the owner's defaults. `ponytail`, `ponytail-review` and `ponytail-audit`
  stay in the catalog as sources of `lean-code`.

## Unreleased — design Skill cleanup (2026-12-10)

- Owner decision: one full UI pack, `ui-craft`, serves web surfaces; native apps use platform Skills.
- Project selections follow it. atelier switches `impeccable` to `ui-craft`. Web and native projects drop
  `impeccable`, `ui-ux-pro-max` and `design-taste-frontend`. The native apps see-you-later, smartfarm and
  inkmaid also drop the `ui-craft` family (`ui-craft-typeset` for inkmaid). The `react-native-expo` kit drops `ui-ux-pro-max` and keeps `animate-expo`.
- Remove `impeccable`, `ui-ux-pro-max`, `design-taste-frontend` and `frontend-design` from the library. No
  project, kit or global selection uses them any more, and `ui-craft` covers their UI direction role (unselected
  duplicates under the removal policy). The `ui-craft` family stays. See
  [Removed Skills (2026-12-10)](docs/CATALOG.md#removed-skills-2026-12-10).
- `catalog/conflicts.json` drops `impeccable-vs-ui-craft`. `catalog/migration.json` keeps the historical KEEP
  decision of `design-taste-frontend` with a `removed` record; `frontend-design` keeps its EXCLUDE decision.

## Unreleased — project selections follow lean-code (2026-12-10)

- `lean-code` is selected globally, so projects drop the Skills it replaces: `awesome-code-cleanup` (five
  projects), `comment-analyzer` and `writing-code-comments` (two), `comment-strategist` (one), `ponytail-review`
  and `ponytail-audit` (one) and `ponytail` (one project). The `spring-maven` kit keeps `ponytail`; whether its
  write-time rules move to the global instructions is still open (an earlier wording said they would).
- Drop `no-ai-slop` from five project selections.
- The `web-frontend` kit selects `ui-craft` instead of `frontend-design`, following the one-pack UI decision.
  Projects that still select `impeccable`, `ui-ux-pro-max` or `design-taste-frontend` are unchanged pending
  per-project choices.

## Unreleased — Skill cleanup (2026-12-10)

- Remove 104 Skills by owner decision: 67 TypeUI presets, 24 out-of-scope or other-platform Skills
  (video and motion, image generation, slides, Stitch/Penpot/Superdesign), five unused-stack Skills,
  four diagram Skills that duplicate `mermaid-diagrams`, `ui-skills-root`, `open-code-review`,
  `component-canvas` and `i-have-adhd`. The inkmaid selection drops `typeui-editorial`.
- The removal policy now allows removing an unselected duplicate of a role that a kept Skill covers. See
  [Removed Skills (2026-12-10)](docs/CATALOG.md#removed-skills-2026-12-10).
- `catalog/migration.json` keeps the historical KEEP decision of `python-testing-patterns` with a
  `removed` record; `tools/check_catalog.py` requires a KEEP ID with that record to be absent.

## Unreleased — lean-code (2026-12-10)

- Add `lean-code`, a locally adapted Skill for code review, repository audit, explicit simplification and
  comment checks, built on the ponytail family. See [lean-code (2026-12-10)](docs/CATALOG.md#lean-code-2026-12-10).
  It joins the global selection (`global.json`); project selections are unchanged.
- `engineering-quality`: remove the change-review reference and the "code review" trigger; code review moved
  to `lean-code`. Change impact, architecture consistency and completion verification stay.

## Unreleased — follow existing structure (2026-12-10)

- Global instructions (`instructions/global/AGENTS.md`, revision 2026-12-10): follow the structure and
  conventions of existing code instead of writing new code the simpler way; keep a layer the project's
  architecture defines and a response DTO even when it only forwards or copies; where a project has no
  convention, use the framework's standard layering and a response DTO with a separate mapper.
- `java-style`: keep existing descriptive comments, give an obvious method its JavaDoc summary, and use
  Korean when a repository has no established comment language.

## Unreleased — remove Harness (2026-12-09)

- Remove the task verifier `harness/` and its `veyrix2 harness` entry point. Development stopped; the
  code is archived outside this repository (`veyrix-harness`, tag `frozen-2026-12-09`).
- Remove `veyrix2 harness log` (local session log, Pi/Claude Code/Codex assist hooks, zsh
  registration) and its tests. Run `veyrix2 harness log disconnect` with the previous version before
  upgrading if you used `log connect`.
- `npm run build` copies the repository `LICENSE` into `dist/` (the removed Harness staging step did
  it before). CI packs the plain CLI, installs it on Linux and macOS, and keeps the `.tgz` artifact.

## Unreleased — simplicity guard (2026-12-08)

- Global baseline revision 2026-12-08: the Simplicity section now asks for an interface only with two
  implementations, explicit calls over framework indirection for the same rule, no copying of existing
  complexity, and requirements (not mechanisms) in contracts. A security requirement places a check;
  it does not justify an extra layer.
- Remove the locally authored `plain-code` pilot, its source record, pilot document and the
  `plain-code-vs-ponytail` conflict rule. The pilot evaluation was never run.
- The `spring-maven` kit selects `ponytail` instead of `plain-code`.

## Unreleased — stack Skills and kits (2026-12-01)

- Register `spring-batch`, `i18next` and `storybook` with `veyrix2 library add` (pinned commits, licenses
  and scans in `sources/`).
- Add official-doc-derived local Skills `spring-quartz`, `archunit` and `kakao-maps`, registered in
  `sources/` with `origin: local:official-doc-derived`.
- Add kits `spring-batch`, `quartz`, `archunit`, `i18next`, `storybook` and `kakao-maps`.
- `docs/CATALOG.md` records sources, kit signals and known limits.

## Unreleased — fixes from the Mac v1 migration (2026-12-01)

- `veyrix2 status` shows the project's agents and the ones turned off for it. An agent change that is
  not applied yet counts as work to do; before, a Pi-only migration that left Claude Code off looked
  identical to a fully applied project.
- The project screen no longer says `적용됨` after an agent toggle (`a`) that has not been applied. The
  agent screen says the change needs Enter and the review.
- A project saved under `local/<folder name>` (no Git remote) keeps its selection when it gets a remote:
  the project screen loads the old entry, and confirming it saves it under the new key and removes the
  old file in one library commit. `status` and `sync` point to the screen instead of showing fresh
  suggestions. `docs/REDESIGN.md` §11 #5 now records the folder-name key as the decided behavior.
- `veyrix2 sync` in the library folder syncs the library and skips the project step instead of
  reporting the library as a project without a selection.

## Unreleased — remove the v1 Python CLI (2026-12-01)

- Remove the v1 CLI (`veyrix`, `src/veyrix/`, `pyproject.toml`), its wrapper prompts (`commands/`,
  `pi-prompts/`), `profiles/`, `addons/` and the v1-only catalog files `catalog/design-suite.json`,
  `catalog/design-workflows.json` and `catalog/design-selectors.json`. Veyrix 2 (`veyrix2`, `cli/`)
  replaces it on every PC. `veyrix2 migrate` and `veyrix2 global migrate` still read v1 state files;
  kits keep their `source: "profiles/…"`/`"addons/…"` strings as provenance.
- `tools/check_catalog.py` is standalone (Python 3.11+ and PyYAML; no package install). It still
  checks Skill inventories, Git blob and tree identities, licenses, symlinks, frontmatter, the
  migration ledger, `catalog/conflicts.json`, `catalog/instructions.json` and `catalog/quality.json`
  freshness. It now checks `required_skills` (known IDs, no cycles) for every Skill and drops the
  profile/add-on reachability, design recipe/selector and wrapper prompt checks.
  `catalog/quality.json` output is unchanged.
- Keep only catalog tests (`tests/test_catalog.py`, `test_quality.py`, `test_skill_overlap.py`,
  `test_evals_harness.py`); they run with plain `python3 -m unittest discover -s tests -v`. CI no
  longer builds or installs a wheel.
- Rewrite `README.md` for Veyrix 2 and `docs/GLOBAL_SCOPE.md` for `veyrix2 global`. Delete the v1
  operating docs (`ARCHITECTURE.md`, `CLAUDE_CODE.md`, `DESIGN_SELECTION.md`, `HOSTS.md`,
  `IMPLEMENTATION.md`, `PI.md`, `REVIEW_2026_11.md`, `UX.md`, `VALIDATION.md`). Catalog and
  research docs stay, with a note where they describe v1 behavior.

## Unreleased — writing add-ons

- Add four pinned MIT snapshots as opt-in add-ons: `copywriting` and `copy-editing`
  (coreyhaines31/marketingskills), `simple-english` (AminBlg/SimpleEnglish), and conditional
  `writing-clearly-and-concisely` (softaworks/agent-toolkit; its `signs-of-ai-writing.md` is
  CC BY-SA Wikipedia text). Complete upstream trees, root licenses and Git tree identities are
  recorded in `catalog/additions.json`. No profile selects them; `global-core` stays empty.
- Reviewed and not added: `doc-coauthoring` (no license file in its folder),
  `technical-writing` (no canonical upstream), `process-business-writing` (no upstream found),
  and a prose `no-ai-slop` (the ID is the existing UI Skill).
- See [writing add-ons](docs/CATALOG.md#writing-and-diagram-add-ons) and
  [overlap guidance](docs/SKILL_OVERLAP.md#글쓰기).

## Unreleased — behavioral evaluation round 1

- Run T2 round 1 with approval: `verification-before-completion` and `regression-proof`, 3 scenarios,
  with/without the Skill, Codex CLI and Pi (24 runs). Verdict for both: `NO_CLEAR_GAIN`. Codex already
  behaved as the Skills ask; Pi improved in one scenario. `global-core` stays empty. See
  [round 1 results](evals/results/2026-11-29-round1.md).
- Add `evals/fixtures/`, `tools/run_evals.py` and `evals/results/summary.json`; recorded verdicts
  feed `catalog/quality.json` `behavior`.

## 0.7.0 — quality signals

- `catalog/quality.json`: static (T1) results for every Skill against the Agent Skills spec and
  Anthropic guidance (name, description length, body length, outside/missing/chained references,
  backslash paths). 194 PASS, 22 WARN at this commit. `tools/check_catalog.py --write-quality`
  regenerates it; the normal check fails when it is stale. `search` and `addons` show it.
- `veyrix audit --instructions`: read-only lint of a project's `AGENTS.md`/`CLAUDE.md` without
  Veyrix state. Exit 1 when findings exist.
- `evals/`: T2 evaluation rules and round-1 scenarios for `verification-before-completion` and
  `regression-proof`. Not run; `behavior` stays `NOT_RUN`.

## 0.6.0 — selection management commands

- `veyrix add <addon>` and `veyrix remove <addon>` edit only the manifest's `addons` (and, for
  `add`, explicit `--accept-limitations`) at the existing pin. Preview by default; `--apply` writes
  the manifest and owned files in one rollback-protected apply. `remove` drops acceptances that no
  longer match a selected Skill, refuses profile Skills and unselected IDs (`SELECTION`), and both
  refuse a hand-formatted manifest (`MANIFEST_FORMAT`). Works with `--global`.
- `veyrix search <term>...` matches add-on IDs, selected Skill IDs and descriptions at a pin.
- `veyrix outdated <path>... --ref <ref>` compares several pins with one reference, read-only.
  `DIFFERENT` does not claim older: shallow caches cannot prove ancestry.

## 0.5.0 — global instructions

- Add `--instruction-host` (global scope only): render the pinned
  `instructions/global/AGENTS.md` plus the user-owned `~/.agents/AGENTS.local.md` into owned
  copies at `~/.agents/AGENTS.md` and per-host targets (Claude Code rules, ZCode, Pi, OpenCode,
  Antigravity rules with frontmatter). Copies, not links. See
  [Global instructions](docs/GLOBAL_SCOPE.md#global-instructions).
- An existing unowned target stops the whole apply (`HOST_INSTRUCTIONS_EXIST`); edited copies are
  drift (`MANAGED_MODIFIED`); relocated host configuration is refused; size limits are checked.
- The global scope may deploy instructions without Skills. Projects cannot request instructions.
- `catalog/instructions.json` pins template hashes; `tools/check_catalog.py` verifies them.
- `docs/agents/GLOBAL_AGENTS.md` now points to the template instead of duplicating its rules.

## 0.4.0 — explicit global scope for user-level Skills

- Add `veyrix --global init/sync/update/audit/info/doctor/profiles`. State lives in
  `~/.agents/veyrix/`; Skill trees in `~/.agents/skills/<id>`; owned links in
  `~/.claude/skills/<id>` and `~/.zcode/skills/<id>` only for explicit hosts. HOME is never a
  project; one HOME cannot hold both scopes. See [Global scope](docs/GLOBAL_SCOPE.md).
- Project syncs accept a global link only when it matches the global lock's path and target;
  other links in HOME Skill roots keep blocking. Unreadable global state fails closed.
- The same Skill ID in both scopes stops the project with a `SKILL_COLLISION` that names the
  global scope; nothing is replaced automatically.
- Add the intentionally empty `global-core` profile; `global-*` profiles are refused for projects.
- `veyrix hosts` reports global adapters and native readers. Antigravity has no global adapter yet.
- Projects synced by a CLI older than 0.4.0 still block on global links (`DISCOVERY`).

## Unreleased — catalog pruning and engineering overlap rules

- Remove the 20 `Owl-Listener/ai-design-skills` Skills, their add-ons and catalog
  entries (Worpsense items #23–42). Existing pins keep working; `update` to a newer
  pin blocks with `SOURCE_MISSING` until the ID is dropped from `veyrix.yml`.
  See [the removal policy](docs/CATALOG.md#removed-skills-2026-11-28).
- Removing a Skill now also deletes the directories its owned files leave empty
  under `.agents/skills/`. The Skill root and directories with unowned files stay.
- Add warning-only conflict rules `code-simplifier-pair`,
  `completion-verification-criteria` and `plain-code-vs-ponytail`.
- Record the profile composition review; no profile selection changes.
- Global and project AGENTS templates now cover all five hosts; add a Claude Code
  baseline and an `AUDIT` mode for project `AGENTS.md`.

## Unreleased — Superpowers add-ons

- Add 14 individually selectable Skills from the pinned Superpowers 7.0.2
  source. Do not install its plugin, hooks, or companion tools.
- Warn without blocking when both Superpowers plan execution modes are selected.
  No existing profile or add-on is changed.
- Defer `writing-skills` pending redistribution evidence for its bundled
  third-party guide. See [the intake notes](docs/SUPERPOWERS_SKILLS.md).

## Unreleased — Worpsense design add-ons

- Add 32 opt-in Skills with pinned upstream files and licenses. Keep every
  existing profile and add-on unchanged.
- Preserve the malformed upstream Blender and After Effects entrypoints as
  `UPSTREAM_SKILL.md` and add separate Veyrix discovery wrappers.
- Record all 42 article entries, including existing Skills and external or
  hosted features not redistributed, in [the intake notes](docs/WORPSENSE_DESIGN_SKILLS.md).

## Unreleased — implementation-time simplicity pilot

- Project AGENTS authoring prompt: structural rules state the responsibility they
  hold and when they are not needed. Name a reference implementation for the
  ordinary contract when special-purpose code could be imitated.
- Global AGENTS template: prefer the framework's standard mechanism for ordinary
  features, and name the responsibility of each added layer, type or file.
- Add locally authored `plain-code` to the `java-spring-maven` base profile only.
  Existing pins are unchanged; projects receive it after an explicit update.
- Limit `codebase-design` vocabulary to design discussion in its limitation.
- Add the plain-code pilot evaluation design (removed with `plain-code` on 2026-12-08).
  Model-output effect remains NOT_RUN.

## Unreleased — simplicity and architecture add-ons

- Add seven opt-in add-ons without changing any base profile or existing selection.
- Add simplicity guidance to the global AGENTS template. The project authoring
  prompt records structural rules only when project evidence supports them.
  Neither template is installed by sync.
- Preserve six upstream Skills. Adapt Anthropic's Apache-2.0 Code Simplifier
  agent as a Veyrix Skill without registering a plugin, agent or model.
- Document the required companion and conditional workflow for
  `improve-codebase-architecture` in [Profiles](docs/PROFILES.md#simplicity-and-architecture).

## Unreleased — overlapping Skill guidance (2026-11-26)

- Add `catalog/conflicts.json` with three documented contradicting pairs:
  `impeccable` vs `ui-craft`, `no-ai-slop` vs Inter defaults, and
  `create-design-md` vs `taste-design`.
- Report a selected conflict as a warning in `notes` and `conflicts` for
  `init`, `sync`, `update`, `audit` and `info`. Do not block, change exit codes
  or write it to the lock, so normal sync stays `NOOP`. Older pins without the
  file report nothing.
- Check that rules name catalog Skills and that no single profile or add-on
  ships a conflict.
- Add `design-landing-core` and `design-portfolio-core`, each with one direction
  Skill plus `emil-design-eng`. Existing bundles are unchanged.
- Document one-primary-Skill-per-role guidance, 9 TypeUI families and
  JPA/Compose priority in `docs/SKILL_OVERLAP.md`.
- Catalog: 182 Skills, 14 profiles, 187 add-ons. Host runtime remains NOT_RUN.

## Unreleased — Android / Kotlin stack add-ons (2026-11-26)

- Add five opt-in add-ons, each selecting one pinned upstream Skill:
  `navigation-3` and `jetpack-compose-performance` (android/skills),
  `compose-ui-testing-patterns` (chrisbanes/skills),
  `kotlin-backend-jpa-entity-mapping` (Kotlin/kotlin-agent-skills) and
  `kotlin-spring-proxy-compatibility` (Kotlin/kotlin-backend-agent-skills).
- Preserve complete upstream trees byte for byte with root licenses as
  `LICENSE.source.txt`. Record `navigation-3` as an explicit reintroduction of a
  historical `EXCLUDE v0.1` decision.
- Keep `swift-concurrency` deferred and `swiftui-expert-skill` excluded after
  re-review. Leave all base profiles and existing add-ons unchanged.
- Document that five design use-case add-ons deploy the same three Skills.
  Mark the add-on total in `docs/DESIGN_SELECTION.md` as a historical count.
- Catalog: 182 Skills, 14 profiles, 185 add-ons. Host runtime remains NOT_RUN.

## 0.3.0 — Claude Code and CLI review (2026-11-13)

- Add explicit `claude-code` host support with individual owned relative links
  from `.claude/skills/<id>` to `.agents/skills/<id>`. Reuse link ownership,
  rollback, audit and removal without changing legacy targets or source pins.
- Detect Claude directory/file-based command collisions, including legacy
  commands, missing/malformed frontmatter and `CLAUDE_CONFIG_DIR` roots.
- Add project-independent, network-free `veyrix hosts`; include CLI version in
  `info` so CLI installation and project catalog revisions stay distinguishable.
- Check declared Skill companions in runtime resolution before project writes.
- Batch Git object reads with size/type/hash/LFS checks and a bounded LRU cache.
  Preserve all addition inventories and unselected-source integrity checks.
- Add 28 behavior/protocol tests, including all 32 combinations of five hosts.
  Real Claude and other host sessions remain NOT_RUN.
- Preserve all 175 Skill snapshots, 178 add-ons and 14 profiles. No MCP or global
  configuration installation is performed. See docs/REVIEW_2026_11.md.

## Unreleased — shared ZCode and Antigravity hosts

- Add opt-in `skills-only` deployment with explicit repeatable `--host` adapters.
  Keep legacy Pi/OpenCode/OMO targets and schema-1 normal sync unchanged.
- Share complete `.agents/skills` trees. Antigravity uses native discovery;
  ZCode uses owned per-Skill relative links, not duplicate copies.
- Track links separately in schema-2 lock/receipt state. Preview, audit, restore,
  remove and roll back only owned paths. Block changed links, foreign ownership,
  host-root duplicates and unsupported link creation without automatic fallback.
- Reuse profiles/add-ons, exact pins, existing wrappers and OMO reconciliation.
  Document official discovery contracts, explicit conversion, platform alternatives
  and manual host-loading checks. Actual host loading remains NOT_RUN.

## Unreleased — independent design selection

- Add 50 minimal design add-ons and an index covering all 128 design-suite Skills.
  Emil, Taste, UI Skills and Vercel references can be selected independently.
- Preserve all existing bundles/aliases and actual UI Craft/Stitch companions.
  Keep all 171 Skill snapshots, 14 profiles and CLI runtime unchanged.
- Validate minimal selections and test both targets for Taste-free Emil install,
  same-pin changes and old-pin bundle conversion without restoring deleted Taste.
- Document manifest-first updates; never hand-edit managed files, lock or receipt.

## Unreleased — explicit frontend design suite

- Add 119 complete design snapshots, including 67 TypeUI styles, eight UI Skills,
  29 UI Craft entries, Impeccable, UI/UX Pro Max, Frontend Design, interface polish,
  Superdesign, two gstack design reviews, unslop-ui, Expo motion, Vercel native and
  five Stitch references. Preserve all existing 52 Skill bytes and selections.
- Add 15 documentation-only ordered recipes, 97 opt-in add-ons, and explicit
  frontend-web / react-native-expo profiles. No automatic activation or installer.
- Record complete upstream tree/blob provenance and source supplements; use
  labelled namespace/host wrappers for colliding or non-portable identities.
- Add static provenance negative checks and isolated real CLI coverage for both
  targets, NOOP/audit, ownership and conditional acceptance. Keep host evidence
  NOT_RUN; document runtime/engine/license-evidence limits.

## Unreleased

- Add explicit `--target pi` initialization and Pi-native prompt templates.
- Reuse the existing `.agents/skills` catalog without Pi extensions or OMO
  integration. Preserve `opencode-omo` as the default for older manifests.
- Add ownership-safe legacy-to-Pi and Pi-to-legacy target conversion with tests.
- Document local Pi adoption, unchanged source pinning and host verification limits.

- Add the frozen essential UX only: installed-source init pinning, profile/add-on
  discovery, cache-only doctor diagnostics, and actionable blocked responses.
- Add opt-in `engineering-quality`, `regression-proof`, and `security-review`
  Skills for fixer/oracle without changing OMO orchestration or base profiles.
- Add user-owned global AGENTS guidance and a project AGENTS authoring prompt as
  documentation only; Veyrix never manages those files.
- Preserve the historical 95 migration decisions and track the three new Skills in
  a separate additions catalog with exact Git blob identities.
- Move the project-local ownership receipt and transient apply lock under
  `.agents/veyrix/`; fresh projects no longer create a separate `.veyrix/` directory.
- Enrich `java-style` with a bounded set of framework-neutral Java conventions
  from the reviewed agent-reference `java-coding-standards` source while preserving
  original source hashes separately from locally adapted deployed bytes.
- Strengthen `java-style` after real OpenCode usage: prefer established helper/library
  primitives, clarify constant/protocol-literal extraction, and require a final
  integrated changed-code style closure; completion verification now requires loaded
  Skill closure evidence before claiming compliance.
- Comparative model-output evaluation remains intentionally deferred.

## 0.1.0

- Recover preserved catalog and add the first working repo-cache configurator.
- Add explicit language profiles/add-ons; pin source independently of CLI install.
- Deploy complete Skills and three commands with owned-file hashes and safe OMO
  skills_add reconciliation, previews, collision checks, recovery and NOOP sync.
- Document all 95 migration decisions, retained upstream limitations and deferred
  Kotlin/Swift/Flutter snapshots. Preserve 44 seed Skill directories byte-for-byte.
- Keep all global/user/application/AGENTS/APM ownership outside automatic changes.
- Add actual local-Git/CLI tests and catalog regression checks. Host use remains
  unverified; repository CI is not comparative model-quality certification.
