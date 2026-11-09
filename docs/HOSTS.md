# Shared Skills and explicit host adapters

## Decision and scope

Veyrix selects and pins Skills. Hosts discover and execute them. There is one
complete deployed tree per selected Skill under `.agents/skills/<id>/`.
Neither host selection nor disk audit proves host activation or model use.

The existing pipeline stays intact: CLI parses explicit input; `resolve` reads
profiles/add-ons and complete snapshots from the bare Git cache; `plan` checks
ownership and collisions; `apply` writes the reviewed plan with recovery data.
`sync` keeps the pin. Only explicit `update --ref <full-SHA> --apply` upgrades it.

Options considered:

| Option | Decision |
| --- | --- |
| Add one target for each host and host combination | Reject: combinations grow and mix selection with connection. |
| Replace existing targets with mandatory hosts | Reject: breaks old manifests and changes existing projects. |
| Neutral `skills-only` target with explicit `hosts` | Choose: adds an opt-in path and retains old target presets. |
| Copy every Skill into each host root | Reject: duplicates deployed content and can diverge. |
| Link the whole ZCode root | Reject: takes over a shared root and exposes unrelated Skills. |
| Link each selected Skill into ZCode | Choose: one version, bounded ownership, unrelated entries coexist. |

`target: pi` and `target: opencode-omo` retain their behavior. An absent target
still means `opencode-omo`. Only `target: skills-only` accepts `hosts`. Its default
is no adapters. Supported hosts are `zcode`, `antigravity`, `pi`, `opencode-omo`.
A single list can include all four. Pi adds its existing three prompt templates;
OpenCode/OMO adds its existing three commands and owned grants. Role labels stay
catalog metadata for other hosts. No new orchestration, agents or global settings
are installed.

## Official discovery contracts

Official pages inspected on 2026-11-05 (rolling documentation, not pinned host
release guarantees):

