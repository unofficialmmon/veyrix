# Document types

Defaults for a project with no form of its own. A project template, an existing document of the same kind or a
written convention always wins. Use only the parts the reader needs and the facts you have; the order matters more
than the headings. A part with nothing known behind it (a cost, a cause, an issue number) is left out or marked as
open, never filled in.

Contents: README · Design document · Report · User help article · Commit message · PR description · Mixed pages

## README

Reader: someone deciding whether to use the project, and a teammate or contributor setting it up. Job: understand
what it is and get it working.

1. Name and one or two sentences: what it does and for whom.
2. The shortest path to a working result: requirements, install, a minimal example with its expected output.
3. Common tasks or configuration the reader will need next, briefly; link to fuller documents.
4. For contributors: how to build and run the tests, where the code lives, how changes are accepted.
5. License, support or status when they matter to the reader.

Kinds differ: an internal service README puts the owner, how to run it locally, deployment and runbooks first; a
library README puts install and usage first; a configuration repository explains its file map and why choices
were made. Leave out: generic praise, badges that say nothing, sections with no content, long reference material
that belongs in its own page.

## Design document

Reader: whoever approves the design now and whoever maintains the code later. Job: decide, and later understand why.

1. Title, date, status (proposed, accepted, superseded), owner.
2. The question or the decision, in a few lines.
3. Context and constraints: what problem, what must hold, what is out of scope.
4. Options considered, each with its cost and risk; the chosen one and why.
5. The proposal in enough detail to build: interfaces, data, ownership, failure behavior.
6. Rollout, migration and how the result will be checked.
7. Open questions and who decides them.

Leave out: a story of how the team got here unless it explains a constraint; describing a proposal as if it were
built; a cause the evidence does not show.

## Report

Reader: someone who must decide or act from this document alone, without the conversation behind it. Job: know what
happened, what is proven and what is open.

1. The result and what the reader must decide, in three lines or fewer.
2. Evidence in the order of the goals or criteria: what ran, with the command or source and the decisive result,
   and its status as the source recorded it, or the evidence labels the project's reports already use (such as
   `ACTUAL_PASS`, `NOT_RUN`); do not rename a source's status.
3. Limits, risks and what was not done, with the reason.
4. Next steps or the decision asked for.

An acceptance record of a brief run follows `workflow`'s template instead. Leave out: the narrative of the work,
praise, numbers copied from an earlier summary instead of the raw results.

## User help article

Reader: a user of the product, not its developer. Job: finish one task or get one answer.

1. A title that names the task or question.
2. What the reader gets and who it applies to; prerequisites and limits up front.
3. Steps in order, each with what the reader sees; warnings before the step they apply to.
4. The expected result.
5. When it fails: the message, the cause, the fix.
6. Related tasks, as links.

Use the exact labels the product shows. Leave out: greetings, "it's easy", internals the user does not act on,
features that do not exist yet.

## Commit message

Reader: a maintainer reading history later. Follow the project's style first (look at recent commits).

- Subject: what the change does, in the imperative or the project's form, short.
- Body when needed: why, what it affects, what it deliberately does not do. Wrap lines as the history does.
- Trailers the project uses (issue references, co-authors).

Leave out: "This commit…", the list of files, claims about tests that did not run.

## PR description

Reader: the reviewer. Follow the repository's PR template if there is one.

1. What changed and why, in a few lines; link the issue.
2. How it was checked: the commands and their results; what was not checked.
3. What the reviewer should look at closely, and risks or follow-ups left out of this change.

Leave out: a restatement of the diff line by line, decoration, claims beyond the evidence.

## Mixed pages

A page that tries to teach, guide, list reference facts and explain reasons at once serves none of those readers
well. Split by what the reader is doing: learning by doing (tutorial), finishing a task (how-to), looking something
up (reference), understanding why (explanation). A README is a landing page that links to such pages.
