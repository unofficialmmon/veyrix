---
name: tech-docs
description: 'Decides what a technical document contains and in what order, for its reader: README, design document, report or acceptance record, user help article, commit message and PR description. Follows the project''s existing templates and conventions first, puts what the reader needs first, and leaves out what that reader does not need. Use when writing, restructuring or reviewing such a document, and for requests such as "README 써 줘", "README 정리해 줘", "설계 문서 써 줘", "보고서 정리해 줘", "도움말 문서", "PR 설명 써 줘", "커밋 메시지 써 줘", "문서 구조 잡아 줘", "write the README", "draft the PR description". Wording of the sentences belongs to natural-writing; whether code comments exist belongs to lean-code; the acceptance record of a brief run follows workflow''s template; API contract documents belong to api-contract; diagrams to mermaid-diagrams.'
---

# tech-docs

Give each technical document the parts its reader needs, in the order they need them. A document is good when its
reader can do the next thing without asking: run the project, decide on a design, accept a change, finish a task.

- Language of the document: the one the user asks for; otherwise the one the project's documents of the same kind
  use; otherwise the language of the request. Write notes and reviews to the user in Korean unless they use
  another language.
- Write only the document you were asked for, at the path the user gives or the document's usual place in the
  project (`README.md` at the root, an existing docs folder, the PR body file named in the request). Return the
  draft in your answer only when no such place exists. When the user asks only to check or review, change
  nothing (see [Reviewing a document](#reviewing-a-document)).
- Evidence labels you use to report your own work (`ACTUAL_PASS`, `NOT_RUN` and the like) do not go into a
  README, PR description or report unless that document's form uses them; there, state the result in words or
  keep the status the source recorded, as the source wrote it.
- Verify what the document says against the repository; do not describe commands, options or behavior you did
  not find.

## When not to use

- Sentence-level wording and AI-sounding prose: `natural-writing`. Use it after the structure is settled.
- Whether a code comment exists or is accurate: `lean-code`. HTTP API contracts and OpenAPI: `api-contract`.
- The acceptance record of a brief run: follow `workflow`'s template; this Skill does not change it.
- If one of those Skills is missing or not allowed, still work only on the document's content and order; say in
  your report what you left for it.

## Process

1. **Find the reader and the job.** Who opens this document and what must they be able to do after reading it:
   use the tool, change the code, approve a decision, review a change, solve one problem? If the request and
   the repository do not tell you, and the answer changes the document, ask one question with your
   recommendation.
2. **Find the project's own form.** Templates (`.github/PULL_REQUEST_TEMPLATE.md`, issue and ADR templates),
   existing documents of the same kind, commit history style (subject length, prefixes, trailers),
   contributing guides. When the project has a form, use it; the defaults in
   [document types](references/document-types.md) apply only where it has none.
3. **Collect the facts from the repository.** Commands, versions, paths, configuration keys, results of checks
   you ran. Mark what you could not verify instead of guessing. A document that claims a command works must
   point to one that does. When the document is drawn from given material (meeting notes, a thread, results),
   it says what the material says: a detail, step or number you add yourself is marked as your proposal or
   listed as an open question, never written as decided.
4. **Choose the parts and their order** from the reader's job: what they need first comes first. Keep one kind
   of content per section: steps, reference facts, reasons and decisions do not mix in one paragraph. Link to a
   longer document instead of repeating it.
5. **Leave out what this reader does not need:** sales text, the history of how the document was written,
   badges or sections with nothing behind them, internals a user does not act on, promises about the future,
   placeholders.
6. **Write it, then check it as the reader.** Every step can be followed as written; every fact matches the
   repository; nothing claims a check that did not run. Then apply `natural-writing` to the prose you were
   allowed to change, if it is available.

## Changing an existing document

When asked to tidy, update or fix a document that already exists, first check it as its reader: do its commands,
paths and options match the repository, is what the reader needs first near the top? Fix what is wrong or missing
and leave the rest, including its order, headings and wording. Rewriting a working document into this Skill's
defaults is not an improvement. Say what you checked and why you changed little. Restructure only when the user
asks for it, and then within what they asked.

## By document

Read [document types](references/document-types.md) for the default parts of each kind:

- **README:** what it is and why, how to get something working quickly, where to go next.
- **Design document:** the decision or question first, context and constraints, options with trade-offs, the
  proposal, rollout and verification, open questions.
- **Report:** the result and what the reader must decide first, then evidence with its status, limits and what
  was not done.
- **User help article:** one task or one question, prerequisites, steps with the expected result, what to do
  when it fails.
- **Commit message and PR description:** what changed and why, how it was checked, what reviewers should look
  at, what was left out.

## Reviewing a document

When asked only to review, change nothing and report (in Korean unless the user uses another language) with
[the review format](references/output-format.md): missing parts for the reader, parts in the wrong place, parts
to cut, facts that do not match the repository.

## Common rationalizations

| Thought | Answer |
|---|---|
| "A complete README has every standard section." | It has the sections its reader needs. Empty sections are noise. |
| "The project's template is clumsy; mine is better." | The project's form wins. Mention the difference in one line if it matters. |
| "I'll describe the command from memory." | Find it in the repository or mark it unverified. |
| "The design doc should show how we got here." | Lead with the decision; history goes only where it explains a constraint. |
| "The notes skip a step; I'll fill it in." | Mark it as a proposal or an open question; the reader takes the document as decided. |
| "While I'm here, I'll restructure it." | A document that works keeps its form; fix what is wrong. |
| "Add a roadmap to look thorough." | A promise nobody made is a wrong fact. |

## Red flags

- A command, option, path or result in the document that the repository does not show.
- A section heading with nothing or only filler under it.
- The reader's first question answered on the third screen.
- A project template ignored, or rewritten without being asked.
- A check reported as passed that did not run.

## Verification

- [ ] The reader and their job are clear, and the first part serves them.
- [ ] The project's template or existing form is followed where it exists.
- [ ] Every command, path, option and result matches the repository or is marked unverified.
- [ ] Each section holds one kind of content; nothing the reader does not need remains.
- [ ] Nothing beyond the given material is written as decided; own additions are marked as proposals.
- [ ] Unless a restructure was asked for, an existing document kept its form; only what was wrong or missing changed.
- [ ] Only the requested document was written or changed.
