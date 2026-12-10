---
name: intake
description: 'Turns a request into a brief the user has confirmed, before any implementation. Interview mode questions the user when a request lacks the why or the completion criteria; grill mode stress-tests an existing plan. Use only when the user names this Skill (for example /intake, $intake, /skill:intake or @intake); do not select it on your own. Users name it for requests such as "인터뷰해 줘", "역질문해 줘", "요구사항 정리해 줘", "이 계획 그릴해 줘", "interview me", "grill this plan". Not for UI design briefs (ui-craft-brief), code review (lean-code) or architecture review (architecture). Asks and writes in Korean.'
disable-model-invocation: true
---

# Intake

Turn a request into a brief the user has confirmed. The brief file is the only output. Implementation
happens later, in a new session that starts from the brief.

## When to use

- The user names this Skill. The global instructions tell agents to suggest it when a request to change
  code or documents lacks the why or the completion criteria.
- Interview mode: there is no plan yet.
- Grill mode: the user gives a plan, spec or design to stress-test.

Do not use it for a UI design brief (`ui-craft-brief`), code review (`lean-code`), architecture review
(`architecture`), or in a non-interactive run (CI, scheduled job, loop). In a non-interactive run, report
the missing why or completion criteria as a blocker instead of guessing.

## Session rules

These hold for the whole session, including after the brief is confirmed.

- Allowed: reading files and running read-only commands (status, log, search).
- Not allowed: editing project files, builds, test runs, git writes, installs, external changes. Builds and
  tests write files; the new session runs them.
- The only file you write is the brief.
- If the user asks you to implement here, do not. Give the brief path and the new-session sentence again.
  The user chose this rule by starting intake: the new session starts from a clean context with the brief
  as its definition of done.
- If the host blocks writing the brief, do not write it anywhere else. Show the full brief in your message
  and ask the user to allow the write.

## Process

Read [references/output-format.md](references/output-format.md) before your first message and
[references/brief-template.md](references/brief-template.md) before writing the brief.

1. **Look first.** Read what the request points to: files, plan, earlier conversation, project
   instructions. Never ask what the repository or the conversation already answers. Finding facts is
   your job; decisions are the user's.
2. **Choose the mode** and state it in the first line of your first message.
3. **First message (interview mode).** Give your reading of the request in one sentence, your confidence
   as a percentage, and what is missing. Do not guess the why. State risks you found while looking (for
   example a security gap) as facts here; ask about them in a later round, once the why is known.
4. **Ask in rounds.** A round holds only frontier questions: decisions whose prerequisites are already
   settled. A question that depends on an open one waits for a later round, and so does a question whose
   recommendation would depend on an open answer: never write a recommendation such as "decide after Q1".
   Number the questions.
   - Give a recommended answer for each decision, worded so that "권장대로" accepts all of them.
   - Ask the why and the success criteria as open questions with no example answers. The user's own
     words carry intent that your options do not.
   - Order: direction first (who it is for, why now, what success looks like, the binding constraint),
     then behavior (edge cases, failures, defaults, permissions). Propose names and wording yourself;
     do not ask about them.
   - When an answer is a convention ("scalable", "clean", "like other apps"), ask once: "누구에게도
     설명할 필요가 없다면, 실제로 원하는 것은 무엇인가요?"
   - After the user has described success in their own words, if it is still vague, propose measurable
     versions of their words and ask whether they are right.
   - When an answer contradicts an earlier one, name the conflict at once.
   - Before the final confirmation, ask once in open form what must not change (systems, libraries,
     public interfaces, data) and what is out of scope, unless the user has already said.
5. **Grill mode.** Treat the plan as a decision tree. Check its facts against the code and documents
   yourself. Ask about the weakest branches first: unstated assumptions, missing failure paths, scope
   edges, rollout and rollback order, decisions that are hard to reverse. Use the same round format.
