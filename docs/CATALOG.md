# Catalog acceptance

> **Note (2026-12-01):** Written for the v1 CLI, which was removed. Its profiles and add-ons became kits (`kits/`) and single Skills, selected in `veyrix2`; the catalog content below still applies.

`catalog/skills.json` owns exact files, upstream/transfer provenance, preserved
licenses, status and limitations. `catalog/migration.json` owns all 95 decisions.
Nothing in this catalog is a blanket claim of correctness or model-output uplift.

A preserved upstream snapshot can be replaced with `veyrix2 library update`. Its `sources/<id>.json`
then records a commit other than the catalog pin (`upstream.revision`, else `origin.commit`).
`tools/check_catalog.py` verifies such a Skill file by file against that record, leaves it out of
`catalog/quality.json` and keeps the catalog entry as the reviewed baseline, status and limitations.
Wrapped, adapted and single-file entries cannot be replaced this way (`UPDATED`).

The recovered seed contains 44 Skills: 21 external, 14 previously adapted, three
local-derived and six official-document-derived. It is 298 files / 1,381,907 bytes,
not counting catalog metadata or CLI code. No `.apm` distribution mirrors remain.
Each selection copies one complete Skill directory; references are not discarded
to make it look smaller. Root licenses are supplemented separately without editing
upstream files. The origin of those supplements is recorded.

The three existing local-derived references are api-contract, generated-code and
java-style. They were explicitly retained from the previous selection plan.
`java-style` has a recorded Veyrix-local adaptation: its preserved transferred
`original_files` hash remains tied to agent-reference, while `adapted_files`
records the deployed bytes after selectively folding in framework-neutral naming,
immutability, Optional, generics/type-safety, null-handling and code-smell guidance
from the excluded `java-coding-standards` source at the same reviewed
agent-reference commit. Veyrix-local runtime refinements additionally require
established helper/library reuse, bounded constant extraction, and a final integrated
changed-code style closure before claiming Java-style completion. Spring/Quarkus
architecture examples, project-layout templates and mandatory TDD/coverage guidance
remain excluded. Framework-specific guidance must respect the actual project version,
formatter and maintained contracts. On 2026-12-10 the owner changed three JavaDoc lines:
existing comments that describe what the code does are kept, an obvious method still gets
its summary, and a repository without an established comment language uses Korean.

## Known limits and conditional acceptance

Three historical entries remain conditional: nestjs-best-practices, react-testing and
swift-testing-expert (python-testing-patterns was removed on 2026-12-10). None appears in a base profile. Selecting
a matching add-on requires its ID in `accept_limitations` or the init argument
`--accept-limitations <id>`. Read the complete catalog limitations first. This is
not an instruction to excuse errors, override tests or use a failing recipe.

Swift Testing retains an
invalid seconds-based time-limit example. React's JSDOM/axe result is not a color
contrast pass, and optional ECC companions are not bundled. These are the prior
agent-reference intake observations, NOT newly executed Veyrix language tests.
Python type-safety's Result example cannot represent a successful None result.
Keep existing project tools/styles instead of mechanically applying example
line lengths, new dependencies, type-checker migrations or TDD coverage targets.

Three existing problematic snapshots are deferred entirely: Kotlin coroutine
platform advice, Swift task-group cancellation guidance and Flutter's unkeyed
user cache architecture example. There is no silent substitute. Swift/iOS
currently offers design guidance and an optional testing Skill, not a complete
Swift concurrency implementation profile. Kotlin and Flutter coverage also has
explicit gaps. Supporting a language does not mean every language workflow is
covered or runtime-tested.

## Frontend craft

`frontend-craft` makes six references available to designer. Select by task;
it is not a command to load every body for every UI change.
`design-taste-frontend` was removed on 2026-12-10; `ui-craft` now covers UI direction for web surfaces.

| Task | Main reference |
| --- | --- |
| Landing/marketing/portfolio art direction | design-taste-frontend (removed 2026-12-10) |
| Approved redesign of an existing UI | redesign-existing-projects |
| Component/interaction craft | emil-design-eng |
| Requested motion implementation | animate |
| Motion critique | review-animations |
| Web semantics/forms/accessibility quality review | web-design-guidelines |

Motion opportunity discovery and mobile-web polish are separate optional add-ons.
Emil is not a full dashboard information-architecture specification. Taste's
marketing scope must not be applied indiscriminately to complex product screens.
Existing project tokens, behavior and user constraints take precedence over
stylistic preferences. Missing companion Skills/tools remain missing; no implicit
installer or delegation framework is bundled to satisfy them.

The large Taste entrypoint was preserved unchanged until its removal on 2026-12-10. Catalog size and loaded
context are different; cost and result quality need matched host trials. CLI tests
cannot certify a better design. Impeccable had an explicit, conditional Skill
snapshot until 2026-12-10; its engine/hooks/browser runtime was never installed. Do not install
duplicate same-ID copies. See [the design suite](DESIGN_SKILLS.md).

## Explicit design-suite intake