- [ZCode FAQ, question 11](https://zcode.z.ai/en/docs/qa): workspace skills use
  `<workspace>/.zcode/skills/<skill-name>/SKILL.md`; user skills use
  `~/.zcode/skills/<skill-name>/SKILL.md`. Refresh and enable them in Settings.
- [ZCode Skills](https://zcode.z.ai/en/docs/skill): directory bundles; `name` and
  `description` required; descriptions over 1024 characters cause rejection;
  bodies over 100KB are truncated. Metadata is injected each turn, bodies on
  demand. External imports support Symlink or Copy, and Project or Global scope.
  Explicit invocation uses `$skill-name` or the Skills slash menu.
- [ZCode remote development](https://zcode.z.ai/en/docs/remote-development):
  the agent and project filesystem run on the selected SSH/WSL host. Its manual
  configuration sync is user-level, not project Skill deployment.
- [Antigravity Skills](https://antigravity.google/docs/skills): the App, CLI and
  IDE tabs all specify `.agents/skills/<skill-folder>/`. `.agent/skills` remains
  a compatibility path. Global skills use `~/.gemini/config/skills/`; the IDE
  also supports `~/.gemini/antigravity/skills/`. App/CLI read ancestor
  `.agents/skills` up to the repository root. Names/descriptions are discovered;
  full instructions load on relevance. CLI supports `/skills reload` and Skill
  slash commands; IDE exposes active skills in Customizations.

Antigravity therefore needs **no link**. Do not create `.agent/skills` mirrors.
ZCode gets `.zcode/skills/<id> -> ../../.agents/skills/<id>` relative directory
symlinks. Source Skills and all resources remain unchanged. ZCode's documented
format limits are checked before deployment (a conservative 100,000-byte body
bound); incompatible content is blocked,
not silently rewritten. Imported scripts, dependencies and host-specific tools
remain external, even when their Skill files are discovered.

## New project

Use the updated CLI installed from a reviewed full Veyrix commit. Work from the
Git project root:

```sh
veyrix init --target skills-only --host zcode --host antigravity \
  --profile react-vite --ref <FULL_REVIEWED_SOURCE_SHA> --dry-run
veyrix init --target skills-only --host zcode --host antigravity \
  --profile react-vite --ref <FULL_REVIEWED_SOURCE_SHA>
veyrix audit
veyrix doctor
```

Use the existing `--addon` and `--accept-limitations` flags as needed. Source
pinning, catalog provenance and conditional acceptance rules are unchanged.
Add `--host pi` or `--host opencode-omo` only when wanted. No-host
`--target skills-only` deploys only Skills and Veyrix state.

## Existing project and removal

Do not reinitialize or edit the lock/receipt. Explicitly edit `veyrix.yml`:

```yaml
target: skills-only
hosts: [zcode, antigravity]
```

Keep the existing repository, profile, add-ons and limitation acceptance. Run
`veyrix sync --dry-run`, inspect the plan, then `veyrix sync`. To retain Pi prompts,
include `pi`; to retain OMO commands/grants, include `opencode-omo`. Otherwise
conversion removes only previously owned wrappers and grants, preserving manual
OMO configuration and unrelated JSONC comments/values.

Remove `zcode` from `hosts`, preview and sync to unlink only recorded, unchanged
ZCode links. The canonical Skill trees stay selected. Removing `antigravity`
changes declared intent only: a host that natively reads `.agents/skills` can
still discover those files. Veyrix does not disable hosts or rewrite their user
settings. To return to an old target, remove `hosts` and set `target: pi` or
`target: opencode-omo` explicitly.

New neutral deployments use lock/receipt schema 2 with a separate `links` map.
Old deployments retain schema 1 and byte-stable normal sync. Older Veyrix CLIs
must not manage schema 2 projects; they reject them rather than ignore link
ownership. Conversion back with the new CLI restores schema 1.

## Ownership, audit and failures

A matching but unowned link is not adopted. Existing directories, files, changed
links, dangling foreign links, symlink parents and junction parents block writes.
Managed missing links can be restored. Removal never follows a link or recursively
deletes its destination. A changed canonical file still blocks even if reached
through ZCode. The receipt verifies both file hashes and exact relative link
text (with Windows separator normalization). Audit reports missing links as drift and changed/unowned paths as blocked.

Collision checks include selected hosts' project/global roots and existing
legacy roots, plus `--extra-skill-root`. Owned ZCode links are aliases, not second
owners. Other duplicate selected IDs block, including Antigravity's legacy root.
No plugin registry, disabled-skill setting or remote runtime is inspected. Open
both hosts at this Git root; nested/multi-root workspaces and additional roots
need explicit review. Do not assume host duplicate precedence rules.

Dry-run writes no project files and does not probe symlink privileges. Apply
probes directory symlink creation in the cache before project writes. The actual
filesystem may still reject a link; caught failures roll back operation-owned
writes and preserve recovery records. This is not an atomic multi-file transaction.
Do not run untrusted concurrent writers. Link recovery records store link text,
not copied destination contents.

## Platforms and fallback policy

Platform references: [Python 3.11 `os.symlink`](https://docs.python.org/3.11/library/os.html#os.symlink)
and [Microsoft WSL filesystem guidance](https://learn.microsoft.com/en-us/windows/wsl/filesystems).
These establish API constraints, not proof of a particular host installation.

- Linux/macOS: relative directory symlinks avoid absolute machine paths. A
  filesystem and host that follow directory symlinks are required.
- WSL2: deploy inside the same Linux workspace where the agent runs. Prefer the
  distribution filesystem. Do not assume a Windows host follows WSL links on
  NTFS, `/mnt/c`, UNC paths or copied worktrees in the same way.
- Native Windows: Python/Git and directory symlink permissions are required.
  Developer Mode or an administrator-approved permission may be needed. Veyrix
  never changes these settings or elevates privileges. Git with symlinks disabled
  may check a link out as a text file; that is blocked, never overwritten.
- No automatic copy, hard-link or junction fallback. Copies can drift; hard links
  do not represent directory trees and interact badly with atomic replacement;
  junctions have different portability/ownership semantics. If symlinks are not
  suitable, use Antigravity directly with `hosts: [antigravity]`, or run both
  hosts in an approved link-capable workspace (for example ZCode's WSL mode).
  ZCode's manual Copy import is an external independent deployment, not Veyrix
  shared-version support, and a same-ID copy blocks later shared deployment.

## Actual host verification

1. Record the host version, OS, filesystem and workspace root. Run `veyrix audit`
   and `veyrix doctor`. These check configuration/disk only.
2. ZCode: open Settings → Skills, Refresh, inspect the project source and enable
   switch. Confirm each selected ID occurs once and has no format diagnostic.
   Invoke `$<selected-id>` with a harmless read-only request. Verify the host
   actually reads that Skill and, when applicable, a relative resource.
3. Antigravity IDE: inspect Customizations. App: inspect the Skill slash menu.
   CLI: use `/skills reload`, then `/<selected-id>`. Use a harmless read-only task
   and inspect actual loading evidence, not only the model's claim.
4. After changing an add-on at the same pin, sync, refresh both hosts and repeat.
   Check that both read the same canonical version. A UI listing proves discovery,
   not activation or instruction compliance.
5. Remove ZCode from the manifest, sync, refresh and confirm its project entries
   disappear unless another owner/global/plugin supplies them. Antigravity still
   reads the canonical trees. Preserve user-owned files throughout.

Automated CLI fixture tests are separate from host smoke evidence. Real host
loading and native Windows/macOS/WSL2 behavior are NOT_RUN unless recorded with
specific versions and results in `docs/VALIDATION.md`.
