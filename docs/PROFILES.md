# Profiles and add-ons

> **Note (2026-12-01):** This page describes the v1 profiles and add-ons, removed with the v1 CLI. Veyrix 2 uses kits (`kits/`; the initial kits mirror these profiles and stack add-ons) and single Skills selected in `veyrix2`. The selection guidance still applies; `--addon`, `--accept-limitations` and `veyrix.yml` no longer exist.

Profiles are explicit, versioned inputs. No stack is inferred. All IDs below
are availability/routing contributions, not instructions to eagerly load them.
A profile name alone does not prove runtime or complete language expertise.

## Base profiles

| Profile | OMO role and selected IDs |
| --- | --- |
| `frontend-web` | designer: `frontend-design`, `web-design-guidelines`. `frontend-design` was removed on 2026-12-10; the `web-frontend` kit selects `ui-craft` instead. |
| `react-native-expo` | designer: `animate-expo`, `ui-ux-pro-max`; Vercel native reference was an explicit conditional add-on (removed 2026-12-10). `ui-ux-pro-max` was removed on 2026-12-10; the `react-native-expo` kit selects `animate-expo` only. |
| `flutter` | fixer: `flutter-add-widget-test`, `flutter-build-responsive-layout`, `flutter-setup-declarative-routing` |
| `java-spring-maven` | fixer: `java-style`, `maven-build`, `ponytail`, `spring-boot` |
| `java-spring` | fixer: `java-style`, `spring-boot` |
| `java` | fixer: `java-style` |
| `kotlin-android` | fixer: `android-clean-architecture`, `edge-to-edge`, `kotlin-patterns`; designer: `mobile-android-design` |
| `kotlin-kmp` | fixer: `compose-multiplatform-patterns`, `kotlin-patterns` |
| `kotlin` | fixer: `kotlin-patterns` |
| `node` | fixer: `nodejs-backend-patterns` |
| `node-saas-stack` | fixer: `nodejs-backend-patterns`, `prisma-client-api`, `supabase-postgres-best-practices`, `turborepo`, `vercel-composition-patterns`, `vercel-react-best-practices`; designer: `shadcn` |
| `python` | fixer: `python-code-style`, `python-type-safety` |
| `react-vite` | fixer: `vercel-composition-patterns`, `vercel-react-best-practices`, `vite` |
| `swift-ios` | designer: `mobile-ios-design` |

On 2026-12-08 `ponytail` replaced the locally authored `plain-code` pilot in
`java-spring-maven`, and `plain-code` left the catalog. The pilot evaluation was
never run; the user decided after repeated over-engineering in a real project.
The global baseline's Simplicity rules take precedence over ponytail's line about
keeping the codebase's existing structure. On 2026-12-10 `ponytail` left the
`spring-maven` kit: its write-time rules that the global baseline lacked moved there,
and its "comment only the why" and "no type conversion" lines conflicted with the
owner's comment and response-DTO defaults. It stays in the catalog as a source of
`lean-code`.

## Profile composition review (2026-11-28)

A base profile holds only Skills that every project on that stack can use. Testing,
quality, and design-direction Skills stay explicit add-ons. The review kept every
profile unchanged:

| Gap | Candidates | Decision |
| --- | --- | --- |
| `frontend-web`, `react-native-expo`, `swift-ios` select only `designer` | `vercel-react-native-skills` (removed 2026-12-10), `swift-testing-expert` | No change. Both are `conditional`, and `tools/check_catalog.py` keeps conditional IDs out of profiles. No stack-neutral implementer Skill exists for `frontend-web`. |
| No profile selects a testing Skill | `vitest`, `react-testing`, `python-testing-patterns` (removed 2026-12-10), `compose-ui-testing-patterns` | No change. Each assumes a test framework the stack does not imply; two are `conditional`. Use the add-on. |
| `engineering-quality` is not in any profile | All profiles | No change. It is an opt-in quality layer and conflicts with `verification-before-completion` (warning only). |

## Optional add-ons

