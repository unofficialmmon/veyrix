# Validation

## Repeatable local checks

```sh
python3 tools/check_catalog.py
python3 -m unittest discover -s tests -v
python3 -m pip wheel --no-deps . -w dist
```

Wheel builds use the declared isolated build backend. A pre-provisioned offline
maintainer environment may use `--no-build-isolation` only after installing the
`[build-system]` requirements itself; editable installation does not guarantee
that the runtime environment contains setuptools.

The source tree includes real CLI/local-Git tests, not just expected-output
strings. The catalog verifier checks hashes, complete inventories, original versus
license-supplement files, IDs, historical migration decisions, post-migration
additions and reachable profile/add-on references. It does not execute imported
vendor scripts or edit failing examples.

CLI tests cover Pi init, deterministic no-op sync, Pi native prompts, existing OMO
config isolation, legacy-to-Pi and Pi-to-legacy transitions, modified prompt
blocking and Pi global Skill collisions. Runtime Pi loads are not exercised.
Additional CLI tests cover fresh apply, warm offline cache, frozen sync, update preview versus
apply, same-pin selection changes, repeat NOOP/mtime preservation, missing-file
restoration, modified/unowned-file blocking, identical/divergent duplicate roots,
legacy JSON ambiguity, additive JSONC preservation, conditional acceptance,
`.agents/veyrix/managed.json` receipt placement, `.agents/veyrix/write.lock`,
concurrent changes and rollback. All 14 real profiles are installed into
disposable Git projects and re-synced offline with before/after byte equality.

The frozen UX tests additionally cover installed-source provenance pinning,
profile/add-on discovery without project mutation, cache-only `doctor`, actionable
blocked responses, and preservation of existing error/exit semantics. Common
quality tests cover opt-in deployment of `engineering-quality`,
`regression-proof` and `security-review`, fixer/oracle routing, removal of only
Veyrix-owned contributions, preservation of manual OMO values and project
`AGENTS.md`, and blocking modified managed quality files.

These deterministic tests establish configuration, source-integrity, ownership
and local deployment behavior only. They do not prove that Pi or OpenCode
discovered, loaded or used a Skill, that OMO delegated to a particular agent,
or that model output improved.

CI uses read-only repository permissions and isolated projects. Whitespace checks
on authored changes exclude preserved `skills/` snapshots, whose exact bytes are
instead enforced by source identity/inventory checks. There is no scan bypass for
CLI code, generated project state, credentials or security policy.

## Explicitly unverified

- Actual Pi Skill discovery, prompt expansion, and invocation on the target machine.
- Actual OpenCode discovery winner, thin commands, Skill loads and OMO delegation.
- Effective preset/global/local permissions and plugin-defined/remote Skills.
- Native macOS install/use, including `uv tool install` installed-source
  provenance and no-`--ref` init on the intended workstation.
- Authenticated private-Git HTTPS/SSH credential flows.
- Native Windows/macOS/WSL2 shared-host behavior. Mocked Windows path/permission
  cases are unit evidence only, not native platform validation.
- Actual ZCode and Antigravity Skill discovery, loading, invocation and resource use.
- Browser/mobile-device results and matched model-output quality/cost comparisons.
- Power-loss atomicity and malicious parallel filesystem writers.

CLI results therefore always keep `host_runtime: NOT_RUN` for host behavior. A
static match, doctor `HEALTHY`, successful copy or OMO configuration update does
not turn actual OpenCode/OMO activation into PASS. The next highest-value
verification is a native macOS OpenCode + OMO Slim end-to-end smoke using a
reviewed full Veyrix commit.

## Design-suite verification

`test_design_suite.py` checks complete original Git tree reconstruction, exact
upstream resource bytes, explicit wrapper labels, source supplements, 67 TypeUI
identities and all 15 recipe selections. Negative cases reject changed/rehashed
upstream bytes, reference trimming, false preserved labels, symlink additions and
missing explicitly selected companions. The catalog byte count includes additions.

