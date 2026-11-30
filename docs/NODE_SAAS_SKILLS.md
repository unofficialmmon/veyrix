# Node SaaS stack: official skill snapshots

> **Note (2026-12-01):** Written for the v1 CLI, which was removed. Its profiles and add-ons became kits (`kits/`) and single Skills, selected in `veyrix2`; the catalog content below still applies.

This selection curates reusable external skills; it is not a framework installer, application blueprint, or guarantee that all of Next.js 16, NestJS 12, Better Auth and tenant/RBAC needs are covered. No user project is modified by authoring the catalog.

## Selection

Kits: `node-backend`, `pnpm`, `vitest`, `prisma`, `postgresql`, `turborepo`, `shadcn`, `playwright` and `nestjs`. The `nestjs` kit uses the preserved conditional `nestjs-best-practices` Skill; read its limitations first. Select `playwright` only if the required tool is present and agent permissions permit it.

## Snapshot selection and boundaries

| Skill ID | Authoritative upstream snapshot | Scope |
| --- | --- | --- |
| `turborepo` | vercel/turborepo | Requires version-matched docs from installed turbo package; no implied install |
| `prisma-client-api` | prisma/skills | Prisma Client queries and transactions; inspect project's pinned Prisma 7 release before using examples |
| `supabase-postgres-best-practices` | supabase/agent-skills | PostgreSQL engine/database practices, not a requirement to adopt Supabase |
| `shadcn` | shadcn-ui/ui | UI composition, registry and project CLI; preserve local design/system choices |
| `playwright-cli` | microsoft/playwright | Optional browser interaction skill, **not** the full test-runner/E2E design policy |

Each is preserved byte-for-byte under `skills/<id>/` with repository license copied separately as `LICENSE.source.txt`, recorded full upstream commit SHA and individual Git blob identities in `catalog/additions.json`. Do not update snapshots by silently editing their contents. Validate changes with `python3 tools/check_catalog.py` and `python3 -m unittest discover -s tests -v`.

## Explicitly uncovered or deliberately deferred

- **Next.js 16 App Router:** reusable existing Vercel React references are selected; versioned Next.js framework docs remain authoritative. Do not treat the optional Next.js 16.3+ dev-loop tool-dependent workflow as a general-purpose Next.js skill.
- **NestJS 12:** existing optional conditional `nestjs-best-practices` preserved, not replaced or marked version-certified.
- **Prisma 7 migration CLI:** new `prisma-client-api` is not an exhaustive Prisma 7 CLI/migration reference. Verify version-matched migrations with official Prisma documentation.
- **Better Auth:** official external skill repository licensing must be checked before vendor redistribution; no copy is included.
- **Custom tenant/RBAC:** owned by the application's project architecture and security policy, not by Better Auth's organization plugin.
- **Tailwind 4:** shadcn guidance is not full Tailwind reference documentation.
- **pg-boss / S3:** install and add only for projects that use them.

No application dependencies, global OpenCode settings, host permissions, external commands, agents, MCPs or orchestration framework are installed or changed. Static catalog acceptance does not prove OpenCode/OMO loading or production compatibility.