| Add-on | OMO role and selected IDs |
| --- | --- |
| `api` | fixer: `api-contract` |
| `compose-ui-testing-patterns` | fixer: `compose-ui-testing-patterns` |
| `engineering-quality` | fixer/oracle: `engineering-quality`, `regression-proof`, `security-review` |
| `frontend-craft` | designer: `animate`, `design-taste-frontend` (removed 2026-12-10), `emil-design-eng`, `redesign-existing-projects`, `review-animations`, `web-design-guidelines` |
| `generated` | fixer: `generated-code` |
| `jetpack-compose-performance` | fixer: `jetpack-compose-performance` |
| `jpa` | fixer: `jpa-patterns` |
| `mariadb` | fixer: `mariadb-features`, `mariadb-query-optimization` |
| `maven` | fixer: `maven-build` |
| `mobile-web` | designer: `mobile-native` |
| `motion-discovery` | designer: `find-animation-opportunities` |
| `mybatis-dynamic-sql` | fixer: `mybatis`, `mybatis-dynamic-sql` |
| `mybatis-generator` | fixer: `generated-code`, `mybatis`, `mybatis-generator` |
| `mybatis` | fixer: `mybatis` |
| `navigation-3` | fixer: `navigation-3` |
| `nestjs` | fixer: `nestjs-best-practices` |
| `pnpm` | fixer: `pnpm` |
| `turborepo` | fixer: `turborepo` |
| `prisma-client` | fixer: `prisma-client-api` |
| `postgresql` | fixer: `supabase-postgres-best-practices` |
| `shadcn` | designer: `shadcn` |
| `playwright-cli` | fixer: `playwright-cli` |
| `react-testing` | fixer: `react-testing` |
| `redis` | fixer: `redis-connections`, `redis-core` |
| `source-verification` | librarian: `source-driven-development` |
| `spring-security` | fixer: `spring-security` |
| `swift-testing` | fixer: `swift-testing-expert` |
| `vitest` | fixer: `vitest` |

The `engineering-quality` add-on is opt-in and does not create an additional
agent or workflow layer. It makes reusable review/evidence guidance available to
OMO Slim's existing fixer/oracle roles. Actual host loading remains distinct from
catalog selection and deployment.

Example conventional YAML:

```yaml
schema: 1
repository: https://github.com/unofficialmmon/veyrix.git
profile: node
addons: [nestjs]
accept_limitations: [nestjs-best-practices]
```

For a project that explicitly wants the common quality layer:

```yaml
schema: 1
repository: https://github.com/unofficialmmon/veyrix.git
profile: java-spring-maven
addons: [engineering-quality]
accept_limitations: []
```

Read the catalog limitations before accepting an ID. Changing this manifest
does not change the existing source SHA during sync. An unavailable framework
or incompatible add-on is not permission to install that application framework.
Use add-ons only where the project actually uses the relevant technology.

## Optional design suite

The initial suite added 97 design add-ons without altering the original 26
add-ons above. The independent selectors below add a further 50. See
[all 16 ordered recipes and vendor choices](DESIGN_SKILLS.md). The 67 TypeUI styles, the four
`stitch-*` Skills and the three Penpot Skills were removed on 2026-12-10.
UI Craft command lenses explicitly select their core
companion.
There is no implicit dependency installer or automatic pipeline.

Choose the
base kit from the actual project stack; `frontend-web` does not assume Vite
and `react-native-expo` does not install Expo or native modules.

## Independent design add-ons

All 133 design-suite Skills had a minimal explicit v1 selector: 103 selected one
Skill and 30 included only declared required companions.

Select `emil-design-eng` without Taste, and select `animate`,
`review-animations`, `redesign-existing-projects` or
`web-design-guidelines` independently (`design-taste-frontend` was removed on 2026-12-10). The v1 add-on `gstack-design-review` was a
two-Skill bundle; `gstack-design-review` alone is the live-review Skill.

UI Craft lenses retain their `ui-craft` core. Conditional acceptance still applies.
The v1 selector index (`catalog/design-selectors.json`) was removed with the v1 CLI;
in `veyrix2` each design Skill is selected on its own and its `required_skills` companions
are added automatically.

## Android / Kotlin stack add-ons

`navigation-3`, `jetpack-compose-performance` and `compose-ui-testing-patterns`
are opt-in for Compose projects. The Kotlin Spring add-ons
`kotlin-backend-jpa-entity-mapping` and `kotlin-spring-proxy-compatibility` were removed on 2026-12-10.
`kotlin-android` and the other base profiles are unchanged. See the
[pins, limits and reviewed exclusions](ANDROID_KOTLIN_SKILLS.md).

