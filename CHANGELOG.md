# Changelog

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