Real CLI fixtures install each of the 15 recipes into both Pi and legacy targets.
They compare every selected source file, perform offline NOOP sync and audit,
keep user AGENTS and manual OMO content, block unaccepted conditional selections,
refuse identical unowned Impeccable adoption, keep TypeUI's namespace separate,
and block modified managed upstream content. Use `PYTHONPATH=src` when running
unit tests from an uninstalled source checkout.

These tests never execute imported launchers/scripts, authenticate services,
install dependencies, or load a model/host. Design quality, native host discovery,
MCP behavior, browser/live QA, cloud generation and actual devices remain NOT_RUN.

## Shared-host verification

`tests/test_hosts.py` uses disposable local Git sources and project roots. It
covers all 16 subsets of the four host adapters, neutral no-host deployment,
ZCode/Antigravity sharing, unchanged schema-1 preset sync, explicit conversion
in both directions, source update previews, exact-pin apply, offline sync/audit,
missing-link repair, dangling owned links, relative links after moving a project,
and removal that retains canonical Skills and unrelated host files.

Negative cases block unowned links/directories/Git text placeholders, modified
links, modified canonical content, unknown canonical files, symlink parents,
forged link receipts, duplicate project/global roots and OMO JSON ambiguity.
Apply tests cover unavailable symlink privileges before project writes,
project-filesystem link failures, rollback, link recovery records and preservation
of concurrent retargeting. No automatic copy/junction fallback is tested or offered.

The real `react-vite` profile plus `engineering-quality` add-on are installed
from a bounded local source fixture. Their complete original source records and
Skill/resource bytes are retained. Every ZCode resource resolves to the canonical
file, not a copied version. A separate static check tests all 171 current Skill
entrypoints against the documented ZCode description limit and conservative
100,000-byte body limit. Passing these limits does not prove host execution or
availability of host-specific tools referenced inside Skills.

Local evidence on 2026-11-05, Linux, Python 3.12.3:

- ACTUAL_PASS: `python3 tools/check_catalog.py` (171 Skills, 14 profiles).
- ACTUAL_PASS: `PYTHONPATH=src python3 -m unittest discover -s tests -p test_hosts.py -v`
  (39 tests, including filesystem and actual CLI fixture outcomes).
- ACTUAL_PASS: `PYTHONPATH=src python3 -m unittest discover -s tests -v`
  (158 tests, including 39 new host tests; final run: 324.177 seconds).
- ACTUAL_PASS: `PYTHONPATH=src python3 -m veyrix init --help` (module entrypoint).
- ACTUAL_PASS: `git diff --check` (authored tracked changes).
- STATIC: Windows separator normalization and reparse-parent rejection have
  mocked tests. These are not native Windows tests.
- NOT_RUN: real ZCode/Antigravity loading and native Windows/macOS/WSL2 smoke.
  `agy --version` returned `1.1.5`; version output is not discovery evidence.
- NOT_RUN: package installation/wheel build for this change. No user installation
  or configuration was changed to obtain test evidence.

The source checkout is not installed in this Python environment. Unit tests
therefore require `PYTHONPATH=src`. Use the per-host manual procedure in
[HOSTS.md](HOSTS.md#actual-host-verification) to record runtime evidence separately.

## Non-executable distribution

All new Skill resources are distributed as mode `100644`. Original Git modes
remain recorded in `intake.upstream_files` for source-tree reconstruction. The
resource bytes are unchanged. This matches Veyrix's existing source-type boundary;
no CLI runtime or executable-source exception was introduced. Script execution,
including interpreter invocation, remains a separate reviewed project action.

## Independent design selection

`tests/test_design_selection.py` checks the minimal selector index for all 128
design-suite Skills. Negative cases reject missing selectors, unrelated Taste or
gstack peers, missing required companions and cyclic/unknown companion metadata.
Actual CLI tests use disposable local Git sources for both Pi and legacy targets:
Emil-only init, adding Emil to existing motion, old-pin bundle conversion after a
managed Taste directory was removed, preview byte preservation, exact-pin apply,
offline NOOP/audit and retained Skill byte equality. Representative UI Skills,
UI Craft, Stitch and gstack selections also materialize only their declared scope.
Conditional acceptance and modified managed-file blocking remain enforced.

These tests never run imported scripts, auto-install external tools or migrate
user projects. Actual host loading and design-output quality remain NOT_RUN.