## Simplicity and architecture

Each ID below is selected on its own. Pick by task, not popularity. None changes
`AGENTS.md` or selects a simplification policy for an existing profile.

| Add-on | Task | Pinned source |
| --- | --- | --- |
| `ponytail` | Implement the smallest complete change. The source describes a session mode; Veyrix does not enable it or install hooks. | [DietrichGebert/ponytail, MIT][ponytail] |
| `ponytail-audit` | Report findings across a repository or named area; do not edit it. | [Ponytail][ponytail] |
| `ponytail-review` | Review a diff and its callers; report findings without editing. | [Ponytail][ponytail] |
| `code-simplification` | Simplify working code while checking behavior. Numeric examples are signals, not mandatory limits. | [Addy Osmani, MIT][addy] |
| `code-simplifier` | Refine recently changed code. Veyrix entrypoint, unchanged Anthropic agent reference; no Claude plugin, autonomous agent or Opus selection. | [Anthropic plugin, Apache-2.0][anthropic] |
| `codebase-design` | Assess module interfaces, seams and testability. Optional parallel design work requires host permission. | [Matt Pocock, MIT][matt] |
| `improve-codebase-architecture` | Scan for refactoring candidates. Selects `codebase-design` for the required vocabulary. | [Matt Pocock, MIT][matt] |

Choose one of the two simplifiers for a given edit: Addy's process cites the
Anthropic agent as its inspiration. Audit and review answer different questions;
neither is an instruction to implement its findings.

`ponytail` was in the `java-spring-maven` base profile (and the `spring-maven` kit
until 2026-12-10) and can still be selected individually. It is a session mode that also shortens replies; the two simplifiers
clean up code that already works.

Select `improve-codebase-architecture` only after reviewing its limitations. The upstream workflow calls for delegation,
writes a temporary HTML report and opens it with remote Tailwind/Mermaid scripts.
Selection does not authorize those actions. The interactive follow-up needs
`grilling` and `domain-modeling`, which are not bundled. Stop at the report if the
companions are unavailable; glossary/ADR edits are not a side effect of installation.

[ponytail]: https://github.com/DietrichGebert/ponytail/tree/ebd8654c2c627f721eb8f9c0d1bd4090a29f9e10/skills
[addy]: https://github.com/addyosmani/agent-skills/tree/e997ac5b9a74eab332d5e9793bb38a38c8cfdd74/skills/code-simplification
[matt]: https://github.com/mattpocock/skills/tree/6f7f7831a625f040a8e06a0e7954826b87ce775a/skills/engineering
[anthropic]: https://github.com/anthropics/claude-plugins-official/tree/0fbfda5a91f4adc311daca25acc99132f40f0b6e/plugins/code-simplifier

## Overlapping Skills

Pick one primary Skill per role. `catalog/conflicts.json` lists contradicting
pairs; the CLI reports them as warning-only `notes` and `conflicts`. The lean v1 add-ons
`design-landing-core` and `design-portfolio-core` kept one direction Skill each; those direction
Skills were removed on 2026-12-10, and `ui-craft` is the one UI pack for web surfaces.
See [overlap guidance](SKILL_OVERLAP.md).

## Writing / technical diagrams

Select one prose editor: `humanizer` or `writing-clearly-and-concisely` (requires
`accept_limitations: [writing-clearly-and-concisely]`). Select `copywriting` for new
marketing copy and `copy-editing` for existing copy. Select `simple-english` for plain
English documentation. For diagrams, select `mermaid-diagrams`; `diagram-design` was
removed on 2026-12-10. See the
[upstream pins and usage limits](CATALOG.md#writing-and-diagram-add-ons) and
[overlap guidance](SKILL_OVERLAP.md#글쓰기).

## Penpot / competitive research

The v1 add-on `design-penpot` distributed `penpot-foundations`, `penpot-build-screen` and `penpot-anti-slop`; all three were removed on 2026-12-10. `discover-competitive-analysis` is an independent research add-on. See [FREE_DESIGN_RESEARCH_SKILLS.md](FREE_DESIGN_RESEARCH_SKILLS.md).