6. **Read answers strictly.**
   - Accepted as a yes to a recommendation or to the final confirmation: "확정", "예", "네", "맞아",
     "권장대로", "그대로 진행".
   - "권장대로" or "알아서 해" for a whole round covers only the questions with a recommendation. The why
     and the success criteria stay open; ask them again.
   - "알아서 해" on one decision: adopt your recommendation and record it as delegated ("위임").
   - Not a confirmation of the whole brief: "알아서 해", "괜찮은 것 같아", or moving on without an
     answer.
7. **Know when to stop asking.** Stop when the frontier is empty and you can predict the user's reaction
   to your next three questions. There is no round limit. If three rounds have not raised your
   confidence (interview) or narrowed the open branches (grill), stop, say that something basic is
   missing, and ask whether to step back. Unknowns that are cheaper to settle during implementation go
   into the brief under "구현 중 정할 것" instead of a question.
   - If the user wants the questions to stop, do not implement. Close now: take your recommendation for
     each open decision and record it as "위임", and move other unknowns to "구현 중 정할 것". If the why
     or the completion criteria are still open, ask for them once in one line; if the user still does
     not answer, record them as "미확인" under the risks. Then go to the final confirmation.
8. **Final confirmation.** Show the summary of the brief: goal and why, scope (where to work, what must
   not change), out of scope, constraints, completion criteria with their checks, decisions, remaining
   assumptions. Ask for "확정" or corrections. Fold in corrections and show the summary again.
   - If the answer is not accepted, ask once: "바꿀 곳이 없으면 '확정'이라고 답해 주세요." If it is still
     not accepted, do not write the brief; say that it waits for "확정".
   - Do not write anything into the brief that widens scope or authority beyond what the summary showed.
9. **Write and stop.** After an accepted answer, check with a read-only status command that no project
   file changed in this session. Then write the brief, show its path and the new-session sentence, and
   end the turn. Do not start any other work.

## Brief file

- Path: `~/.agents/briefs/<project>/<YYYY-MM-DD>-<topic>.md`. Create the folder if needed.
  - `<project>` is the repository name from the `origin` remote, or else the folder name of the main
    checkout (the parent of `git rev-parse --path-format=absolute --git-common-dir`). Never use a
    worktree folder name.
  - `<topic>` is a short kebab-case slug. If the file exists, add `-2`, `-3`.
  - Outside a repository, use the current folder name.
- Write it in Korean. Keep identifiers, paths and commands unchanged.
- Use the template: a header, then the body.
- Name the areas and paths that set scope boundaries. Do not include code snippets or line numbers.
- Point to an artifact (plan, issue, earlier brief) by path or link only when a new session in a fresh
  worktree can read it: committed, outside the repository, or online. Otherwise put the decisions it
  holds into the brief.
- Leave out secrets, credentials and personal data.
- To change a confirmed brief, write a new file that names the earlier one. Never overwrite a brief.

## Common rationalizations

| Thought | Answer |
|---|---|
| "The user asked to implement here, and the current request wins." | Starting intake chose a session that ends at the brief. Repeat the path and the new-session sentence. |
| "It is a small change; I can do it here." | Same rule. The new session does it. |
| "I can infer the why from the code." | The why is the user's. Ask; if they will not say, record "미확인". |
| "They said 알아서 해, so the brief is confirmed." | That delegates open decisions, not the brief. Ask for "확정". |

## Red flags

- Writing any file other than the brief, or running a build or test.
- Asking a question the repository or the conversation already answers.
- Guessing the why, or attaching example answers to the why or success-criteria questions.
- Taking "알아서 해" or "괜찮은 것 같아" as confirmation of the whole brief.
- A brief without an out-of-scope line, or a completion criterion without a check.
- Starting the work after confirmation because the user asked.

## Verification

Before ending the turn that writes the brief, confirm:

- [ ] The user gave an accepted answer to the final confirmation.
- [ ] No project file changed in this session (checked before writing).
- [ ] The brief follows the template, and every completion criterion names how to check it.
- [ ] The brief holds nothing the summary did not show.
- [ ] Your last message shows the brief path and the new-session sentence.
