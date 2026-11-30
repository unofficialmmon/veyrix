# Curated free design and competitive-analysis Skills

> **Note (2026-12-01):** Written for the v1 CLI, which was removed. Its profiles and add-ons became kits (`kits/`) and single Skills, selected in `veyrix2`; the catalog content below still applies.

## Imported snapshots and attribution (2026-11-13)

| Skill ID | Pinned upstream | License | Function |
| --- | --- | --- | --- |
| `penpot-foundations` | [penpot/penpot-ai-kit](https://github.com/penpot/penpot-ai-kit) @ `fe4f99e51c7149512d50cd75f0d55204c2458664` | CC BY 4.0 | Token, theme and library foundation |
| `penpot-build-screen` | same revision | CC BY 4.0 | Editable screen construction |
| `penpot-anti-slop` | same revision | CC BY 4.0 | Optional generic-AI-design critique |
| `discover-competitive-analysis` | [product-on-purpose/pm-skills](https://github.com/product-on-purpose/pm-skills) @ `9b920db418c5bf641edea9afb4915a286e1d42ea` | Apache 2.0 | Competitive positioning and feature analysis |

All upstream Skill files and their entire per-Skill trees are unchanged. For Penpot, `shared/` dependencies that live **outside** the upstream Skill folder are copied unchanged into each deployed Skill's `shared/` folder to make relative references resolvable. Exact source commit, source path, blob and tree SHA are tracked in `catalog/additions.json`. Each imported Skill carries the original root license as `LICENSE.source.txt`. No scripts were run during intake. Veyrix's own CLI remains MIT; redistributed imported works retain their respective licenses.

**Attribution:** Penpot AI Kit contributors, original Penpot repository and pinned version linked above, CC BY 4.0: no changes to the licensed upstream text/scripts; only placement of supplementary shared files in the distributed tree. Product-on-purpose contributors, original repository and pinned version linked above, Apache 2.0: original text/scripts unchanged and license included. Preserve notices in downstream redistributions.

**Excluded:** [deanpeters/Product-Manager-Skills](https://github.com/deanpeters/Product-Manager-Skills) uses CC BY-NC-SA 4.0 and was not repackaged to avoid unnecessary noncommercial/share-alike redistribution restrictions.

## Selection and local controls

Recommended optional selections in `veyrix2`: the three Penpot Skills `penpot-foundations`, `penpot-build-screen` and `penpot-anti-slop` (all conditional; read their limitations first) and `discover-competitive-analysis`. Selecting `penpot-build-screen` also deploys `penpot-foundations` as its required companion. The Penpot recipe is documented task order, not an auto-executing pipeline; the anti-slop direction is opt-in.

## External capabilities — not Veyrix installations

- Penpot official MCP: [https://help.penpot.dev/mcp/](https://help.penpot.dev/mcp/). Use the authenticated server URL supplied by your Penpot account, e.g. `https://<your-penpot-domain>/mcp/stream` with OAuth or the personal token URL **kept outside Git**. For local mode run `npx @penpot/mcp@stable` and connect `http://localhost:4401/mcp`; in Penpot load `http://localhost:4400/manifest.json` as a plugin and connect it. Keep the Penpot file and connected browser plugin open. Availability of the MCP on a given free plan/host must be checked in that account.
- Competitive research: use free app-store/official release materials and independently permitted live device captures. Attach an app name, platform, source URL, observation date and evidence level; distinguish promotional screenshots from tested app behavior. Do not fabricate competitor features or imply paid Mobbin/MCP access.
- Installed skill files are neither authenticated MCP access nor a guarantee of UI quality. Veyrix does not modify global Pi/Claude/ZCode/Antigravity configurations. Claude/host and device execution is separately approved and tested.

## Suggested sequence

1. `discover-competitive-analysis`: research 3–5 comparable Korean commercial mobile apps, focusing on feature flows and source quality.
2. `ui-ux-pro-max` + `impeccable`: review the product's primary navigation, states, error recovery and native platform conventions.
3. `penpot-foundations`: establish/reuse design tokens; `penpot-anti-slop`: apply an explicitly opted-in visual direction.
4. `penpot-build-screen`: create one editable screen at a time and visually review each exported result; seek approval before application source changes.
5. Use separately installed Mobile MCP/Maestro for actual Android/iOS running-screen validation.
