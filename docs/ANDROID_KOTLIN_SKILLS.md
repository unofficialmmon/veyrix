# Android / Kotlin stack add-ons (2026-11-26)

> **Note (2026-12-01):** Written for the v1 CLI, which was removed. Its profiles and add-ons became kits (`kits/`) and single Skills, selected in `veyrix2`; the catalog content below still applies.

This intake adds five opt-in stack Skills. It does not change any existing Skill
snapshot. Catalog presence is not activation: a project receives these Skills only
when its selection names them.

## Selection

Android projects: `navigation-3` (also a kit), `jetpack-compose-performance`,
`compose-ui-testing-patterns`. Kotlin Spring projects: `kotlin-backend-jpa-entity-mapping`,
`kotlin-spring-proxy-compatibility`. Select them in `veyrix2`. None of them is
`conditional`, so no `accept_limitations` entry is required. Still read the
limitations in `catalog/additions.json` before you select one.

## Snapshots

| Add-on / Skill ID | Pinned upstream | License | Scope |
| --- | --- | --- | --- |
| `navigation-3` | [android/skills `navigation/navigation-3`](https://github.com/android/skills/tree/7f7b21730a605d112ca9f79b6e40105ce7b670ee/navigation/navigation-3) | Apache-2.0 | Official Navigation 3 adoption, migration and recipes. Use it only when the project chooses Navigation 3. |
| `jetpack-compose-performance` | [android/skills `jetpack-compose/jetpack-compose-performance`](https://github.com/android/skills/tree/7f7b21730a605d112ca9f79b6e40105ce7b670ee/jetpack-compose/jetpack-compose-performance) | Apache-2.0 | Official Compose performance audit guidance. Some rules depend on the Compose version. |
| `compose-ui-testing-patterns` | [chrisbanes/skills `skills/compose-ui-testing-patterns`](https://github.com/chrisbanes/skills/tree/9427b3a293dbb1f8c8331099020e0c419dbd1481/skills/compose-ui-testing-patterns) | Apache-2.0 | How to pick the smallest Compose UI test seam. Does not install screenshot tooling or run devices. |
| `kotlin-backend-jpa-entity-mapping` | [Kotlin/kotlin-agent-skills `skills/kotlin-backend-jpa-entity-mapping`](https://github.com/Kotlin/kotlin-agent-skills/tree/087f5689c1934135ed58718cdf524525e452b7e9/skills/kotlin-backend-jpa-entity-mapping) | Apache-2.0 | Kotlin JPA/Hibernate entity identity, equality, constraints and fetch traps. |
| `kotlin-spring-proxy-compatibility` | [Kotlin/kotlin-backend-agent-skills `.agents/skills/kotlin-spring-proxy-compatibility`](https://github.com/Kotlin/kotlin-backend-agent-skills/tree/fd0ed521d22efd28221d532c9abab97af0b9bf0e/.agents/skills/kotlin-spring-proxy-compatibility) | MIT | Kotlin final-by-default and Spring proxy/AOP diagnosis. |

Each complete upstream Skill directory is copied byte for byte to `skills/<id>/`.
The repository root license is copied unchanged as `LICENSE.source.txt`. Every
file has a Git blob in `catalog/additions.json`. The intake verified each blob
against the upstream tree at the pinned commit. No Skill body was edited.

`navigation-3` was `EXCLUDE v0.1` in the historical migration ledger because the
initial Android profile did not need it. Its entry carries a
`reintroduced_from_exclusion` record bound to the new source commit. The ledger
itself is unchanged.

## Reviewed and not added

| Candidate | Decision | Reason |
| --- | --- | --- |
| AvdLee `swift-concurrency` | Stays `DEFER` | The historical deferral asks for an upstream correctness review of the task-group cancellation guidance. `references/tasks.md` at AvdLee commit `3b1580d8398e0b5408b3bf0bada0e941a1cfc642` is identical to the reviewed 2026-08 snapshot. There is no new upstream change to review. |
| AvdLee `swiftui-expert-skill` | Stays `EXCLUDE` | The current Skill still tells the agent to run bundled Python scripts that drive `xctrace` and write trace files. The historical operational-tool reason still applies. |
| Kotlin `kotlin-tooling-agp9-migration`, android `agp-9-upgrade` | Not added | Build migrations are outside Veyrix core in the migration ledger. |
| chrisbanes `kotlin-concurrency-and-flow` | Not added | `kotlin-coroutines-flows` is `DEFER`. The ledger says not to mask a deferral with another Skill. |
| skydoves `compose-performance-skills` | Not added | 26 narrow Skills overlap the official `jetpack-compose-performance`. Google advises caution with large Android Skill collections. |

## Limitations

- `host_runtime` is `NOT_RUN` for all five Skills. Fixture tests prove
  deployment, audit and idempotent sync. They do not prove model behavior or
  host loading.
- `compose-ui-testing-patterns` links to the sibling `compose-focus-navigation`
  Skill. Veyrix does not bundle that sibling, so the link does not resolve.
- `kotlin-spring-proxy-compatibility` cites an upstream pipeline document that is
  not in the Skill tree. Its `agents/openai.yaml` is preserved host metadata.
  Veyrix does not configure it.
- None of these frontmatters declares `allowed-tools` or hooks. Deployment is
  not runtime approval in any host.
- The `swift-ios` profile still has no Swift/SwiftUI implementation Skill. See
  the two Swift rows above.
- With the `jpa` add-on, prefer `kotlin-backend-jpa-entity-mapping` for Kotlin
  entity shape, equality and ID modeling. See [SKILL_OVERLAP.md](SKILL_OVERLAP.md).
