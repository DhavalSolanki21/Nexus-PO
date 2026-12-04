# Decisions

## 2026-12-04 — Foundation delivery in slices

The repository is a static HTML/CSS/JavaScript application with no build system or backend. The production specification is too broad to land as a single safe change, so implementation follows its P0→P6 sequence in deployable slices. The first slice introduces a Cloudflare Worker entry point, D1/R2 bindings, health endpoint, and initial database foundation without replacing the existing browser UI.

Cloudflare resource IDs are environment-specific and were not present in the workspace. Staging and production database IDs are explicit placeholders and must be replaced before remote migration or deployment. The local D1 ID is a Wrangler placeholder used with `--local`.

The generated currency catalog uses Node ICU currency names/symbols as a reproducible local source and excludes five legacy currencies returned by ICU (CUC, HRK, SLL, SVC, ZWL). It contains 157 entries in this runtime. The numeric scales follow the specification's explicit exceptions; all other entries use two decimals. The first admin is created once with a one-time bearer bootstrap secret, then bootstrap becomes unavailable as soon as any user exists.
