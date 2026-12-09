# Veyrix 2 CLI (`veyrix2`)

TypeScript rewrite described in [docs/REDESIGN.md](../docs/REDESIGN.md). It replaced the Python v1 CLI
(`veyrix`), which was removed on 2026-12-01.

## Optional Harness command

The [integrated tarball](../README.md#install) provides `veyrix2 harness --help` on Linux with Node 24.15.0. Run `veyrix2 harness pilot` for the bundled first-use guide; reading it does not start a task or connect to Docker. For a small existing Node Git copy without Harness config, `veyrix2 harness draft-config --help` explains how to print a read-only Docker Gate proposal. It neither trusts nor runs project code. It has no `vh` bin. The same package provides `veyrix2 harness log` on macOS and Linux with Node 22+. A CLI-only source build also supports logging; only the Gate verifier requires the integrated build. `veyrix2 harness verify` does not perform a Skill evaluation, `sync`, or task approval.

## Local sessions on macOS and Linux

### Automatic zsh connection

Run [`veyrix2 harness log connect`](../README.md#mac-connect-assist-to-new-zsh-terminals) once after installing the single global package to register all three adapters. Installation itself never registers anything. Fresh interactive zsh terminals load a marked block at the end of `~/.zshrc`. It uses the absolute Node and installed module, not the current project's PATH, and does not start a host at login. The session defaults remain local, with excerpts off. No shell or host setting is changed by installing, upgrading or `npm ci`; only `connect` writes the block.

Existing aliases and user functions win. A prior manual metadata-only/Pi-only activation using the newly installed CLI can be upgraded **in memory** if its function is unchanged. An existing explicit full-assist mode (including excerpts) is left alone. `veyrix2 harness log disconnect` removes only the unchanged managed block. It restores any pre-existing manual setup on the **next** terminal, not necessarily an unwrapped host. Local records are never deleted. Running `connect` from a new user-owned prefix updates the unchanged block. `connect` refuses a source checkout; it pins only an installed package. Disconnect **before** removing the package. Plain npm uninstall does not run a disconnect hook; a leftover block skips a missing executable/module.

Supported: interactive zsh reading the ordinary user-owned `~/.zshrc`, with existing hosts on PATH there. A symlinked, hard-linked, unsafe, customized marked or oversized rc file is refused. No sudo, shared/writable installation paths or alternate `ZDOTDIR`. A startup file that exits early, changes ZDOTDIR internally or disables rc files can prevent loading. Veyrix never executes the user's rc to discover that configuration; registration is not proof that a host received a hook. To diagnose, use a new zsh and `type pi`; inspect `review` for actual observations.

### Manual connection for a single shell

Use this alternative instead of `connect`, in a trusted zsh or Bash terminal:

```sh
veyrix2 harness log shell          # inspect the shell functions before evaluating them
eval "$(veyrix2 harness log shell)"
codex                              # or pi / claude; even --version counts as an invocation
veyrix2 harness log history        # same launch folder after the host exits
```

Once the connection works, optionally add the `eval` line to your own `~/.zshrc` or `~/.bashrc` for future terminals. Existing aliases/functions are not replaced. `command codex` bypasses the wrapper once. Remove the optional line and start a new terminal to disconnect. Already-open sessions and GUI clients are not recorded.

After a session, use `veyrix2 harness log feedback ID rework --note` to enter one optional **non-sensitive** observation (use an actual ID from history). Use `history --json` under `veyrix2 harness log` for the last 50 starts and their finding counts. The logger stores the host, times, observed exit code and optional feedback privately under `~/.veyrix-session-log/`. It does not upload data, scan host profiles, or collect arguments, conversations, terminal output or source. Unobserved exits are unknown. Exit 0 is not a Gate result.

### Review an intervention across Pi, Codex and Claude Code

**After `veyrix2 harness log connect`, skip the activation commands below.** For a manual connection instead, in a fresh zsh/Bash replace the old activation line (do not append a second one). Inspect `veyrix2 harness log shell --assist` first. Use one of:

```sh
eval "$(veyrix2 harness log shell --assist)"             # rule, host/turn IDs, tool names, decisions, Stop observation
# OR, to see your original wording and the model's visible reply after exit:
eval "$(veyrix2 harness log shell --assist --excerpts)"  # also stores at most 180 characters of each locally
```

Run bare `pi`, `codex` or `claude` from the project as usual. For Codex, open **`/hooks`** on first use, inspect and trust the four Veyrix command hooks (prompt, pre-tool, post-tool, stop) if appropriate. **Do not bypass hook trust.** A managed policy or a declined hook can leave all or part of a turn unobserved. Claude receives session-only settings; Codex receives session flags. Veyrix does not write host settings or approval records. Only enable hooks from an installation you trust; review them after updates. The wrappers also support `codex resume ID`, `claude --resume ID` and the Pi forms below. Flags such as `--version`, batch mode, aliases/functions and GUI sessions do not automatically load this adapter.

**What the rule actually does:** a complete opening line such as “리뷰만 해줘.”, “검토만 해줘”, “코드는 수정하지 말고 검토만 해줘”, “파일은 수정하지 마세요”, “Review only” or “Do not edit files” declares a review-only request. Put details on subsequent lines. A direct Pi `edit/write`, Claude `Edit/Write`, or Codex `apply_patch` in that same request receives a denial explaining what the user asked for and suggesting a finding instead. Other requests are not automatically restricted. A looser review-related phrase plus an observed edit becomes a **candidate for human review**, not a block or bug verdict. The scope is not a sandbox: shell commands, MCP, subagents, other tools and arbitrary semantic intent are not covered.

**After closing the host**, in the same launch directory:

```sh
veyrix2 harness log review                  # most recent launch, or review ID [--json] for a specific one
veyrix2 harness log history                 # find another launch ID
veyrix2 harness log missed ID TURN          # paste IDs from review, type a non-sensitive local note
veyrix2 harness log review ID --original /path/to/session.jsonl  # optional Claude/Codex native result check
veyrix2 harness log improvements            # recent 50 launches: observed requests, operator notes and potential misses
```

Each request points back to the native session and its request ID. The review separates what the user asked, what direct editing tool the model called, what Veyrix decided, and the last observed Stop/reply. If a hook or reply was not observed it stays unknown. A Codex/Claude `DENY_REQUESTED` is the hook's decision, **not proof of delivery**. To check delivery, explicitly select the host's original local JSONL with `--original FILE`. Veyrix matches the session ID, tool-call ID digest and per-decision nonce in a native tool result, not a model's assertion. `MATCHED` means the denial is present in that result; `NOT_CONFIRMED` does not mean it never happened. The read-only check accepts one user-owned regular file (no final symlink, not group/world writable, maximum 16 MiB); it does not import messages. Pi confirms its nonce in the final native tool error in-session instead. The local records are not authenticated, tamper-proof audit logs. They do not prove a successful task, test, or the effect of Veyrix on model quality. Keep the normal host transcript for full context. Veyrix never follows a hook's transcript path. Optional excerpts and improvement notes may contain sensitive text: use metadata-only mode when appropriate. They are private local records, not redacted, encrypted, uploaded, or automatically deleted. Pi also has the native branch review below.

### Pi: what did Veyrix do in the original conversation?

Plain `log shell` only counts launches. It does not intervene. To opt into the **failed edit advice** rule, replace (do not append to) the activation line with `eval "$(veyrix2 harness log shell --pi-assist)"` and start a fresh shell. This does not install a global Pi extension. Bare `pi`, `pi -r` / `pi --resume`, and `pi --session ID` load the packaged extension; other invocations (including `pi --version`), Codex and Claude keep their original behavior. A Pi status indicator shows when the rule is loaded.

When a **direct Pi edit tool reports an error**, Veyrix adds a recovery hint to the error returned to the model. It does not edit the file, override a permission failure, or trigger an extra model call. In the original conversation:

- `/veyrix-review`: display the last five user requests on the **current session branch**, excerpts of visible model replies, tool requests/results, confirmed hints and subsequent successful edits on the same literal path. Confirmation requires both a Veyrix event and the matching text in the final tool result. A later edit success says nothing about task completion, test results or causation.
- `/veyrix-missed <non-sensitive note>`: attach a local improvement suggestion to the most recent request. It is not an authenticated bug finding or a message to the model. Review it in the same report.
- After exit, `veyrix2 harness log history` shows the number of hints observed **in that invocation** and the native Pi session ID. Reopen it with the indicated command in an assist-enabled shell. Disabled, old or unlinked launches show **not observed**, not zero interventions. If an old Pi conversation still exists, select it with `pi --resume`; a failed edit without a matching receipt is only a possible missed opportunity, not proof of an inactive or defective harness.

In the Pi-only mode, Veyrix does not copy conversation text into its shell log or scan host profiles. Original text excerpts are shown locally on request. Recovery hints go to Pi's already-configured model in the normal tool result. Veyrix metadata and explicit improvement notes are stored in Pi's own session; notes use Pi custom entries excluded from model context. The Pi-only shell index contains IDs, not messages. In the separate `--assist` mode above, Pi decisions and explicit missed notes also appear in the cross-host review. Request/reply excerpts are copied there only with `--excerpts`.

## Screens (V2)

Run in a terminal:

```sh
veyrix2          # first run: PC setup (agents, protection level, library); afterwards: the project screen
veyrix2 setup    # open PC setup again
veyrix2 status   # print the same facts as text (also what `veyrix2` prints outside a terminal)
```

Keys: `↑↓` move, `Space` on/off, `Enter` next / review and apply, `Esc` back, `s` find a Skill,
`a` agents for this project, `g` global scope, `k` all kits, `t` team sharing, `y` sync the library, `x` leave
out conflicting Skills (work PC), `z` undo, `q` quit. In Find a Skill, `Tab` registers a new Skill.

- **PC setup** (`~/.veyrix/machine.json`, never synced): which of the six agents this PC uses, the
  protection level (personal: back up and overwrite; work: stop), and the library folder.
- **Project screen**: the project is identified by its Git remote (`github.com/owner/repo`), so every PC
  finds the same selection. Without a remote the key is `local/<folder name>`: another PC finds it only
  under the same folder name, and `veyrix2 status` says so. When such a project later gets a remote, the
  project screen loads the `local/<folder name>` selection; confirming it saves it under the new key and
  removes the old entry in one library commit. `status` and `sync` point to the screen and move nothing
  themselves. On a first visit, kits whose signals match are pre-checked with their
  evidence, e.g. `pom.xml: spring-boot`. Nothing is written until you confirm.
- **Kits** live in the library's `kits/<id>.json`: a list of Skills plus `match` rules
  (`{"file": ["pom.xml"], "contains": "spring-boot"}`; any rule matches). Only files at the project root
  are read; project code is never run. The initial kits mirror the v1 profiles and add-ons.
- **Selections** are saved in the library's `projects/<key>.json` (kits, added Skills, agents turned off
  for this project).
- **Agents for this project** (`a`): a change takes effect only after Enter on the home screen and the
  review. Until then the home screen says `아직 적용 안 됨`. `veyrix2 status` lists the project's agents
  and the ones turned off here, and reports an agent change that is not applied yet.
- **Find a Skill** searches IDs and descriptions and shows each Skill's evaluation verdict and `[제한]`
  for Skills with limitations; the review screen prints those limitations before you apply.
- **Register a new Skill** (`Tab` in Find a Skill, on the project or global screen): type a GitHub folder
  URL, `owner/repo/path[@ref]`, or a Git URL followed by the folder path. Veyrix fetches it, scans it and
  shows the source, pinned commit, license, size and what the Skill can do. Each finding that stops
  registration must be allowed one by one with `Space` (the same rule as `library add --allow <code>`);
  nothing is written before `Enter`. The new Skill goes into the current selection.

## Library (V3)

The library is the veyrix repository. In PC setup, choose one of:

- **Managed by Veyrix** (`~/.veyrix/repo`, cloned from the address you type). Changing a project's
  selection commits only that `projects/<key>.json` file locally; `y` on the project screen or
  `veyrix2 sync --yes` fetches, fast-forwards and pushes. Local commits Veyrix made itself (subject
  `veyrix: ...`) that touch only `projects/`, `skills/`, `sources/`, `evals/results/`, `global.json` or
  `catalog/quality.json` are replayed on top of new remote commits; any other local commit, a conflict or
  an uncommitted change to a tracked file stops and asks you to resolve it with Git. `veyrix2 sync` and
  `veyrix2 global sync` without `--yes` only fetch and count what a real sync would pull and push.
- **A folder you manage** (for example a development checkout). Veyrix writes selections there but never
  commits or pushes.

```sh
veyrix2 library add https://github.com/owner/repo/tree/main/skills/name   # preview: source, commit, license, abilities, findings
veyrix2 library add owner/repo/skills/name@v1.2.0 --yes                     # add (pinned to the exact commit)
veyrix2 library outdated                                                    # compare each added Skill with its source
veyrix2 library update name --yes                                           # re-download, rescan, replace
veyrix2 library update name --source owner/new-repo/skills/name --yes      # the upstream moved: follow it
veyrix2 sync --yes                                                          # update the library, apply this project's saved selection
```

Run `sync` from a project folder. In the library folder itself it syncs the library and skips the project
step.

Adding a Skill downloads one commit, scans it and records `sources/<id>.json` (repository, ref, commit,
path, license, file hashes). `library add` and `library update` import only regular files from the Git
tree, without execute bits. They skip symlinks rather than following or copying them. The review lists
skipped links in the Skill folder; `SKILL.md` itself must be a regular file. A regular repository-root
license is copied as `LICENSE.source.txt` if the Skill folder has no license of its own. Updating a curated
catalog Skill also removes its static entry from `catalog/quality.json`: from then on `sources/<id>.json`
owns its files ([Catalog](../docs/CATALOG.md)). When the source moved on but the Skill's files did not change,
`library update` records only the new commit (and the new source with `--source`), so `library outdated` stops
reporting it. The scan reports abilities (`scripts`, `network`, `native-frontmatter`,
`binary`) and stops on hidden or direction-changing characters, download-and-run (`curl … | sh`),
decode-and-run and destructive commands. A stopping finding needs an explicit `--allow <code>`; there is
no general override. In text files, regardless of extension, the scan ignores one leading UTF-8 BOM
(`EF BB BF` at byte zero) only if the whole file is valid UTF-8 without NUL bytes. A second BOM,
`U+FEFF` later in the file, word joiners and bidi controls still block registration. This affects only
the scanner and metadata view: copies and SHA-256 records include the original bytes. The scan does
not decode binary resources or certify a Skill as safe.

## Share mode (V4)

By default deployed Skills stay on your PC and out of Git. For a team project, press `t` on the project
screen or run `veyrix2 share`:

- `veyrix.json` (kits and Skills) is written at the project root and becomes the selection in force.
- `.agents/skills/` copies are no longer hidden from Git. Veyrix does not commit the project; you review
  and commit (`git add veyrix.json .agents/skills`).
- Agent links (`.claude/skills`) and `.veyrix/` stay on each PC. Windows junctions store
  absolute paths, so links are never committed.
- Teammates without Veyrix: Codex, Pi, OpenCode and Antigravity read the committed copies directly.
  Claude Code and ZCode need links, so those teammates run `veyrix2` once.
- On a teammate's PC, a committed Skill folder that matches the library byte for byte is taken as
  Veyrix's own. Different bytes (for example an older library) are a conflict as usual: a work PC stops.
- Agents turned off for the project stay personal (in your library entry), not in `veyrix.json`.

`t` again or `veyrix2 unshare` moves the selection back to your library, deletes `veyrix.json` and hides
the copies again. Copies already committed stay tracked unless you choose `u` on the screen or pass
`--untrack`, which runs `git rm --cached` (files stay on disk).

## Git worktrees

Deployed Skills and Claude Code links are not in Git, so a new worktree (`git worktree add`, or a tool
such as Orca that makes one per task) starts without them. Run `veyrix2 sync --yes` in the worktree's
setup step. Share mode needs this too: the committed `.agents/skills` copies come with the checkout, but
the `.claude/skills` links are never committed.

- Every worktree of a repository uses the same project key: the remote's key, or, without a remote, the
  main worktree's folder name. Veyrix writes files only in the current worktree.
- The exclude block is in the repository's shared `info/exclude`, so it covers every worktree.
- When the library has no saved selection for the key, `sync` in a linked worktree says so, writes
  nothing and exits 2 (`NO_SELECTION` with `--json`), so a setup step does not pass silently. In the main
  checkout it says so and exits 0.

## Migrating a v1 project (V5)

`veyrix2 migrate` (or `m` on the project screen of a v1 project) moves a Veyrix v1 project to Veyrix 2
without changing its Skill files: it reproduces the v1 selection exactly, takes over only files and links
that are unchanged since v1 wrote them, keeps share mode when the v1 Skill files are committed, and
removes the v1 state files and Pi wrappers after backing them up. See [docs/V2_MIGRATION.md](../docs/V2_MIGRATION.md)
for the rehearsal on seven real projects.

`veyrix2 library import-v1` records the v1 catalog's sources in `sources/<id>.json`; Skills Veyrix
wrapped or adapted are marked not updatable.

## Usage and evidence (V6)

- `veyrix2 usage [--days 30]` counts Skill calls for the project in this PC's Claude Code transcripts
  (`~/.claude/projects/…`, or `CLAUDE_CONFIG_DIR`). It reads local files only and sends nothing. Codex, Pi,
  OpenCode, ZCode and Antigravity do not record which Skill a session used, so they are not counted.
  Sessions started in another worktree of the same repository count too, but only for worktrees that
  `git worktree list` shows now: sessions in a worktree already removed are not counted.
- `veyrix2 usage --enable` shows the counts on the project screen and, after at least five sessions,
  names selected Skills not called in 30 days so you can turn them off. `--disable` turns it off.
- `veyrix2 scorecard` lists each selected Skill's static check, evaluation verdict (`evals/`), calls, size,
  limits and whether it can be updated, plus the listing text size against a rough Claude Code budget
  (~8,000 characters, an estimate).
- `veyrix2 eval <id> [--runs 1] [--max-cost-usd 5] [--model M] --yes` runs the Skill's cases
  (`evals/cases/<id>/<scenario>/case.yaml`, starting repository `evals/fixtures/<id>/<scenario>/`) with
  `claude plugin eval` twice: with a temporary plugin that holds only that Skill, and without it. The mean
  score difference decides the verdict (`IMPROVED` ≥ +15 points, `WORSE` ≤ −15, otherwise `NO_CLEAR_GAIN`).
  No verdict is recorded when the run stopped early or the agent never invoked the Skill. The raw result
  goes to `evals/results/<date>-plugin-eval-<id>.json`; the verdict updates `evals/results/summary.json` and
  the matching fields of `catalog/quality.json`, so the search screen and the scorecard show it. It spends
  model calls; without `--yes` it only prints the run count and the cost ceiling.
  `--force` puts "Use the <id> skill for this task." before the task in both arms, to measure the Skill's
  effect when it is used (agents often do not invoke a Skill on their own); its result is saved as `…-forced.json`.
  The cases grant Bash, and `claude plugin eval` runs shell tools only inside its OS sandbox: on Linux and
  WSL install `bubblewrap` and `socat` first (on this PC the first attempt was refused in every run for that
  reason; such runs record no verdict). Any run that ends with an error leaves the verdict unchanged.

## Agent loading (checked 2026-12-01)

A canary Skill deployed with `veyrix2 apply` to a disposable project was listed and then used (its secret
word quoted back) by Claude Code 2.1.332, Codex 0.172.0, Pi 1.4.0, OpenCode 2.0.23, ZCode 0.17.1 (its CLI in
the Windows app, run with `ZCODE_BUILTIN_PROVIDER_CONFIG_FILE`) and the Antigravity CLI (`agy`). **Pi reads project
Skills only in trusted projects** (`~/.pi/agent/trust.json`, or `pi -a` for one command); untrusted, it
sees only `~/.agents/skills`. Claude Code read the global instructions Veyrix rendered; Pi and OpenCode
read their global files at the paths Veyrix targets (on this PC those files are the user's own, so Veyrix
does not write them).

## Global scope (V7)

Skills and instructions for every project, deployed under your home folder. Open it with `g` on the
project screen, or run `veyrix2` in your home folder (the home folder is never a project).

```sh
veyrix2 global                         # selection and what sync would change
veyrix2 global add verify-first --yes  # or remove; preview without --yes
veyrix2 global instructions claude zcode --yes   # or: none
veyrix2 global sync --yes              # update the library, then apply
veyrix2 global migrate --yes           # take over the Veyrix v1 global state
veyrix2 global undo
```

- The selection is `global.json` in the library, so it follows you to every PC; each PC applies it only
  for the agents it uses. The ownership record is `~/.veyrix/state.json`.
- Skills go to `~/.agents/skills/<id>/` (Codex, Pi and OpenCode read it) with links in
  `~/.claude/skills/<id>`; ZCode reads `~/.agents/skills` itself. Antigravity's personal Skill folder is not supported yet.
- Instructions are the library template `instructions/global/AGENTS.md` (hash in
  `catalog/instructions.json`) plus your `~/.agents/AGENTS.local.md`, rendered into owned copies:
  `~/.agents/AGENTS.md` and one per agent (paths in [docs/GLOBAL_SCOPE.md](../docs/GLOBAL_SCOPE.md)),
  including Codex's `~/.codex/AGENTS.md`. `~/.claude/CLAUDE.md` and `~/.gemini/GEMINI.md` are never written.
- Conflicts always stop here, on a personal PC too: other tools install Skills and rules in the same
  folders, and Veyrix never replaces what it did not write. An edited rendered copy also stops; change the
  overlay instead.
- An agent whose user folder is moved (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `PI_CODING_AGENT_DIR`,
  `OPENCODE_CONFIG_DIR`, `XDG_CONFIG_HOME`) is refused.
- `global undo` reverses the most recent global apply under the same checks as `undo`. When that apply came
  from `add`, `remove` or `instructions`, it also restores and commits the previous `global.json`.
- `migrate` takes over the files v1 wrote that are unchanged, saves the v1 selection to `global.json` and
  retires `~/.agents/veyrix/` after a backup. It changes no Skill or instruction file; the next sync
  re-renders the instructions with the `veyrix2` header.

## Engine (V1)

- Copies `<library>/skills/<id>/` byte for byte into `<project>/.agents/skills/<id>/`.
- Links each Skill for the agent that does not read `.agents/skills`: Claude Code (`.claude/skills/<id>`).
  Link mode: `symlink` (macOS, Linux, WSL), `junction` (Windows default) or `copy`. ZCode 0.17 reads
  `.agents/skills` and `~/.agents/skills` itself, so it gets no link (a `.zcode/skills` link only listed every
  Skill twice); owned links left by earlier versions are removed on the next apply.
- Hides its files from Git with a block in `.git/info/exclude`, which Git never commits.
- Records what it wrote in `<project>/.veyrix/state.json` and writes only under `.agents/skills/`,
  `.claude/skills/`, `.zcode/skills/` and `.veyrix/`.
- Protection level: anything Veyrix did not write, or a file changed since Veyrix wrote it, is a conflict.
  `work` stops before writing; `personal` backs it up to `~/.veyrix/backups/` and overwrites.
- `undo` reverses the most recent apply when nothing changed since: it stops with `UNDO_STALE` and changes
  nothing if the state, an owned file or an owned link differs from what that apply wrote. It restores only the
  Veyrix block of `.git/info/exclude`; other lines stay. A project undo reverts files only; the saved selection
  in the library stays, so the next sync applies it again.

- One Veyrix write at a time per PC: every command that can write (and each write on the screens) holds
  `~/.veyrix/lock`. Another run waits up to 30 seconds, then stops with `BUSY` naming the holder. A lock whose
  process is gone is taken over. `status`, `detect`, `usage`, `scorecard`, `library list|outdated` and the
  model runs of `eval` do not take it.
- `--yes` after a preview: `sync --yes` and `global ... --yes` stop with `PLAN_CHANGED` (exit 2) and write
  nothing when the plan differs from a preview of the same command shown in the last hour (the library
  changed in between). Running `--yes` again applies the plan just shown. Without a recent preview, `--yes`
  applies directly.

Scripting commands (no screens): `veyrix2 apply`, `veyrix2 undo`, `veyrix2 detect` — see `veyrix2 --help`.
Exit codes: `0` done or preview, `2` input or state error (JSON with `code` and `next_action`),
`3` blocked by the protection level.

## Test

```sh
cd cli && npm ci --ignore-scripts && npm test
```

Tests drive the screens with `ink-testing-library` and check the files they produce in disposable Git
projects with a fake HOME. CI runs Linux, macOS and Windows.
