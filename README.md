# Nexus Operations

Nexus Operations is the browser workflow prototype for Nexus Engitech, being extended in production phases from the attached specification. The existing HTML/CSS/JavaScript interface remains available as a static Cloudflare asset. Server-side business logic is being added in TypeScript on Cloudflare Workers with D1 and R2.

## Run the browser prototype

Open `index.html` in a modern browser. Existing records stay in that browser's local storage under `nexus-operations-v1`; export a JSON backup before clearing browser data.

## Local Cloudflare development

Requirements: Node.js 20+ and an authenticated Cloudflare account only for remote resources. Local development uses Wrangler's local D1 and does not need Cloudflare credentials.

```sh
npm install
npm run db:migrate:local
npm run dev
```

The Worker health endpoint is `http://localhost:8787/api/health`. Static app files are served by Workers Assets.

To refresh the committed currency seed using the Node runtime's ISO currency data, run `node scripts/generate-currency-seed.mjs`, then review the generated migration before applying it.

For local administrator setup, copy `.dev.vars.example` to `.dev.vars`, replace the bootstrap secret, start Wrangler, then send a single `POST /api/v1/auth/bootstrap-admin` with that secret in `Authorization: Bearer …` and a JSON body containing `name`, `email`, and a password of at least 10 characters. Bootstrap is permanently disabled after the first user is created. Remove the bootstrap secret once setup is complete. Login is `POST /api/v1/auth/login`; it returns an HTTP-only secure session cookie. Session idle expiry is 12 hours, and five failed attempts lock an account for 15 minutes.

## Cloudflare environments

`wrangler.jsonc` defines separate local, staging, and production D1/R2 bindings. Replace the staging and production D1 `database_id` placeholders with IDs created in the matching Cloudflare account before using remote commands. Create the named R2 buckets first. Apply staging migrations with `npm run db:migrate:staging`; production migrations with `npm run db:migrate:production` only as part of an approved release process.

Create databases and buckets with Wrangler, then store `BOOTSTRAP_ADMIN_SECRET` with `wrangler secret put BOOTSTRAP_ADMIN_SECRET --env staging` and `--env production`. Do not commit credentials or resource secrets. Nightly cron at 20:30 UTC (02:00 Asia/Kolkata) writes a streamed gzip D1 JSON backup to R2, retains daily copies for 30 days and first-of-month copies for 12 months, and prunes expired backups. Admins can request a manual backup or download the latest file through `/api/v1/settings/backups`. Restore drills and Time Travel recovery still need to be configured and exercised on staging.

## Database notes

- `migrations/` contains forward-only D1 SQL migrations; each business table must be company-scoped and prepared statements must be used in repositories.
- Money columns are integer minor units with a currency code; rates and measured decimals are stored as decimal text.
- The initial schema adds company, user/session, role-permission, append-only audit, number-series, and exchange-rate foundations. It seeds a default Nexus Engitech tenant plus the prioritized currency set.
- The generated currency seed is based on Node's ICU currency catalog, with the specification's top 12 ordering and decimal-place overrides. Review it when upgrading Node/ICU because that catalog can change.
- `DECISIONS.md` records implementation assumptions. `CHANGELOG.md` tracks unreleased work.

## Current delivery status

The current implementation covers a local P0 foundation slice: Worker entry point and D1 health check, D1/R2 environment bindings, initial migrations, PBKDF2 login and idle sessions, lockout, permission checks, audited company settings with optimistic version checks, default FY 2026-27 number series, currency and exchange-rate APIs, streamed R2 backups, and CI/unit test scaffolding. Cloudflare staging/production resource IDs and restore drills, login/settings UI, broader P0 acceptance coverage, and the remaining production phases are not complete. The browser-only app remains the user-facing workflow until later phases move business records to server-backed modules.
