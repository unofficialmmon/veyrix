# Profiles and add-ons

Profiles are explicit, versioned inputs. No stack is inferred. All IDs below
are availability/routing contributions, not instructions to eagerly load them.
A profile name alone does not prove runtime or complete language expertise.

## Global profile

`global-core` is for `veyrix --global` only and is refused for projects. It is intentionally
empty until candidate Skills pass behavioral evaluation; select global Skills with `--addon`.
See [Global scope](GLOBAL_SCOPE.md).

## Base profiles

| Profile | OMO role and selected IDs |
| --- | --- |
| `frontend-web` | designer: `frontend-design`, `web-design-guidelines` |
| `react-native-expo` | designer: `animate-expo`, `ui-ux-pro-max`; Vercel native reference is an explicit conditional add-on |
| `flutter` | fixer: `flutter-add-widget-test`, `flutter-build-responsive-layout`, `flutter-setup-declarative-routing` |
| `java-spring-maven` | fixer: `java-style`, `maven-build`, `plain-code`, `spring-boot` |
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

`plain-code` is a pilot in `java-spring-maven` only. It selects the framework's
standard implementation path before structure is added. Projects receive it only
after they explicitly adopt a pin that contains it; existing pins are unchanged.
Other profiles are decided after the [pilot evaluation](PLAIN_CODE_PILOT.md).

## Profile composition review (2026-11-28)

A base profile holds only Skills that every project on that stack can use. Testing,
quality, and design-direction Skills stay explicit add-ons. The review kept every
profile unchanged:

| Gap | Candidates | Decision |
| --- | --- | --- |
| `frontend-web`, `react-native-expo`, `swift-ios` select only `designer` | `vercel-react-native-skills`, `swift-testing-expert` | No change. Both are `conditional`, and `tools/check_catalog.py` keeps conditional IDs out of profiles. No stack-neutral implementer Skill exists for `frontend-web`. |
| No profile selects a testing Skill | `vitest`, `react-testing`, `python-testing-patterns`, `compose-ui-testing-patterns` | No change. Each assumes a test framework the stack does not imply; two are `conditional`. Use the add-on. |
| `plain-code` exists only in `java-spring-maven` | Other fixer profiles | No change. The [pilot evaluation](PLAIN_CODE_PILOT.md) has not been run. |
| `engineering-quality` is not in any profile | All profiles | No change. It is an opt-in quality layer and conflicts with `verification-before-completion` (warning only). |

## Optional add-ons

| Add-on | OMO role and selected IDs |
| --- | --- |
| `api` | fixer: `api-contract` |
| `compose-ui-testing-patterns` | fixer: `compose-ui-testing-patterns` |
| `engineering-quality` | fixer/oracle: `engineering-quality`, `regression-proof`, `security-review` |
| `frontend-craft` | designer: `animate`, `design-taste-frontend`, `emil-design-eng`, `redesign-existing-projects`, `review-animations`, `web-design-guidelines` |
| `generated` | fixer: `generated-code` |
| `jetpack-compose-performance` | fixer: `jetpack-compose-performance` |
| `jpa` | fixer: `jpa-patterns` |
| `kotlin-backend-jpa-entity-mapping` | fixer: `kotlin-backend-jpa-entity-mapping` |
| `kotlin-spring-proxy-compatibility` | fixer: `kotlin-spring-proxy-compatibility` |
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
| `python-testing` | fixer: `python-testing-patterns` |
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
profile: python
addons: [python-testing]
accept_limitations: [python-testing-patterns]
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
[all 16 ordered recipes, vendor choices and 67 TypeUI style choices](DESIGN_SKILLS.md).
`catalog/design-workflows.json` maps every recipe to its exact add-on and required
limitation acceptance. UI Craft command lenses explicitly select their core
companion; Stitch generate explicitly selects its design-system/prompt companions.
There is no implicit dependency installer or automatic pipeline.

Use `veyrix addons` to inspect the complete pinned catalog. Select one style
packet with `--addon typeui-<style>`, not every visual style at once. Choose the
base profile from the actual project stack; `frontend-web` does not assume Vite
and `react-native-expo` does not install Expo or native modules.

## Independent design add-ons

All 133 design-suite Skills have a minimal explicit selector in
`catalog/design-selectors.json`. Of these selectors, 103 select one Skill and 30
include only declared required companions.

Use `--addon emil-design-eng` without Taste, and select `animate`,
`review-animations`, `design-taste-frontend`, `redesign-existing-projects` or
`web-design-guidelines` independently. Existing aliases such as `mobile-web` and
`expo-motion` remain valid. `gstack-design-review` remains the historical two-Skill
bundle; `gstack-design-review-only` is the single live-review alternative.

UI Craft lenses retain their `ui-craft` core. Stitch generation retains only its
declared prompt/design-system companions. Conditional acceptance still applies.
See [the complete selector index and existing-project migration](DESIGN_SELECTION.md).
Replace unwanted bundles in the manifest before applying a source update; adding
an individual add-on does not subtract Skills selected by other add-ons/profiles.

## Android / Kotlin stack add-ons

`navigation-3`, `jetpack-compose-performance` and `compose-ui-testing-patterns`
are opt-in for Compose projects. `kotlin-backend-jpa-entity-mapping` and
`kotlin-spring-proxy-compatibility` are opt-in for Kotlin Spring projects.
`kotlin-android` and the other base profiles are unchanged. See the
[pins, limits and reviewed exclusions](ANDROID_KOTLIN_SKILLS.md).
With `jpa`, prefer `kotlin-backend-jpa-entity-mapping` for Kotlin entity shape,
equality and ID modeling.

## Simplicity and architecture

Each ID below is a separate `--addon`. Pick by task, not popularity. None changes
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

`plain-code` is not an add-on in this table. It is the base-profile pilot
described above: a short implementation-time default without a session mode or
response style. `ponytail` is a session mode that the user turns on; the two
simplifiers clean up code that already works.

Use `--addon improve-codebase-architecture --accept-limitations improve-codebase-architecture`
only after reviewing its limitations. The upstream workflow calls for delegation,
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
pairs; the CLI reports them as warning-only `notes` and `conflicts`. Lean
`design-landing-core` and `design-portfolio-core` keep one direction Skill each.
See [overlap guidance and TypeUI families](SKILL_OVERLAP.md).

## Writing / technical diagrams

Select one prose editor: `humanizer` or `writing-clearly-and-concisely` (requires
`accept_limitations: [writing-clearly-and-concisely]`). Select `copywriting` for new
marketing copy and `copy-editing` for existing copy. Select `simple-english` for plain
English documentation. Select `diagram-design` for HTML/SVG diagrams; it requires
`accept_limitations: [diagram-design]`. See the
[upstream pins and usage limits](CATALOG.md#writing-and-diagram-add-ons) and
[overlap guidance](SKILL_OVERLAP.md#글쓰기).

## Penpot / competitive research

`design-penpot` distributes `penpot-foundations`, `penpot-build-screen` and `penpot-anti-slop` as conditional guidance. Each requires explicit `accept_limitations`. `discover-competitive-analysis` is an independent research add-on. See [FREE_DESIGN_RESEARCH_SKILLS.md](FREE_DESIGN_RESEARCH_SKILLS.md).
