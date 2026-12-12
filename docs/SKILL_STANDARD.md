# Standard for own Skills

This standard applies to Skills the owner writes or adapts for this library (`origin: local:authored` or
`local:adapted`). External snapshots keep their upstream bytes and are not edited to meet it.

## Base

- Process: Anthropic `skill-creator` (pinned in `skills/skill-creator/`): draft, test with and without the
  Skill, improve the description from observed misses.
- Format: Addy Osmani's skill anatomy
  ([docs/skill-anatomy.md @ 57d90c8b](https://github.com/addyosmani/agent-skills/blob/57d90c8b288b6d87787e6451f24af6e095ef4488/docs/skill-anatomy.md)):
  Overview, When to use (and when not), Process, then Common rationalizations, Red flags and Verification
  where they change behavior. Equivalent headings are fine.
- The rules below are the owner's decisions. They win over both bases.

## Role and invocation

- One role per Skill. Before adding a Skill, check whether an existing one should be extended
  (`docs/SKILL_OVERLAP.md`).
- Decide the invocation type first.
  - Model-invoked (discipline Skills such as `lean-code`): the description carries the trigger.
  - User-invoked (flow Skills such as `intake`): add `disable-model-invocation: true` to SKILL.md and
    `agents/openai.yaml` with `policy.allow_implicit_invocation: false`. That covers Claude Code, Pi,
    OpenCode V2 and Codex, and probably Antigravity. ZCode has no per-Skill control, so the description
    must also say to use the Skill only when the user names it. The key is outside the agentskills.io
    specification; this library accepts it on purpose.
- Instruction files cannot start a user-invoked Skill on Claude Code: the host blocks the call unless the
  user's message names it. An instruction may only tell the user to start it.
- ZCode shows a warning for the unknown `disable-model-invocation` key; the Skill still works.
- Antigravity does not read the personal Skill folder yet (`docs/GLOBAL_SCOPE.md`), so a user-invoked Skill in
  the global set cannot be started there.
- For a user-invoked Skill, frame the owner's phrases as "Users name it for requests such as ...", after
  "do not select it on your own". On ZCode a bare trigger list invites selection.

## Description

- Third person. Say what the Skill does and when to use it; do not summarize the steps.
- Include the phrases the owner actually types, in Korean and English.
- Name the neighboring Skill for each exclusion ("code review belongs to `lean-code`").
- At most 1,024 characters. Keep the listing text of the deployed set within the rough Claude Code
  budget that `cli/README.md` describes (about 8,000 characters, an estimate).

## Language and size

- SKILL.md and references are written in English. Questions, reports and files written for the owner are
  in Korean. Identifiers, paths, commands and status labels stay unchanged.
- Keep SKILL.md short (aim for 200 lines; never more than 500). Keep references one level deep, and give a
  reference over 100 lines a contents line at the top.
- Describe capabilities, not one host's tool names. Do not add steps that only work around one model.

## Behavior

- Read-only unless the Skill's role is to write. Name every file a Skill may write and where.
- Reports use the evidence labels of the global instructions (`ACTUAL_PASS`, `ACTUAL_FAIL`, `STATIC`,
  `NOT_RUN`, `BLOCKED`). Skill-specific labels are defined in the Skill's output format.
- Follow the project's existing structure and conventions before the owner's defaults.

## Sources and licenses

- Record adapted material in `NOTICE` with repository, commit, path, license and what was used.
- Copy text only from permissive sources (MIT, Apache-2.0, BSD) and keep their notices.
- From share-alike sources (for example Trail of Bits, CC BY-SA 4.0) and proprietary sources (for example
  OpenAI `codex-security`) take ideas only and write new text.

## Evidence before adoption

- Build each Skill through the owner's gates: G0 brief, L1 research, G2 owner decisions, L3 write,
  L4 independent review by a fresh agent, pilot, G5 owner acceptance.
- Pilot: blind comparison with and without the Skill on fixed cases, including pressure cases (time,
  authority, "just do it") and cases where the Skill should stay quiet.
- Give every pilot run its own temporary folder; it shares no writable state (fixture, temporary files,
  home) with other runs or with the owner's environment.
- Block outside network for the agent's commands, including the route the host uses for its own model
  calls, and show it with tests that try each route.
- Turn the host's own web, app and MCP tools off, or record each of their calls per run.
- If a route cannot be closed, ask the owner; count those runs only after the owner accepts the exception,
  and mark it as a limit.
- Before the counted runs, run each condition once and inspect what the judge will receive: the saved
  packet files, checked for all four kinds of body leak (text, sizes, shape, and leftovers that only one
  condition produces).
- Prove each leak check on a packet made like the real ones, with one run per condition, holding a planted
  leak that the check must catch.
- Trigger check: prompts that should start the Skill and prompts that should not, run in the owner's
  default environment. For a user-invoked Skill, check that naming it works and that it does not start
  on its own.
- Record host, model and run count. Label results only for the runs made.

## Records

- `sources/<id>.json` is generated from file bytes by script; never type hashes by hand.
- Add a section to `docs/CATALOG.md`, an entry to `CHANGELOG.md`, and a paragraph to
  `docs/SKILL_OVERLAP.md` when the Skill borders another one.
