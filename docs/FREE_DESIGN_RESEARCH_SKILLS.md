# Curated free design and competitive-analysis Skills

> **Note (2026-12-01):** Written for the v1 CLI, which was removed. Its profiles and add-ons became kits (`kits/`) and single Skills, selected in `veyrix2`; the catalog content below still applies.

> **Note (2026-12-10):** The three Penpot Skills were removed from the library ([reasons](CATALOG.md#removed-skills-2026-12-10)). `discover-competitive-analysis` stays. The Penpot rows below record the 2026-11-13 intake.
`ui-ux-pro-max` and `impeccable` were removed later the same day; native apps use platform Skills.

## Imported snapshots and attribution (2026-11-13)

| Skill ID | Pinned upstream | License | Function |
| --- | --- | --- | --- |
| `penpot-foundations` | [penpot/penpot-ai-kit](https://github.com/penpot/penpot-ai-kit) @ `fe4f99e51c7149512d50cd75f0d55204c2458664` | CC BY 4.0 | Token, theme and library foundation. Removed on 2026-12-10. |
| `penpot-build-screen` | same revision | CC BY 4.0 | Editable screen construction. Removed on 2026-12-10. |
| `penpot-anti-slop` | same revision | CC BY 4.0 | Optional generic-AI-design critique. Removed on 2026-12-10. |
| `discover-competitive-analysis` | [product-on-purpose/pm-skills](https://github.com/product-on-purpose/pm-skills) @ `9b920db418c5bf641edea9afb4915a286e1d42ea` | Apache 2.0 | Competitive positioning and feature analysis |

All upstream Skill files and their entire per-Skill trees are unchanged. For Penpot, `shared/` dependencies that live **outside** the upstream Skill folder are copied unchanged into each deployed Skill's `shared/` folder to make relative references resolvable. Exact source commit, source path, blob and tree SHA are tracked in `catalog/additions.json`. Each imported Skill carries the original root license as `LICENSE.source.txt`. No scripts were run during intake. Veyrix's own CLI remains MIT; redistributed imported works retain their respective licenses.

**Attribution:** Penpot AI Kit contributors, original Penpot repository and pinned version linked above, CC BY 4.0: no changes to the licensed upstream text/scripts; only placement of supplementary shared files in the distributed tree. Product-on-purpose contributors, original repository and pinned version linked above, Apache 2.0: original text/scripts unchanged and license included. Preserve notices in downstream redistributions.

**Excluded:** [deanpeters/Product-Manager-Skills](https://github.com/deanpeters/Product-Manager-Skills) uses CC BY-NC-SA 4.0 and was not repackaged to avoid unnecessary noncommercial/share-alike redistribution restrictions.

## Selection and local controls

Recommended optional selection in `veyrix2`: `discover-competitive-analysis`. The Penpot Skills are no longer in the library.

## External capabilities — not Veyrix installations

- Penpot official MCP: [https://help.penpot.dev/mcp/](https://help.penpot.dev/mcp/). Use the authenticated server URL supplied by your Penpot account, e.g. `https://<your-penpot-domain>/mcp/stream` with OAuth or the personal token URL **kept outside Git**. For local mode run `npx @penpot/mcp@stable` and connect `http://localhost:4401/mcp`; in Penpot load `http://localhost:4400/manifest.json` as a plugin and connect it. Keep the Penpot file and connected browser plugin open. Availability of the MCP on a given free plan/host must be checked in that account.
- Competitive research: use free app-store/official release materials and independently permitted live device captures. Attach an app name, platform, source URL, observation date and evidence level; distinguish promotional screenshots from tested app behavior. Do not fabricate competitor features or imply paid Mobbin/MCP access.
- Installed skill files are neither authenticated MCP access nor a guarantee of UI quality. Veyrix does not modify global Pi/Claude/ZCode/Antigravity configurations. Claude/host and device execution is separately approved and tested.

## Suggested sequence

1. `discover-competitive-analysis`: research 3–5 comparable Korean commercial mobile apps, focusing on feature flows and source quality.
2. The platform design Skill (for example `mobile-ios-design` or `mobile-android-design`): review the product's primary navigation, states, error recovery and native platform conventions.
3. Use separately installed Mobile MCP/Maestro for actual Android/iOS running-screen validation.
