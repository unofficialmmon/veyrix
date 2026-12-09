# External capabilities

Veyrix can vendor selected Skill **guidance and resources** without installing
the related tool or service. The explicit [design suite](DESIGN_SKILLS.md) includes
UI Craft, UI Skills, Superdesign, gstack design review, and Stitch
snapshots. Its Impeccable and UI/UX Pro Max snapshots were removed on 2026-12-10.
Their runtime ownership remains separate.

| Candidate | Separate adoption decision |
| --- | --- |
| Impeccable | Engine downloader, live browser, extension and native hooks are external. Preserve one Skill owner; use the documented launcher-unavailable fallback only for guidance. Removed from the library on 2026-12-10. |
| UI/UX Pro Max | Local data/scripts are copied. No Python installer or script execution is performed. Resolve the script from its deployed Skill directory. Removed from the library on 2026-12-10. |
| UI Skills registry | Bundled local Skills are distinct from the external registry CLI and any later remote skill installs. |
| UI Craft | CLI, MCP quality gates, hooks, persistent context and review-agent setup remain explicitly owned by the project/user. |
| Superdesign | CLI authentication, cloud canvas/generation, uploads and usage costs need separate task authority. |
| Google Stitch | Account, MCP connection, cloud projects, design generation and AST/network dependencies are not installed or invoked. |
| gstack | Only the two design review snapshots are bundled, not its harness, browse binary, preamble, onboarding, telemetry, auto-commit or shipping runtime. |
| agent-browser | Review CLI, browser runtime and Skill scope independently. |
| HyperFrames | Project-specific video capability; review any lazy installation. |
| Headroom | Provider/proxy traffic and memory implications require separate testing. |
| Graphify | Index/graph capability; compare with existing codegraph/OMO tools. |
| Playwright Skill/MCP | Skill and MCP are separate installations; choose responsibility and permissions. |

This is a boundary/adoption checklist, not a compatibility or installation
certification. Check current official sources and installed versions before
external adoption. Never change models/providers/MCPs/global settings as a side
effect of a Veyrix apply or sync. Actual plugin registrations, nested upstream
agent discovery and effective tool permissions require host diagnostics.

A conditional catalog acceptance acknowledges a documented limitation. It does
not authorize downloads, package installation, cloud transfers, telemetry, tool
execution or unrelated application changes. Imported allowed-tools declarations
and setup commands are not Veyrix grants.

## Penpot (free Skill snapshots; external MCP)

The three optional Penpot AI Kit Skills retain CC BY 4.0 originals and source-qualified shared references. Design generation, file access and export require a separately authenticated Penpot MCP and open browser plugin. These are not installed by `veyrix sync`. Scripts remain non-executable guidance, and no runtime test/remote tool call has been performed. See [free design/research](FREE_DESIGN_RESEARCH_SKILLS.md).
