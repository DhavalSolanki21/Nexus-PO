# Changelog

## Unreleased

- Align Wrangler and package naming with the `nexus-po` Worker; make production, staging, and local environments explicit and guard the top-level config against accidental deployment.
- Make deploy, D1 migration, CI dry-run, and Workers Builds commands select their target environment explicitly; exclude TypeScript project configuration from public assets.
- Remove R2 bindings from demo environments to avoid usage charges; keep backup implementation dormant and return HTTP 503 from the backups API until storage is funded.
- Add the Atlas Modules Demo 08 intro screen and a temporary unauthenticated production demo mode; correct FX amount validation and return a clear unavailable response when FX schema/data is missing.
- Move the order/release/document/activity workflow from browser persistence to authenticated, company-scoped D1 records; add sign-in gating and one-time migration of legacy local records.
- Enforce order ownership and release quantity limits in the database and audit persisted business-record writes.
- Rebrand the browser app and generated document previews as Atlas Modules Demo, with an A Softwisp Atlas Product text wordmark; remove the old Nexus SVG asset.
- Add Worker-side indicative FX refresh, fallback provider, D1 snapshots, KV status/rate-limit cache, conversion/history APIs, and planning calculator UI. Official/manual exchange rates remain separate.
- Add shared import-target field definitions and normalization/mapping helpers with tests; enforce file-size and row-count limits in the existing local purchase-order importer.
- Replace demo document labels and clarify that records remain in the local browser prototype.
- Add Cloudflare Worker/D1/R2 deployment foundation and `/api/health` endpoint.
- Add initial tenant, authentication/session, role permission, audit, number series, and exchange-rate schema.
- Seed the specification's prioritized and special-decimal currency codes.
- Add PBKDF2 admin bootstrap/login, idle sessions, account lockout, protected company settings, and exchange-rate API routes.
- Add shared Zod schemas, unit checks, TypeScript typecheck, and GitHub Actions validation workflow.
