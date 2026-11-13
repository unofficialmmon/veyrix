# Claude Code host adapter

Veyrix CLI 0.3.0 adds the explicit host ID `claude-code`. This is project-local
Skill discovery support, not a Claude plugin, model/provider setup, account login,
MCP installer, permission manager, or CLAUDE.md generator.

## One source tree, multiple hosts

```text
.agents/skills/<id>/                 complete canonical Skill tree
.claude/skills/<id>                  -> ../../.agents/skills/<id>
.zcode/skills/<id>                   -> ../../.agents/skills/<id>
```

Each link is owned separately in the existing schema-2 lock/receipt. The entire
`.claude/skills` directory is never replaced. Existing manual Skills, commands,
settings, hooks, agents, MCPs and CLAUDE.md remain user-owned. No copy fallback,
force adoption, automatic installation, or privilege elevation is provided.

Official contracts checked on 2026-11-13:

- [Claude Code Skills](https://code.claude.com/docs/en/skills): personal/project
  Skill directories support symlinks; the documented requirement is Claude Code
  v2.1.203 or later. Directory names identify personal/project commands; `name`
  is a display label. Missing or malformed metadata must not hide a collision.
- [Claude Code settings](https://code.claude.com/docs/en/settings):
  `CLAUDE_CONFIG_DIR` can relocate the user configuration directory.

Documentation is a rolling contract, not proof of a tested host build. Record
`claude --version` and test the actual client. Older clients may require updating.

## Update the CLI, then attach an existing project

From any directory, use the package manager that owns the CLI. Replace the pin
with the reviewed full Veyrix commit containing this adapter:

```sh
uv tool install --force "git+https://github.com/unofficialmmon/veyrix.git@<FULL_REVIEWED_CLI_SHA>"
veyrix --version
veyrix hosts
```

For a pipx-owned installation use `pipx install --force` with the same pinned Git
URL instead. Do not install a second owner over the first. The install command
updates the CLI only. `veyrix update --ref ...` updates a project's catalog pin,
not the installed CLI.

At the existing Git project root, preserve all current manifest fields and add
`claude-code` to its host list:

```yaml
target: skills-only
hosts: [zcode, antigravity, pi, claude-code]
```

This is only the host portion, not a replacement manifest. Keep the repository,
profile, add-ons and limitation acceptance. Preserve `opencode-omo` too if that
host is still in use. For an existing `target: pi` project, the explicit conversion
above retains Pi prompts because `pi` remains listed.

```sh
veyrix sync --dry-run
veyrix sync
veyrix audit
veyrix doctor
```

**No source update is required just to attach Claude.** Host adapters live in the
CLI; existing compatible catalog pins can remain unchanged. A separate explicit
`veyrix update --ref <FULL_REVIEWED_SOURCE_SHA> --apply` is needed only when the
project also wants newer catalog content.

## New project

```sh
veyrix init --target skills-only \
  --host claude-code --host zcode --host antigravity --host pi \
  --profile kotlin-android --ref <FULL_REVIEWED_SOURCE_SHA> --dry-run
```

Choose the actual stack's profile, review the preview, then run the same command
without `--dry-run`. Add-ons and conditional acceptance remain separate explicit
choices. Never run `init` over an already managed project.

## Collision handling and removal

Veyrix checks project/personal Skill roots, the active `CLAUDE_CONFIG_DIR`, and
legacy `.claude/commands` markdown for selected command identities. Existing
manual symlinks are not adopted, even when they point to the expected target.
Root links, junctions, modified managed files and ambiguous ownership block the
operation. Resolve the reported owner intentionally; do not delete user files or
rewrite receipt hashes to bypass the check.

Remove `claude-code` from `hosts`, preview and sync to remove only recorded,
unchanged Claude links. Canonical Skills and other selected host links remain.
The scanner is conservative; enterprise, plugin, account-synced, nested workspace
and extra `--add-dir` discovery still require an explicit runtime inventory.
Use `--extra-skill-root` for additional disk roots. Static success is not a claim
that no host-specific precedence rule can affect invocation.

## Native frontmatter and trust

Veyrix never runs a Skill or its scripts during deployment. Claude Code may act
on native `allowed-tools`, hooks, `context: fork`, model fields and dynamic shell
injection when the Skill is invoked. Project trust and Claude permission settings
remain relevant. Review the complete Skill before invocation; deployment and
catalog limitation acceptance do not constitute execution approval. Veyrix does
not strip or rewrite original frontmatter to disguise these semantics.

## Runtime smoke checklist

1. Record OS, filesystem, project root, `veyrix --version`, `claude --version`.
2. Confirm `veyrix audit` reports STATIC_MATCH and the owned links resolve to
   the expected canonical files. This is only a disk/configuration check.
3. Start Claude at that project root. Restart after first creating the top-level
   Skill directory so the host can watch it. Inspect `/skills` or the `/` menu.
4. Choose a reviewed, harmless Skill and invoke `/<selected-id>` for a read-only
   task. Inspect tool/transcript evidence that it opened the correct SKILL.md and
   a relative resource, not only a model claim that it used the Skill.
5. Remove/re-add the adapter and confirm discovery updates while manual Skills,
   CLAUDE.md, settings, agents and MCP configuration remain unchanged.

Real Claude sessions and native Windows/macOS/WSL2 smoke are NOT_RUN in the CLI
fixture suite. A symlink-capable filesystem is required; see [HOSTS.md](HOSTS.md).
