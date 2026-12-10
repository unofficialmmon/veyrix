# Audit

Check the whole repository or a named folder or package. Change nothing.
The order and finding criteria are the same as for review. The output follows the audit section of [output format](output-format.md).

## 1. Map the repository

- The target is the folder, package or repository the user named. If none is named, it is the whole repository.
- Read these first: README, deployment and build settings, dependency lists, entry points (main, routes, handlers, jobs,
  CLI commands), tests.
- Find the expected load. If there is none, state your assumption.

## 2. Read deeply

- Follow the main flows to the end.
- Read the risky paths to the end: user input, money, authentication, data writes, background jobs,
  state shared between processes.
- In a large repository, start where mistakes cost the most, not in file order. You may look at recently and often changed files first.
- List the parts you did not read under "확인하지 못한 것".

## 3. Find dead code

Use only read-only commands.

- A type check or compile with unused checks turned on.
- A repository-wide search for each exported name.
- Modules that no import reaches.
- Key-set comparisons between artifacts: i18n keys, env variables, config keys, package scripts.
- Dependencies that nothing imports.
- Do not count generated mirror files as evidence of use.
- Classify each finding as `dead-code`, `test-only-export` or `inconsistency`.
- An export that this repository does not use is not `dead-code` when the repository exposes it to other
  repositories or consumers (a library, a published package, a module another repository imports). Do not report
  it as a finding. Write it under "확인하지 못한 것" with the reason. If a Skill that checks cross-repository usage
  is available (for example `architecture`), hand it there under "넘길 곳".

## 4. Confirm by running

- Confirm claims about suspicious regular expressions, edge values, selectors and the like by running them, not only by reading the source.
- Run only things without side effects: a single test, a REPL, a read-only script. Do not install, write or call external services.