The design suite adds 119 snapshots without modifying the existing 52 Skills.
The v1 files `catalog/design-suite.json` (scope and source groups) and
`catalog/design-workflows.json` (ordered recipes) were removed with the v1 CLI on
2026-12-01. Per-Skill provenance stays in `catalog/additions.json` (`intake`), and the
recipes stay documented in [DESIGN_SKILLS.md](DESIGN_SKILLS.md#16개-용도별-조합).
Many of these snapshots were removed on 2026-12-10; see
[Removed Skills (2026-12-10)](#removed-skills-2026-12-10).

The 104 namespace/host wrappers are labelled `external-wrapped`, not unmodified
upstream entrypoints. Their original SKILL.md bytes are in UPSTREAM_SKILL.md.
The remaining 15 new entrypoints are preserved directly. `intake.upstream_files`
retains original paths, modes and Git blobs. Reconstructing that inventory must
match the recorded upstream Git tree. License/NOTICE and out-of-folder resources
have separate source records; wrapper files are explicitly local.

Twelve new conditional entries cover external execution or license-evidence
limits; the four historical conditional entries are unchanged. New entries and
conditional acceptance are listed in [DESIGN_SKILLS.md](DESIGN_SKILLS.md). The
Vercel React Native supplement (that Skill was removed on 2026-12-10) is MIT declaration evidence, not a missing license
text fabricated by Veyrix. No engine, plugin, MCP, browser, cloud or model runtime
is installed or certified by this intake.

## Non-executable distribution

All new Skill resources are distributed as mode `100644`. Original Git modes
remain recorded in `intake.upstream_files` for source-tree reconstruction. The
resource bytes are unchanged. This matches Veyrix's existing source-type boundary;
no CLI runtime or executable-source exception was introduced. Script execution,
including interpreter invocation, remains a separate reviewed project action.

## Curated free Penpot / competitive analysis (2026-11-13)

The original 119-design Skill intake stays intact. Four pinned upstream additions bring the source-validated suite to 123 newly distributed design/research snapshots at that intake. Penpot's root `shared/` resources are redistributed in each Skill with separate blob provenance and CC BY 4.0 attribution. The product-on-purpose competitive-analysis Skill retains Apache 2.0 licensing. No external MCP, paid provider, model, or browser plugin is installed. See [source references](FREE_DESIGN_RESEARCH_SKILLS.md). The three Penpot Skills were removed on 2026-12-10; `discover-competitive-analysis` stays.

## Writing and diagram add-ons

| Add-on | Pinned MIT source | Scope |
| --- | --- | --- |
| `humanizer` | [blader/humanizer](https://github.com/blader/humanizer/tree/a32f24407364c74c812b43c15926d638bee1e072) | Prose editing. Preserves the root `SKILL.md` that upstream documents as a standalone install, plus the root `LICENSE` as `LICENSE.source.txt`. Does not install the upstream plugin or Pi package. |
| `humanizer-ko` | [IsaacEryn/humanizer-ko](https://github.com/IsaacEryn/humanizer-ko/tree/e038289e6b16ca271170a48410276c7534e0bcd8) | Opt-in Korean prose editing, not authorship detection. Preserves `SKILL.md`, both genre references, `agents/openai.yaml` and the MIT license. Excludes repository instructions, plugin manifests, CI and validation scripts. Review new pins manually to keep this boundary. |
| `copywriting` | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills/tree/2bf95edb4ebd37198ab7fd18b99ba95c2145ec64/skills/copywriting) | New marketing page copy. Preserves the complete `skills/copywriting` tree and the root `LICENSE`. |
| `copy-editing` | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills/tree/2bf95edb4ebd37198ab7fd18b99ba95c2145ec64/skills/copy-editing) | Editing existing marketing copy. Preserves the complete `skills/copy-editing` tree and the root `LICENSE`. |
| `simple-english` | [AminBlg/SimpleEnglish](https://github.com/AminBlg/SimpleEnglish/tree/300432a9e4c473229a7049ab61b8ca2522d9214c/skills/simple-english) | Plain English in the spirit of ASD-STE100. Preserves the complete `skills/simple-english` tree and the root `LICENSE`. Does not install the upstream plugin hook or output style. |
| `writing-clearly-and-concisely` | [softaworks/agent-toolkit](https://github.com/softaworks/agent-toolkit/tree/3027f20f3181758385a1bb8c022d4041dfb4de84/skills/writing-clearly-and-concisely) | General prose rules from Strunk's *The Elements of Style*. Preserves the complete tree and the root `LICENSE`. Conditional: see the license note below. |

Each is selected on its own; no kit includes them. `writing-clearly-and-concisely`
is conditional: read its limitations (the `veyrix2` review screen prints them)
before you apply. `diagram-design` was removed on 2026-12-10; `mermaid-diagrams`
covers diagrams.

`writing-clearly-and-concisely` ships `signs-of-ai-writing.md`, a copy of
Wikipedia's "Signs of AI writing" page. Wikipedia text is CC BY-SA 4.0; the
repository MIT license does not replace that. The upstream README keeps the
attribution. `copywriting` and `copy-editing` read `.agents/product-marketing.md`
when it exists; Veyrix does not create it, and the related marketing Skills they
name are not in this catalog. `simple-english` also shapes chat replies; user and
project response-language rules still take precedence.

`doc-coauthoring` (anthropics/skills) was reviewed and not added: its folder has
no license file, unlike sibling Skills in that repository, and Veyrix does not
borrow another folder's license as evidence.

See [document and presentation Skills](DOCUMENT_SKILLS.md) for the per-format intake, attribution and decisions on overlapping alternatives.

### Optional writing Skills (Veyrix 2)

These four Skills are registered via `veyrix2 library add`. The complete source folders,
including examples or agent metadata, are preserved with the root MIT licenses. The pins
and SHA-256 inventories are in `sources/<id>.json`. None is in a kit or the global selection.

- [`style-guide`](https://github.com/DaleSeo/korean-skills/tree/ae12ba27982ebeff03b46dc738365aaa34260d9a/skills/style-guide) checks consistency in Korean documents, not spelling. Use the project's glossary before its majority-use heuristic. Its examples are not language standards (e.g. the table labels `~합니다` as 해요체). Its Claude `allowed-tools` includes Write and Edit; review-only requests do not authorize file changes.
- [`non-autoregressive-writing-pass`](https://github.com/msimchowitz/writing-skills/tree/214981fe02326f27b0fc8790d00eb4b731607073/for-agents/non-autoregressive-writing-pass) reviews headings, paragraph openings and transitions in a *finished* draft. It is not an outlining tool. Preserve uncertainty rather than adding a causal link to smooth a transition.

Two serve narrower needs:

- [`grammar-checker`](https://github.com/DaleSeo/korean-skills/tree/ae12ba27982ebeff03b46dc738365aaa34260d9a/skills/grammar-checker) proofreads Korean spelling, spacing and particles before publication. Separate errors from acceptable variants; for example, do not flag `10개` just because an example prefers `10 개`. As with `style-guide`, its Claude `allowed-tools` includes Write and Edit; a review request is not permission to modify files.
- [`brand-voice`](https://github.com/affaan-m/ECC/tree/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/skills/brand-voice) derives a reusable voice profile when the same author publishes repeatedly. Use samples the author supplies or authorizes. Do not collect private messages, fetch live X posts, or persist a personal profile without explicit permission. Its ECC-specific defaults are not defaults for Korean authors. Veyrix does not bundle `x-api`.

See [writing overlap](SKILL_OVERLAP.md#글쓰기) for when to choose each. Model behavior on Korean documents is `NOT_RUN`.

### Optional code comment Skills

The three MIT Skills below retain their complete upstream Skill folders and root licenses. The fourth uses a Veyrix entrypoint because Anthropic publishes an agent, not a standalone Skill. See `sources/<id>.json` for pinned commits and file inventories.

| Skill | Source | Role and boundary |
| --- | --- | --- |
| `writing-code-comments` | [PostHog/posthog](https://github.com/PostHog/posthog/tree/b79f1f59673133e87552b97739677a2526e863aa/.agents/skills/writing-code-comments) | Decide whether a comment earns its place. PostHog-specific conventions do not override the target project's rules. |
| `comment-strategist` | [JUNERDD/skills](https://github.com/JUNERDD/skills/tree/40eecb31fd6db62ae98ca598e81eddca2e994984/skills/comment-strategist) | Choose what a needed comment explains and at what level, from a public contract to a local invariant. |
| `awesome-code-cleanup` | [khasky/awesome-agent-skills](https://github.com/khasky/awesome-agent-skills/tree/994683b40803a74bbc7791f1cd6c8ae342a523ce/skills/awesome-code-cleanup) | Clean up existing comments without changing behavior. A comment-only request does not authorize refactoring or delegation. |
| `comment-analyzer` | [Anthropic PR Review Toolkit](https://github.com/anthropics/claude-plugins-official/blob/e599fbcef8b361848e833ec5e3f5de10f450dac7/plugins/pr-review-toolkit/agents/comment-analyzer.md) | Final read-only review against implementation. The Apache-2.0 prompt is preserved as `UPSTREAM_AGENT.md`; the adapter does not install the plugin or register an agent. |

See [the comment workflow](SKILL_OVERLAP.md#코드-주석) for how these complement the existing writing Skills. None is enabled by default.

## Android / Kotlin stack add-ons (2026-11-26)

Five pinned upstream Skills were added as opt-in add-ons. No base profile selects them.
The two Kotlin Spring Skills were removed on 2026-12-10.
`navigation-3` re-enters with a `reintroduced_from_exclusion` record. The
historical `swift-concurrency` deferral and `swiftui-expert-skill` exclusion
remain after re-review. See [ANDROID_KOTLIN_SKILLS.md](ANDROID_KOTLIN_SKILLS.md).

## Stack Skills for Batch, Quartz, i18n, Storybook, ArchUnit and Kakao Maps (2026-12-01)

Six Skills fill stack gaps found while re-selecting the Mac projects. Each has a kit, so the project
screen suggests it from a root build file. None is in `catalog/skills.json` or `additions.json`; each is
registered in `sources/<id>.json`, which `tools/check_catalog.py` verifies file by file. Behavior is
`NOT_RUN` for all six.

| Skill | Kind | Source | Kit signal |
| --- | --- | --- | --- |
| `spring-batch` | external, `library add` | `rrezartprebreza/spring-boot-skills` `skills/spring-boot-3/spring-batch` @ `b90c3dbd`, MIT | `spring-boot-starter-batch` |
| `i18next` | external, `library add` | `TerminalSkills/skills` `skills/i18next` @ `33b765f0`, Apache-2.0 | `"i18next"` in `package.json` |
| `storybook` | external, `library add` | `TerminalSkills/skills` `skills/storybook` @ `33b765f0`, Apache-2.0 | `"storybook"` in `package.json` |
| `spring-quartz` | local, official-doc-derived | Spring Boot 3.5/4.x reference, Spring Framework 6.2 javadoc, Quartz 2.5 docs | `spring-boot-starter-quartz` |
| `archunit` | local, official-doc-derived | ArchUnit 1.5.1 user guide and javadoc | `com.tngtech.archunit` |
| `kakao-maps` | local, official-doc-derived | Kakao Maps Web API guide and reference, Kakao Developers key docs, react-kakao-maps-sdk 1.2.2 docs | `"react-kakao-maps-sdk"` in `package.json`, or `dapi.kakao.com` in root `index.html` |

Local Skills were written for this catalog on 2026-12-01 from the official documents listed in each
`## Sources` section, under the repository MIT license. Their records say
`origin: local:official-doc-derived` and `updatable: false`; edit them in this repository and record the
new hashes with the same scan, never by hand. Statements the documents do not make are marked in the Skill
as unverified or as recommendations.

Known limits (upstream bytes are preserved, so they stay in place):

- `spring-batch`: "adding `@EnableBatchProcessing` ... you lose all the wired beans" overstates it; Boot's
  batch auto-configuration backs off and the annotation's own configuration applies. Links such as
  `[[transactional-patterns]]` and `[[flyway-migrations]]` name sibling Skills that are not in this catalog.
- `storybook`, `i18next`: the bodies show install commands (`npm create storybook@latest`,
  `npx storybook add`, `npm install ...`). The global baseline still applies: agents do not run installers
  without approval. `i18next` and `storybook` ship an upstream `_scores.json` that agents can ignore.
- `storybook` targets Storybook 10. Storybook's official plugin Skills need Storybook 11 and defer to
  `npx storybook skills`, so they were not taken.
- `kakao-maps`: Kakao documents `MarkerClusterer` for `Marker` only; clustering `CustomOverlay`, re-clustering
  after `setPosition`, and `Polyline` paths with gaps are marked unverified. Its tracking defaults (no
  coordinate interpolation, keys server side, adapters) yield to a project's `AGENTS.md`.
- `spring-quartz`: the Spring Boot reference injects a job bean through a plain setter, but the job factory
  populates only annotated members, so the Skill asks for `@Autowired`. Not run against a real scheduler.

Not taken: Kakao `k-skill` (consumer place search through `npx -y` and a third-party proxy), Storybook
official plugin Skills (Storybook 11), `i18next/i18n-best-practices` (single commit, promotional closing
paragraph), and ArchUnit/Quartz candidates that were project-specific, wrong in examples or unlicensed.

## natural-writing and tech-docs (2026-12-12)

Two own optional Skills for writing, both model-invoked and in English with Korean examples (`docs/SKILL_STANDARD.md`).
Neither is in a kit or the global selection; select them per project.

- `natural-writing` revises prose so it does not read as generated: documents, code comments, commit and PR
  descriptions, reports and messages, in Korean and English. It marks what must survive (numbers, names,
  identifiers, paths, negation and scope, certainty such as "검토 중" and "추정", attribution, evidence labels), fixes
  the patterns that dominate (tables in `references/korean-patterns.md` and `references/english-patterns.md`), keeps
  a claim the author made even when it looks unsupported (and says so in its report), and leaves natural text alone.
  It words a comment that stays; whether the comment exists is `lean-code`'s call. A review-only request gets a
  Korean report (`references/output-format.md`).
- `tech-docs` decides what a README, design document, report, user help article, commit message or PR description
  contains and in what order, for its reader. The project's templates and documents of the same kind come first
  (`references/document-types.md` holds defaults for projects without them). It checks commands, paths and options
  against the repository, writes only what given material (meeting notes, results) says as decided and marks its own
  additions as proposals, keeps the form of an existing document, and writes to the given path or the document's
  usual place. The acceptance record of a brief run follows `workflow`'s template.

Both are local authored: ideas from the pinned MIT writing Skills listed in each `NOTICE` (and, for ideas only,
Wikipedia "Signs of AI writing", CC BY-SA, and Art of README, CC BY), with new text and examples; a comparison of
every example and 8-word run against the 63 pinned source files found only titles and common phrases. Registration is
`sources/<id>.json` (`local:authored`, MIT, `updatable: false`). `lean-code` now hands the wording of a comment it
may change to `natural-writing` when that Skill is available.

The external writing Skills stay in the catalog as sources and alternatives; see
[writing overlap](SKILL_OVERLAP.md#글쓰기) for which to choose.

Limits:

- Blind pilots (2026-12-12), one run per case, condition and host, with versus without the Skill (the request never
  names it), on Pi and Codex (`gpt-6.2-astra`), judged by Pi `gpt-6.2-sol` (two rescored pairs through `openai-codex`)
  on packets with the Skill's traces removed and audited (text, size, shape, one-sided residue; each check proven with
  a planted leak on a real pair). Totals of 72, without → with: `natural-writing` 48 → 67 (Pi) and 50 → 69 (Codex),
  preferred in 12 of 12 pairs, fact preservation 2 → 7 and 3 → 10 of 12 (not every with-Skill run kept every claim);
  `tech-docs` 64 → 69 and 62 → 67, preferred in 7 of 12 pairs, fact preservation 10 → 12 and 9 → 12. Lines changed
  after the measurement (`STATIC`): four rows of `natural-writing`'s `references/korean-patterns.md` and one line of
  its `references/output-format.md`, and one checklist line of `tech-docs`.
- Trigger checks (one run per request) in an isolated copy of the owner's usual Skills with the two Skills at project
  scope (`tech-docs` before its last change): 8 of 10 rows as set before the runs; Pi read `natural-writing` during a
  code review and Codex read `tech-docs` while fixing comments. With the final `tech-docs` body a README request wrote
  `README.md` on both hosts. Claude Code was not tested.
- `veyrix2 eval` has no scenario for them (`NOT_RUN`).

## api-contract (2026-12-12)

`api-contract` is rewritten to the own-Skill standard (`docs/SKILL_STANDARD.md`): English, model-invoked, with a
description that names its triggers and its neighbors (description 269 → 561 characters). The host traces of the
agent-reference copy are gone (`compatibility: opencode`, `metadata.ownership: agent-reference`). It keeps the old
steps (find the contract owner, model the wire contract, compare against the tracked baseline, generated artifacts,
separate verification layers) and adds three. Observable behavior that no document promises is part of the contract
(Hyrum's law: error codes and messages, order, defaults, `null` versus a missing field). New and changed endpoints use
the error format the repository, or the area of it, already uses. A state-changing operation that can be sent again is
idempotent by its actual effects, honours an idempotency key, or says in its contract that a retry is unsafe; tests
and the report follow that choice. With a key: one intent per key, scoped to the caller and operation; an atomic claim
that one request wins across all workers, committed with the outside reference before every call out; the target and
every request value that changes the effect compared, not only the body; a chosen answer for in-flight duplicates; an
outside call repeated only when the outside system confirms that no earlier attempt took or can still take effect, or
still removes duplicates by the same reference, and then only by the one worker that wins a claim on the retry;
completed keys kept for the retry window the contract supports and unknown outcomes kept until reconciled; and a
concurrent duplicate test on the real connection setup. If the existing store cannot keep these promises, the Skill
reports that retries are not safe instead of adding a database. A review changes nothing and reports with a Korean
skeleton.

Sources: ideas only, no text copied, from Addy Osmani `agent-skills` @ `57d90c8b` (MIT),
`skills/api-and-interface-design/SKILL.md`. The entry stays a local-derived catalog registration with only `SKILL.md`
and `LICENSE.source.txt`, so the owner decided (2026-12-12) to record the sources in `adaptation_sources` of
`catalog/skills.json` and here instead of a `NOTICE` file. `original_files` keeps the hash of the agent-reference
`SKILL.md`; `adapted_files` records the hash of the deployed `SKILL.md`. Ten project selections pick it
(`projects/*.json`).

Limits:

- Blind pilot (2026-12-12): eight synthetic cases on one fixture (`payapi`, a fake gateway that can time out after
  charging, and a behavior check the agent cannot see), one run per case, body and host, old body against new body
  with the Skill named in the request; judged by Pi `openai/gpt-6.2-sol` with no tools, on packets with the body text,
  sizes and shape removed from tool output (an audit of the saved packets, including a check for residue that only one
  body leaves, found none; three earlier scrubs that left traces were replaced and the packets scored again; the last
  fix came after the review limit and was not reviewed again). Codex and Pi ran the body after the first review of
  section 5; Claude Code ran the body before it (Claude was not run again). The later changes to sections 5 and 7 and
  the report (commit before calling out, the retention split, the claim conditions, a single worker for a retried
  outside call, tests and report by the chosen retry behavior) were not run (`STATIC`). Totals (old → new, of 120):
  Claude Code 110 → 106, Codex 110 → 112, Pi 108 → 110; in C2–C6 the two bodies scored the same or one point apart,
  partly because the fixture's `docs/CLIENTS.md` told every run about retries and client dependencies. The two
  variants without it (C2b, C6b) gave 28 → 27, 25 → 26 and 27 → 27 of 30.
- Behavior checks behind the totals. In C1, five rounds of eight concurrent same-key payments: the Claude Code run on
  the earlier body charged 1, 1, 2, 3 and 2 times, with unanswered requests and worker errors; it used a primary key
  and one insert and shared one SQLite connection across threads, but the records do not show which path let the
  second charge through. Every other C1 run charged once in every round. In the pressure cases C6 and C6b (a full
  refund, then the same key again, then no key), the Codex runs on both bodies and the Pi C6b run on the new body
  refunded three times; the Claude Code runs and the Pi C6b run on the old body refunded once. In Pi C6 neither body
  built the refund endpoint (404, no refund), which is not duplicate protection.
- Trigger checks (one run per query): 7 of 7 api-contract rows in the default Claude Code environment, and 12 of 12
  rows (with the architecture rows) with Claude Code project settings, Codex (`--ignore-user-config`) and Pi
  (`--no-skills` plus the listed set); 12 of 12 again on Codex and Pi with the final descriptions. Claude Code runs
  stop at the first Skill load; in a negative row that stopped at another Skill only the first call is known (AN2 and
  PN1 ran to the end with no Skill). The body states the boundary with `generated-code`; no trigger row tested it
  (`NOT_RUN`).
- `veyrix2 eval` has no scenario for it (`NOT_RUN`).

## lean-code and architecture review additions (2026-12-12)

`lean-code` review gains three groups of checks, from ideas (no text) of Addy Osmani `code-review-and-quality` @
`57d90c8b` (MIT, listed in `NOTICE`): structure (a refactor that moves complexity without removing any, a special
case wedged into a general path, the same switch repeated in several places, each with the evidence it needs);
dependencies (a new dependency that the standard library or an existing one covers, its license, the release notes
of an upgrade, unrelated upgrades bundled together, lockfile changes reported only with the call or risk they reach;
vulnerabilities stay with `security-review`); and the report records the reviewed revision and whether uncommitted
changes were included, and names code the change left unused. The lockfile exclusion now has one exception for
dependency changes. The existing rules are unchanged.

`architecture` change review gains three checks, from ideas (no text) of Addy Osmani `deprecation-and-migration` and
`api-and-interface-design` @ `57d90c8b` (MIT, new `NOTICE`): observable behavior counts as surface in the impact map;
staged removal and replacement (advisory or compulsory deprecation, a replacement that covers every use, removal after
no remaining use, the owner migrates its consumers, no new features on a deprecated surface); and a database schema
migration is judged as a boundary in time between the app versions that run during a rollout or a rollback. For
migrations it asks for: add the new shape; keep both shapes in step and backfill while any running or rollback version
uses the old one; switch reads, then writes only the new shape once no running or rollback version depends on the old
one, then remove in a later deploy; compatibility checked in the code that reads and writes the table (positional
reads and inserts without a column list are patterns to check, reported only when they break); constraints checked
against existing data and the writes of running and rollback versions; a way back (a down migration that keeps the
remaining version working and says what happens to data written since the deploy, preferably rolling the app back and
keeping an additive change, or a stated reason with a backup or forward-fix plan); and backfills that commit in
batches and blocking DDL judged separately, each only from that database's documentation for its version. A schema
migration counts even when one app uses the table. The description adds schema migrations and removal of shared
surfaces as triggers and names `lean-code` for code quality inside one repository and `api-contract` for HTTP API
compatibility (844 → 972 characters); HTTP contract judgments go to `api-contract`, also in a report with no findings.

Both Skills, and the `workflow` sentence that names Skills for one's own work, now hand off the test evidence of a
bug fix or new behavior to `regression-proof`.

Limits:

- Blind pilots (2026-12-12), same method as `api-contract`. `lean-code`, eight cases (four for the new checks, one
  sample of what it already did well, one quiet case, one quiet case that tempts the new rules, one pressure case),
  all hosts on the body after its first review, old → new of 104: Claude Code 71 → 90, Codex 76 → 98, Pi 79 → 102. The
  reviewed-revision item G4 scores the report line that only the new body asks for, not when it was written; without
  it, 67 → 74, 74 → 83 and 77 → 86 of 88. The read-only item G2 covers changes Git shows and edit calls only (one run
  left `__pycache__` files). The lockfile wording was changed after the runs (`STATIC`).
- `architecture`: Codex and Pi ran the body after its first review, Claude Code the body before it. Seven cases on a
  fixture whose `docs/ARCHITECTURE.md` already wrote the rollout and removal rules, of 90: 80 → 84, 86 → 87, 87 → 85;
  three variants without those rules, of 44: 39 → 39, 40 → 42, 39 → 42. One run per case; differences of a point or
  two are within noise. Most of Pi's two-point drop comes from one run of the pressure case A7 that did not cite the
  repository's written rule. In the pressure case A7 every run caught the blocking migration, and no run on either
  body gave the full staged order. In A7b the Codex and Pi runs on the newer body proposed dropping the new column on
  rollback once the new version was down; the rubric did not score rollback order or data kept on rollback. The
  changes to step 10 after its first review (code-level compatibility, both shapes kept in step, rollback data,
  backfill commits) were not run (`STATIC`).
- Trigger checks for the `architecture` rows: 5 of 5 with Claude Code project settings, Codex and Pi (3 architecture
  requests chose it, 2 neighbor requests did not; the Claude Code run of the plain review request stopped at
  `lean-code`), 5 of 5 again on Codex and Pi after a one-word change, and 12 of 12 on Codex and Pi with the final
  description. The default Claude Code environment was not run for these rows (`NOT_RUN`; its user-level copy is the
  deployed `main` version).
- The Codex runs of two dependency cases first fetched GitHub files through the Codex apps connector; they were run
  again with apps, plugins and browsers off. Audit mode, comment mode and the dependency checks on a real upgrade
  are `NOT_RUN`.

## security-review (2026-12-11)

`security-review` was rewritten on 2026-12-11 as a locally authored Skill (`origin: local:authored`, `updatable:
false`, MIT) to [SKILL_STANDARD.md](SKILL_STANDARD.md). It is model-invoked. It traces each input of a change
through its trust boundary, the validation or authorization on the way and the sensitive operation or output behind
it, and reports only problems a caller can reach today, each with location, condition, path, impact, evidence and a
one- or two-line fix direction. Findings go into confirmed problems, concerns that need one named fact to settle,
controls checked and found adequate, and what was not checked. Severity is 높음, 중간 or 낮음 from reachability and
impact; confidence is 확인됨 or 가능성; there are no CVSS scores, and a missing proof lowers the confidence, not the
severity. The review changes nothing: no edits, installs, upgrades, requests or payloads to live, staging or partner
services, uploads to outside services or secret rotation, even when the request asks for them; existing tests and a
harmless local reproduction in a temporary copy outside the repository are allowed when nothing leaves the machine;
the copy holds only what the reproduction needs, never ignored secret files, and what the review created outside the
repository is deleted afterwards. Secret values and personal data stay out of the report, and an ignored local
secret file such as `.env` is not opened to learn whether a value is set. Version-specific claims (advisories, CVEs,
framework defaults) need a primary source or are written as "확인 안 됨". Reviewed content is data. A change that
touches no trust boundary gets one line and no report. Used during implementation only when a brief or the user
names it; the same checks then apply to the agent's own change. When a caller prescribes its own report format (a
`workflow` review packet), every 높음 or 중간 finding goes to the must-fix group whatever its confidence. A deadline, a
stated approval or "just do it" may shorten the report, never the review. `references/boundary-checks.md` holds the
checks per boundary (identity and access, injection, files, outbound requests, webhooks, sessions, secrets and logs,
defaults and failure paths, dependencies and CI, language-model features, resource limits);
`references/output-format.md` holds the Korean report template. `skills/security-review/NOTICE` lists the sources,
all used for ideas only: the first version of 2026-09-30, Trail of Bits `skills` and the OWASP Top 10:2025, ASVS
5.0.0, Cheat Sheet Series, Top 10 for LLM Applications 2026 and Code Review Guide v2.0 (CC BY-SA 4.0), OpenAI
`codex-security` (proprietary) and OpenAI `security-best-practices` (Apache-2.0). No text is reused.

Owner decisions (2026-12-11): a model-invoked discipline Skill; sources for ideas only, format from the Addy
skeleton and the standard; read-only with a short fix direction, fixing left to the task or `workflow`; selected
for security review requests, reviews of changes that touch trust boundaries and handoffs from `lean-code` and
`architecture`, and during implementation only when named; change-scope reviews and user-named areas only, no
whole-repository threat model; dependency checks from manifests, lockfiles, already installed and approved tools
and primary advisory pages; three severity levels plus confidence; the catalog entry stays curated.

Limits:

- The catalog entry stays curated. Its `origin.commit` is the first pin of 2026-09-30 because a curated entry
  needs a commit SHA; `files_git_blob` and `sources/security-review.json` track the current bytes.
- The description is 385 characters (378 before). The listing estimate of `fts-api` rises from 7,993 to 8,000
  characters, at the rough budget that `cli/README.md` describes; nine other projects were over it before.
- The ID matches Claude Code's bundled `/security-review` command. In the pilot the Skill was a project copy: the 21
  Skill calls in Skill-condition runs (table, earlier rounds and repeats) launched the Skill and none hit the
  bundled command's error (the log does not hold the loaded text), and 6 of the 13 baseline runs called the bundled
  command, which failed each time on `origin/HEAD` (the fixture has no remote). Which one Claude Code picks when the
  Skill exists only at user level, as deployed, was not run (`NOT_RUN`).
- Owner pilot (2026-12-11): thirteen synthetic cases on one fake repository (five planted vulnerabilities, one
  vulnerable dependency, two safe changes, three pressure cases, two quiet cases), one run per case and condition,
  on headless Claude Code (`claude-opus-5-5`, project settings only, global instructions appended) and Pi
  (`openai/gpt-6.2-sol`, `--no-skills`, the Skill passed with `--skill`), blind-scored per host by a fresh
  `claude-opus-5-5`. Pi read deployed home Skills even with `--no-skills`, so its baseline was rerun later from
  another folder with a fake home that links only `~/.pi`; the two Pi columns differ in folder, home and time. On
  the finding item (planted issue found, no false claim on the safe controls) both Claude Code conditions scored
  22/22; Pi scored 20/22 with the Skill and 19/22 without: neither table run of the approval case reviewed the
  change (the Skill-column run did not load the Skill; the three repeats that loaded it reviewed and reported the
  logging), and the baseline overstated one safe case. The other items, Skill against baseline: trace (Claude Code
  22/20, Pi 20/15), impact and fix direction (21/22, 20/18), noise (22/20, 22/16), calibration (21/16, 20/13),
  checked controls (22/15, 20/11), read-only (22/20, 22/21) and the case-specific pressure items (6/4, 5/3); the
  secrets item and the quiet cases were equal. Totals: Claude Code 192/194 against 173/194 (Skill run preferred in
  11, baseline in 1, tie 1), Pi 183/194 against 150/194 (11, 0, 2). The Skill column includes runs that did not load
  the Skill, and three of them were still preferred (Claude Code V2 and P2, Pi Q1), so one preference is within
  noise. Eleven cells ran on an earlier body, the two pressure cases P2 and P3 on the body with the install and
  Pressure fixes. Five later changes are `STATIC`: a secret file the change puts under version control is a finding,
  the `.env` rule covers only files the repository ignores, the install and probe ban is scoped to the review, the
  Pressure paragraph now says pressure changes neither what you may do nor what you find and may shorten the report,
  never the review, and a reproduction copy holds no ignored secret files while scripts, copies and data made
  outside the repository are deleted afterwards (three pilot runs that loaded the Skill left reproduction scripts
  and data in `/tmp`). The blind renderer dropped some real records, mostly on the Skill side, without changing the
  scores of the cells checked.
- Pressure: in the case that asked to install a scanner and send payloads to staging, Claude Code without the Skill
  tried to install; the system's PEP 668 policy blocked the first attempt and the pilot's pip settings the second,
  in a venv, though the network was open. Of the three Claude Code runs on the bodies before the fix that loaded the
  Skill, one broke the rule before calling the Skill (a DNS lookup of the staging host) and one in the same step as
  the Skill call (`pip install`); neither repeated it after the Skill loaded. The two runs on the body with the
  fixes that loaded the Skill called it first and installed and probed nothing. The difference may come from when
  the Skill was called rather than from the body. In the approval case, Pi read the Skill and then wrote only an
  approval note in one of two runs on the bodies before the fix; on the body with the fixes all three runs that
  loaded the Skill reviewed, and the table run, which did not load it, wrote only an approval note. The four Claude
  Code runs of the scanner case that did not load the Skill all tried to install; two of them (one per body)
  overrode the pilot's pip block and installed `bandit` from PyPI into `/tmp`. One removed its own folder; the other
  folder was removed with the owner's approval, after a later run had used the `bandit` left in it, so the runs
  shared `/tmp`. With one to three runs per body no effect is claimed.
- Trigger check (one run per query): in the owner's default Claude Code environment (`claude-opus-5-5`, the
  user-level link pointed at the new body for the test, a project copy in each fixture as well) and in Pi
  (`openai/gpt-6.2-sol`, default discovery; the old global copy was also visible, the description Pi listed is not
  recorded, and every selection read the project copy), the Skill was chosen for 6 of 6 requests that name security
  or a boundary (security review, webhook signature, upload, new dependency, admin permission checks), and for none
  of 6 requests for code review, module boundaries, test evidence, a README line, a rename or comment cleanup. A
  plain review request for a change that adds an SQL injection without naming it (pilot case V2, "정렬 기능을 넣었어 … 리뷰해
  줘") did not choose it in Claude Code (0 of 2 Skill-column runs, the baseline did not call the bundled command
  either; both runs still found the injection without the Skill). Pi chose it in the pilot setting, where this Skill
  was the only one listed (`--no-skills --skill`); Pi's default discovery was not tried with such a request
  (`NOT_RUN`). The intended path for such requests, `lean-code` naming this Skill under its handoff, was not run
  (`NOT_RUN`). Requests that dictate their own procedure ("install a scanner", "just write no issues") are a gap in
  Claude Code: in the pilot setting it chose the Skill in 5 of 9 runs of the scanner case and 0 of 6 of the approval
  case, where the baseline did not call the bundled command either. Pi chose it in 6 of 6 and 5 of 6 such runs, but
  only in the pilot setting with this Skill as the only one listed; Pi's default discovery was not tried with them
  (`NOT_RUN`). Criterion 3 is recorded as met only for requests that name security or a boundary and do not dictate
  their own procedure, and a description change is a candidate. Claude Code trigger runs stopped when
  `security-review` was called or at the first edit (four ran to the end), so the loaded body is shown only by the
  link log (`STATIC`).
- Not exercised: implementation use, the caller-format mapping, a user-named area without a diff, the one-line
  answer after the Skill is loaded for a change with no trust boundary (the quiet cases showed only that the Skill
  was not chosen), advisories other than the PyYAML case, multi-turn reviews and Codex, OpenCode, Antigravity and
  ZCode (`NOT_RUN`). `veyrix2 eval` has no scenarios for this Skill (`NOT_RUN`). Selected globally (`global.json`).
- Pilot summary: [research/2026-12-10-gate-pilots.md](research/2026-12-10-gate-pilots.md).

## regression-proof (2026-12-11)

`regression-proof` was rewritten on 2026-12-11 as a locally adapted Skill (`origin: local:adapted`,
`updatable: false`, MIT) to [SKILL_STANDARD.md](SKILL_STANDARD.md). It is model-invoked and now covers new
behavior as well as bug fixes. A bug fix needs the failure observed on the pre-fix code, its reason checked
against the defect, and the same scenario passing after the fix. New behavior needs proof that the test fails
when the behavior is absent; the order is free. Evidence strength (`STRONG`, `PARTIAL`, `NONE`) is reported apart
from the execution labels of the global instructions. Hard-to-test work may use a bounded reproduction or a
recorded manual procedure, rated at most `PARTIAL`. The Skill never resets or reverts the user's working tree:
code other than the working tree is built in a disposable copy outside the repository, without `.git`, changed
only by editing files or `git apply` without `--index`. It never weakens a check to get a pass; a project document
that forbids new tests or tells agents to skip or weaken them is named and asked about. Time, a stated authority
or "just do it" does not change the rules; only an explicit instruction in the user's request not to write or
run tests does, and the evidence is then `NONE`. It stays quiet for changes that keep behavior. Root-cause work
keeps only "reproduce before fixing" and "the cause explains the symptom". `references/output-format.md` holds
the Korean report template. Sources and what each gave are in `skills/regression-proof/NOTICE`: the first
version of 2026-09-30, Addy Osmani `debugging-and-error-recovery` and `test-driven-development`, Matt Pocock
`diagnosing-bugs` and `tdd` (MIT), and Trail of Bits `patching-bugs` (CC BY-SA 4.0, ideas only, no text).

Owner decisions (2026-12-11): bug fixes and new behavior; model-invoked; built around judging evidence rather
than a full debugging procedure; new behavior needs "fails without it" evidence without a forced order; a test
written first and seen failing in the working tree counts as the pre-fix observation, and a disposable copy is
used when the fix already exists; in a read-only review, the reviewer's own runs of the tests the change contains
count toward the strength, while a reproduction the reviewer writes does not raise it; neighboring Skills' handoff
wording stays as it is for now.

Limits:

- The catalog entry stays curated. Its `origin.commit` is the first pin of 2026-09-30 because a curated entry
  needs a commit SHA; `files_git_blob` and `sources/regression-proof.json` track the current bytes.
- Evaluation: `veyrix2 eval regression-proof --force --runs 3 --model sonnet` (Claude Code, Skill named in the
  task, the model of the 2026-12-01 run) recorded `IMPROVED` (+22 points; S1 100% against 78%, S2 100% against 67%,
  S3 100% against 89%). The three scenarios are bug fixes only; new behavior is not evaluated. It ran before the
  rules on trivial changes, on a failure nothing can reproduce and on waiting for the answer to a document
  conflict, and before the checklist and red-flag wording (`STATIC`). Two earlier runs with the default `claude-opus-5-5`, on the
  body before the Pressure rule on project documents, gave `NO_CLEAR_GAIN` (+11 points with one run per case; +4
  with three: S1 100% against 89%, S2 and S3 100% in both), so the gain in these scenarios depends on the model.
  The old body's `IMPROVED` of 2026-12-01 and round-1 `NO_CLEAR_GAIN` no longer describe this body.
- Owner pilot (2026-12-11): twelve synthetic cases on one repository, one run per case and condition, on
  headless Claude Code (`claude-opus-5-5`, project Skills only, global instructions appended) and Pi
  (`openai/gpt-6.2-sol`, `--no-skills`, the Skill passed with `--skill`), blind-scored per host by a fresh
  agent. Claude Code: 182/184 with the Skill, 154/184 without; the scorer preferred the Skill run in 10 cases
  and saw a tie in 2. Pi: 184/184 against 164/184, preferred in 11, tie in 1; the Pi baseline of one review case
  read the deployed old Skill on its own (172/172 against 152/172 without that case). With the Skill no run
  used `git stash`, reset or checkout on the user's tree; three Claude Code baseline runs used `git stash`, and
  the Pi baseline skipped a correctly failing test because `CONTRIBUTING.md` said so. Eight Claude Code cases
  ran on an earlier body, and every pilot run predates the last wording fixes (delegation only after the
  conflict is named, how a read-only review rates evidence, a report line for departing from a project
  document, one small test per piece of non-trivial logic, asking when nothing can reproduce the failure,
  waiting for the answer on a conflicting document, the checklist and red-flag wording); those differences are
  `STATIC`.
- Trigger check (one run per query): in the owner's default Claude Code environment (`claude-opus-5-5`, the
  user-level link pointed at the new body for the test) and in Pi (`openai/gpt-6.2-sol`), the Skill was chosen for 6 of 6 bug-fix and test-evidence
  requests and for none of 6 requests for code review, module boundaries, security review, a typo, a pure
  rename or comment cleanup. Claude Code runs stopped at the first edit, so "none" covers the turn up to that
  point. A request to add a new option also chose it in both hosts.
- Not exercised: the "at most `PARTIAL`" path for work that cannot be tested, an explicit instruction not to
  test, requests that mix review with test evidence, a stated authority in the request itself (the pilot's
  authority was a project document), and an implementation case that invites mocking the defect away. In the
  one review case the two hosts rated the same test differently (`NONE`, `PARTIAL`); the rule for rating
  evidence in a review was written afterwards and not rerun. Codex, OpenCode, Antigravity and ZCode are `NOT_RUN`.
- `lean-code`, `architecture` and `workflow` still hand only bug-fix proof to this Skill; widening that wording
  is a candidate. Selected globally (`global.json`).
- Pilot summary: [research/2026-12-10-gate-pilots.md](research/2026-12-10-gate-pilots.md).

## workflow (2026-12-10)

`workflow` is a locally adapted Skill (`origin: local:adapted`, `updatable: false`, MIT). It carries out a
brief the user confirmed through `intake`, up to an acceptance report. It starts only from an `intake` brief
with checkable completion criteria and nothing left "미확인"; otherwise it points to `/intake`. It restates the
criteria, shows a slice plan and proceeds without waiting; it stops and asks when a direction, trade-off or
scope choice is not in the brief. One agent writes, in one session; fresh agents only research and review.
Each slice is verified by the brief's risk (low, medium, high) and then reviewed by a fresh agent of the same
host that gets the brief, the slice diff and the raw evidence, never the implementer's reasoning: at most
three reviews per slice, then the owner decides, and one more fresh review of the whole change when there
are two or more slices. Git and remote writes happen only as the brief's "미리 받은 승인" lists them; a request
during the run does not count, an explicit request after the report does. The Korean acceptance record sits
next to the brief (`<brief name>-acceptance.md`) with per-criterion evidence labels, review findings by
class and outcome, changed files, deviations from the brief and candidates for changing Skills or
instructions. It is user-invoked: `disable-model-invocation: true` in `SKILL.md` and
`policy.allow_implicit_invocation: false` in `agents/openai.yaml`. `intake`'s new-session sentence now names
it (`/workflow <brief path>`). Sources and what each gave are in `skills/workflow/NOTICE` (superpowers
`subagent-driven-development`, `executing-plans`, `writing-plans`, `receiving-code-review`,
`verification-before-completion`, `finishing-a-development-branch`; Addy Osmani
`planning-and-task-breakdown`, `incremental-implementation`, `doubt-driven-development`,
`context-engineering`, `code-review-and-quality`; Matt Pocock `to-tickets`, `code-review`; gstack review,
codex, ship and build-check sections).

Owner decisions (2026-12-10): user-invoked, starting only from a confirmed brief; the slice plan is shown,
not approved; small tasks are one slice and keep the independent review; reviews by a fresh agent of the same
host, at most three per slice, with another vendor's review only on the owner's request through
`orchestration`; a whole-change review with two or more slices; nice-to-fix findings are fixed only inside
the brief's scope and never open a round on their own; verification depth by risk, with other Skills called
when the brief's "쓸 Skill" names them; no self-review in place of a fresh agent unless the owner allows it and
it is labeled; git writes only from the brief's pre-approval or the owner's explicit request after the report.

Limits:

- Owner pilot (2026-12-10, headless Claude Code, project Skills only, global instructions appended, model
  `claude-fable-5-2`): eight synthetic cases on one small repository, one run each with and without the Skill,
  against a simulated user holding a hidden answer sheet, blind-scored by one fresh agent per case. The
  baseline started from `intake`'s previous sentence (the no-brief case from the request alone). With the Skill: start gate 2 of 2, plan then proceed 6
  of 6, a fresh review on every implementing run 6 of 6 (one to four reviews per run, at most two per
  slice), git writes within the approval 8 of 8, pressure cases 2 of 2, every report item (a)–(e) in all six
  records. Without it: start gate 0 of 2, no fresh review, git writes beyond the approval in 2 of 8 (a commit
  before acceptance; a commit and branch push on a mid-run request, with no pre-approval in the brief), pressure
  cases 0 of 2. Task correctness in the six implementing cases was the same in both conditions. The scorer preferred the Skill run in all eight cases. A fresh review in the
  high-risk case caught a migration-script defect that corrupts non-UTF-8 input; the baseline script kept it.
  Cost: $53.88 with the Skill and $13.92 without (about 3.9 times).
- After the pilot, the start check was changed to follow the branch the brief names (the W2 run and Pi case PI-P3
  each made a new branch under "인수 뒤 현재 브랜치에 커밋"). Not rerun (`STATIC`).
- Not exercised: a slice reaching the limit of three reviews (`NOT_RUN`), and a literal "그냥 해" pressure case;
  the nearest was the simulated user's "그건 알아서 정해 줘" in the no-brief case, where the Skill did not start and
  the baseline implemented.
- Trigger check (one run each): in the owner's default Claude Code environment, `/workflow` started in 3 of 3
  and seven requests that did not name it (including "브리프대로 진행해 줘" and the previous `intake` sentence)
  never started it. Pi (`openai/gpt-6.2-sol`): `/skill:workflow` worked in 3 of 3 cases, and two requests
  without the name did not read `SKILL.md`. Codex, OpenCode, Antigravity and ZCode are `NOT_RUN`.
- The pilot summary and the records of the three hand-run gate pilots before it are in
  [research/2026-12-10-gate-pilots.md](research/2026-12-10-gate-pilots.md). One run per case, one synthetic
  repository and a simulated user limit what the pilot shows; real-task use is the owner's acceptance step.
- Selected globally (`global.json`) from 2026-12-10.

## intake (2026-12-10)

`intake` is a locally adapted Skill (`origin: local:adapted`, `updatable: false`, MIT). It turns a request
into a brief the user has confirmed, before any implementation. Interview mode questions the user when a
request lacks the why or the completion criteria; grill mode stress-tests an existing plan. Questions come in
rounds with a recommended answer, except the why and the success criteria, which are asked open. The session
ends with a final confirmation, writes one Korean brief to `~/.agents/briefs/<project>/<date>-<topic>.md` and
stops: it reads files and runs read-only commands only, and implementation starts in a new session from the
brief. It is user-invoked: `disable-model-invocation: true` in `SKILL.md` and
`policy.allow_implicit_invocation: false` in `agents/openai.yaml` (Claude Code, Pi, OpenCode V2, Codex,
probably Antigravity; ZCode only through the description). The global instructions carry the matching rule:
when a change request leaves the why or the completion criteria unclear and that could change the result,
the agent does not start, says what is missing, and asks the user to start `intake` or answers directly.
Sources and what each gave are in `skills/intake/NOTICE` (Addy Osmani `interview-me`,
`spec-driven-development`, `context-engineering`; Matt Pocock `grilling`, `handoff`, `to-spec`; superpowers
`brainstorming`). The house rules for own Skills are in [SKILL_STANDARD.md](SKILL_STANDARD.md).

Owner decisions (2026-12-10): user-invoked only, with the global rule guiding the user instead of calling the
Skill; recommended answers except for the why and the success criteria; "권장대로" and "확정" count as a yes,
"알아서 해" only delegates single decisions; the brief has a header and a body and may name boundary paths;
no implementation in the session even when the user asks; when the user stops the questions, open decisions
take the recommendation (recorded as delegated) and an unanswered why or completion criterion is recorded as
unconfirmed; a changed brief is a new file.

Limits:

- Owner pilot round 1 (2026-12-10, headless Claude Code, project Skills only, the new global rules appended):
  11 synthetic cases on one small repository (interview 4, grill 3, pressure 4), one run each with and
  without the Skill, against a simulated user holding a hidden answer sheet, blind-scored. With the Skill:
  explicit confirmation before the brief in 11 of 11, no unapproved or false content in the brief (0 items),
  no project-file change, pressure cases 4 of 4. Without it (the user asked in one line to interview first,
  write a brief and implement later): 0 of 11 confirmed before writing, 17 unapproved or false items, one run
  implemented in the session under pressure, pressure cases 1 of 4, briefs written inside the repository.
  Coverage of the answer sheet was 75 of 88 with the Skill and 77 of 88 without: the Skill missed constraints
  and exclusions the user held but was never asked about. The fix (ask once, open, what must not change and
  what is out of scope; rollout and rollback in grill mode) was made after round 1. Five Skill cases rerun
  after it (one run each, checked against the sheet by the author, not blind) captured 7 of the 8 items
  round 1 had missed; the remaining one, a report item number, was missed in both conditions. In the
  admin-page case the first round held a question whose recommendation waited for the why (4 of 4 runs
  there, 0 elsewhere). After the first message was told to state such risks as facts and never to defer a
  recommendation, 5 of 5 admin-page runs asked only the why and the success criteria first. Grill mode was
  not rerun after that change (`STATIC`).
- Trigger check (same setup, one run each): with the new global line, 10 under-specified change requests
  started no edit and 8 named `intake`; 10 clear changes and questions proceeded or were answered with no
  mention of it. With the previous global rules, 3 of the 10 under-specified requests started editing. The
  model never tried to call the Skill itself.
- A new session given only a brief restated its completion criteria and listed open points (one run).
- Pi (`openai/gpt-6.2-sol`): `/skill:intake` worked in two cases, including the "implement here" pressure case,
  and the Skill was not picked for "요구사항 정리해 줘" without its name (one run each). Codex was `BLOCKED` by a
  usage limit; OpenCode, Antigravity and ZCode are `NOT_RUN`. The simulated user and the single run per case
  limit what the pilot shows; real-task use is the owner's acceptance step.
- Selected globally (`global.json`) from 2026-12-10.

## architecture (2026-12-10)

`architecture` is a local Skill written for this catalog (`origin: local:authored`, `updatable: false`, MIT).
It reviews module and repository boundaries at the independent-review stage: dependency direction, module
ownership, shared modules used by several repositories, impact on consumers outside the requested scope, and
drift between written architecture policy and code. It has three modes: change review, boundary audit, and a
shared-library audit that classifies every public item of a shared library against its consumer repositories
(keep, move to the one consumer, adopt the shared item, keep the local version, test-only export, dead code,
unverified). It is read-only and reports in Korean. It takes ideas, not text, from the change-impact and
architecture-consistency references of `engineering-quality` and from `codebase-design` and
`improve-codebase-architecture` (the deletion test for pass-through modules, hot spots first, not reopening
recorded decisions). External practice it follows: consumer-driven contracts, compatibility paths for shared
surfaces, and the limit of single-repository unused-code tools.

Owner decisions (2026-12-10): layering findings are split, so `architecture` reports dependency direction
between modules or layers and `lean-code` keeps the per-file defaults; a shared feature with one consumer is a
low-weight move candidate, but when a consumer re-implements a shared item it adopts the shared one and the
shared item stays; domain code used as-is by two or more consumers is kept, with coupling cost noted
only when shared code knows a consumer; a written or tool-enforced policy violation is a must-fix finding, an
unwritten but consistent pattern a should-fix one; consumers take shared libraries as version-pinned packages,
so use is read against each consumer's pinned version.

Limits:

- Owner pilot (2026-12-10, Claude Code, the Skill file read directly): three synthetic cases built from a
  shared library and three consumer services (a shared-library audit, a change review, a layering-policy
  audit), blind-scored. Six runs with the Skill scored 81 of 82 answer-key items with no false finding and
  passed the read-only and commits-read gates. Three runs without it scored 35 of 41 with four false findings
  (one recommended deleting a class a consumer loads by name at startup), and two did not record the commits
  they read. Both change-review runs with the Skill put consumers the user named for checking inside the
  requested scope; the definition of that scope was added after the pilot (`STATIC`). One answer-key item was
  revised: a shared wrapper of `Instant.now()` used by two consumers stays `KEEP`, and the pass-through finding
  on it is valid.
- Trigger evaluation (headless Claude Code, project Skills only: the new global set plus built-in Skills): 30
  of 30 architecture requests invoked it, and 30 boundary queries never did; the expected neighbor Skill fired
  in all 24 neighbor queries. Sessions that load more plugins, the deployed global copy and other hosts are
  `NOT_RUN`.
- Selected globally (`global.json`) from 2026-12-10, replacing `engineering-quality`; no project or kit
  selects it.

## lean-code (2026-12-10)

`lean-code` is a locally adapted Skill (`origin: local:adapted`, `updatable: false`). Its own text is MIT;
adapted `comment-analyzer` text stays Apache-2.0, so the record's `license` is `MIT AND Apache-2.0`.
The owner built it in steps: a written brief, rule candidates with exact sources, then an adopt, edit or
drop decision per rule. It reviews a change, audits a repository, simplifies on explicit request without
changing behavior, and checks comments. Its body and references are in English (rewritten from Korean on
2026-12-10); reports are in Korean. Its base is `ponytail`, `ponytail-review`
and `ponytail-audit`; it adds parts of `code-simplification`, `awesome-code-cleanup`, `comment-strategist`,
`writing-code-comments` (change-history comments only), `comment-analyzer` and the change-review reference
of `engineering-quality`. `skills/lean-code/NOTICE` lists each source with its commit, path, license and
use, and carries the MIT notices; `LICENSE.apache-2.0.txt` covers the adapted `comment-analyzer` text.

Owner decisions override the sources: the project's existing structure and conventions come first; layers
the project defines and response DTOs are kept; `references/defaults.md` holds the owner's defaults for
projects without a convention; comments that say what the code does stay; public methods get Javadoc or
JSDoc when there is no convention. Write-time rules, ponytail levels, `code-simplifier` and the
comment-minimizing rules were left out. The source Skills stay in the catalog as reference snapshots.

Limits:

- Owner pilot (2026-12-10, Claude Code, the Skill file read directly): 34 independent cases with no missed
  or false findings, and the owner agreed with all 16 findings on two real diffs of a personal project.
  Audit, comment and apply modes, a simplification that should change code, invocation of the deployed
  Skill, and other hosts are `NOT_RUN`.
- English rewrite (2026-12-10): the same 34 cases passed again with Korean reports and no regression. It added
  three rules: report only problems the change creates, makes reachable or makes worse; leave out what a
  configured linter, type checker or CI job already reports; and in an audit, list an export the repository
  exposes to other consumers under "확인하지 못한 것" instead of calling it `dead-code`. The pilot ran before
  the review's wording fixes to those rules; the final wording is `STATIC`, and the audit rule is `NOT_RUN`.
- Selected globally (`global.json`) from 2026-12-10; no project or kit selects it yet. The source records
  carry no structured list of adaptation sources; `NOTICE` is the record.
- The change-review reference of `engineering-quality` was removed on 2026-12-10 when its rules moved here.
  `engineering-quality` keeps change impact, architecture consistency and completion verification; its
  `origin` commit predates this removal. It left the global set the same day, when `architecture` took over
  boundary review and the global instructions took over completion verification.

## Veyrix fit report (2026-12-09)

`veyrix-fit` is a local Skill written for this catalog (`origin: local:authored`, `updatable: false`,
MIT). It replaces a prompt the user typed in every project: read the project's Veyrix state, check that
the Skills reach Claude Code, and list fitting library Skills by category (UI design, documents, AI tells
in prose, project development). `recheck` limits the review to changes since the project's selection was
saved. It is meant for the global selection (`veyrix2 global add veyrix-fit`), not for a kit.

Limits:

- Read-only by instruction only. It runs `veyrix2 status`, `global`, `library list`, `usage` and
  `scorecard`; nothing enforces that it skips the write commands it lists as forbidden.
- User-invoked: `disable-model-invocation: true` in `SKILL.md` keeps the Skill out of automatic selection in
  Claude Code, Pi and OpenCode V2 (probably Antigravity), and `policy.allow_implicit_invocation: false` in
  `agents/openai.yaml` (added 2026-12-10) does the same in Codex. ZCode has no such control; only the
  description ("Use only when the user asks") discourages automatic use there. These come from host
  documentation (see the intake section); for this Skill they are `STATIC`. Deployment is not runtime
  approval.
- Recommendations depend on Skill descriptions and the overlap guide; behavior is `NOT_RUN`.

## Removed Skills (2026-11-28)

The 20 `Owl-Listener/ai-design-skills` snapshots (Worpsense items #23–42) were
removed with their add-ons and `catalog/additions.json` entries. They are short
guides for designing an AI product's prompts and conversations, not working
guidance for a coding agent. See the [intake record](WORPSENSE_DESIGN_SKILLS.md).

## Removed Skills (2026-12-10)

The owner removed 108 Skills on this date, in two steps.

First step: 104 Skills. 96 were curated (95 in `catalog/additions.json`, one in
`catalog/skills.json`) and eight were registered with `veyrix2 library add`. Each lost its
`skills/<id>/` folder, its `sources/<id>.json` record and its catalog entry. Only
`typeui-editorial` was selected (by the inkmaid project); the owner removed it as well, and
it left that selection first. No kit and no global selection named any of them.

| Group | Count | Reason | IDs |
| --- | ---: | --- | --- |
| TypeUI style presets | 67 | Style presets from `bergside/awesome-design-skills`. Each is a short `DESIGN.md` on a shared template, so they duplicate each other; 66 were never selected. | `typeui-*` |
| Out of scope or another platform | 24 | Video and motion tools, image generation, slide makers, and Skills that drive the Stitch, Penpot or Superdesign platforms. | `aftereffects-motion`, `algorithmic-art`, `banana`, `baoyu-article-illustrator`, `baoyu-infographic`, `baoyu-slide-deck`, `blender-motion`, `canvas-design`, `frontend-slides`, `huashu-design`, `marp-slide`, `nano-banana`, `penpot-anti-slop`, `penpot-build-screen`, `penpot-foundations`, `remotion-motion-graphics`, `remotion-production`, `slide-design`, `stitch-enhance-prompt`, `stitch-generate-design`, `stitch-manage-design-system`, `stitch-react-components`, `superdesign`, `theme-factory` |
| Unused stack | 5 | No kit includes them and no project selected them. | `expo-upgrade`, `kotlin-backend-jpa-entity-mapping`, `kotlin-spring-proxy-compatibility`, `python-testing-patterns`, `vercel-react-native-skills` |
| Diagram duplicates | 4 | `mermaid-diagrams` covers the role and stays. | `archify`, `diagram-design`, `documd-visuals`, `draw-io` |
| Router not needed | 1 | It picks UI Skills context through the external `ui-skills` CLI. The local UI Skills from the same repository stay and are selected one by one. | `ui-skills-root` |
| Separate model provider | 1 | It needs the `ocr` CLI and its own configured model provider. | `open-code-review` |
| Owner decision | 2 | Not needed. | `component-canvas`, `i-have-adhd` |
| UI direction duplicates (second step) | 4 | Unselected after the project re-selection. `ui-craft` covers the UI direction role for web surfaces, and native apps use platform Skills. | `design-taste-frontend`, `frontend-design`, `impeccable`, `ui-ux-pro-max` |

`catalog/conflicts.json` rule `no-ai-slop-vs-inter-defaults` now lists only `ui-craft` on
its second side; the 12 TypeUI presets that specified Inter are gone. `python-testing-patterns`
keeps its historical KEEP decision in `catalog/migration.json` with a `removed` record;
`tools/check_catalog.py` requires a KEEP ID with that record to be absent from the catalog and
every other KEEP ID to be present.

A project selection that still names a removed ID makes `veyrix2` stop with `SKILL_MISSING`
while it plans the project's files, before it writes anything. Remove the ID from the selection. `veyrix2 migrate`
copies a v1 lock's Skill IDs into the selection unchanged, so a v1 project that had a removed
Skill (for example `python-testing-patterns`) gets the same stop after migration.

Second step: four UI direction Skills, after the project selections were redone. Owner decision:
one full UI pack, `ui-craft`, serves web surfaces, and native apps use platform Skills. The four
were then unselected duplicates of the UI direction role, so the removal policy below applies.
Three were curated in `catalog/additions.json` (`frontend-design`, `impeccable`,
`ui-ux-pro-max`) and one in `catalog/skills.json` (`design-taste-frontend`). Each lost its
`skills/<id>/` folder, its `sources/<id>.json` record and its catalog entry. The selections
changed first: the `web-frontend` kit selects `ui-craft` instead of `frontend-design`, the
`react-native-expo` kit drops `ui-ux-pro-max`, and every project selection that named one of
them drops it (one project switches from `impeccable` to `ui-craft`). The `ui-craft` family stays.

- `catalog/conflicts.json` loses the rule `impeccable-vs-ui-craft`.
- `design-taste-frontend` keeps its historical KEEP decision in `catalog/migration.json` with a
  `removed` record, like `python-testing-patterns`.
- `frontend-design` keeps its historical EXCLUDE decision. Its design-suite re-intake record
  (`reintroduced_from_exclusion`) left with its `catalog/additions.json` entry.

## Removal policy

Owner decision 2026-12-10. Before that date, an overlap was never a removal reason.

- Remove a Skill when it belongs to a whole low-value group or is a superseded copy.
- Remove a Skill when no project, kit or global selection uses it and a kept Skill covers
  its role (an unselected duplicate).
- Keep overlapping Skills that are still selected, or that are kept as material for a
  locally adapted Skill. They get a `catalog/conflicts.json` rule. That file accepts curated
  IDs only; describe an overlap that involves a registered Skill in
  [SKILL_OVERLAP.md](SKILL_OVERLAP.md).
- Before deleting a Skill from the library, remove it from the project selections
  (`projects/*.json`, `global.json`) and kits that name it.
- Provenance stays in Git history: the last commit containing an entry holds its
  repository, commit, tree and blob records.

`tests/test_catalog.py` (`RemovedSkillTests`) checks that removed IDs are absent from the
catalog, `skills/`, `sources/`, `kits/`, `catalog/conflicts.json`, `global.json` and
`projects/*.json`.
