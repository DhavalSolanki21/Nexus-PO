# Atlas Modules Demo

Atlas Modules Demo is the browser workflow prototype, being extended in production phases from the attached specification. The existing HTML/CSS/JavaScript interface remains available as a static Cloudflare asset. Server-side business logic is being added in TypeScript on Cloudflare Workers with D1 and R2.

## Run the app against D1

Serve the app through the Cloudflare Worker. Directly opening `index.html` will show the sign-in/service message because business records are not saved in browser storage. Orders, releases, documents, and activity load from the authenticated, company-scoped D1 API. If a browser has records from the older local-only version, the first successful sign-in transfers them to D1 and removes the legacy local-storage key after the transfer succeeds.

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

The Wrangler Worker is named `nexus-po`, matching the existing Workers Builds target. Production and staging resources are configured in explicit `production` and `staging` environments; local development uses `--env local --local`. The top-level config is guarded by unusable IDs so a deploy without `--env` cannot select production or local resources. Production and staging D1/KV IDs remain placeholders until created in Cloudflare, and R2 buckets must exist before deploy. Follow [Cloudflare deployment setup](CLOUDFLARE_DEPLOYMENT.md) to create resources, configure Workers Builds, apply migrations, and deploy.

Workers Builds settings live in Cloudflare, so set its Deploy command to `npx wrangler deploy --env production`; do not leave the implicit top-level `npx wrangler deploy` command. `npm run deploy:production` uses the same explicit command. Use `npm run deploy:staging` to deploy the isolated staging Worker. The GitHub Actions workflow performs environment-specific dry runs but does not deploy. Never commit API tokens or runtime secrets. Nightly cron at 20:30 UTC (02:00 Asia/Kolkata) writes a streamed gzip D1 JSON backup to R2, retains daily copies for 30 days and first-of-month copies for 12 months, and prunes expired backups. Admins can request a manual backup or download the latest file through `/api/v1/settings/backups`. Restore drills and Time Travel recovery still need to be configured and exercised on staging.

## Database notes

- `migrations/` contains forward-only D1 SQL migrations; each business table must be company-scoped and prepared statements must be used in repositories.
- `workspace_records` stores the current order, release, document, and activity workflow as company-scoped JSON records with indexed identity/parent/quantity columns. The Worker enforces parent-order and remaining-quantity constraints.
- Money columns are integer minor units with a currency code; rates and measured decimals are stored as decimal text.
- The initial schema adds company, user/session, role-permission, append-only audit, number-series, and exchange-rate foundations. It seeds the default demo tenant plus the prioritized currency set.
- The generated currency seed is based on Node's ICU currency catalog, with the specification's top 12 ordering and decimal-place overrides. Review it when upgrading Node/ICU because that catalog can change.
- `DECISIONS.md` records implementation assumptions. `CHANGELOG.md` tracks unreleased work.

## Indicative currency calculator

The Worker refreshes indicative USD reference rates hourly, tries Frankfurter first and the open.er-api.com endpoint as fallback, and stores the provider snapshots separately from official/manual `exchange_rates`. The authenticated refresh endpoint is rate limited; read-only latest, status, history, and conversion endpoints are available to the planning calculator. `FX_CACHE` is actively used for refresh status and throttling and therefore needs a real production and staging KV namespace ID. Provider rates are indicative; invoices, customs documents, and accounting entries must continue using their explicitly selected official/manual rate.

The spreadsheet screen imports purchase order rows into company-scoped D1 records and enforces the 10 MB / 10,000 data-row limits. The shared field registry and normalization helpers cover the planned import schemas, but server-side staged batches, aliases/profiles, commit/undo, and the other seven target repositories are not implemented yet.

## Current delivery status

The current implementation covers a local P0 foundation slice, a D1-backed order/release/document workflow, the indicative FX service, and initial import field registry/normalizers. Cloudflare staging/production resource IDs and R2 bucket creation, restore drills, full module coverage, and the complete import pipeline are not complete. It is not production-ready for business operations.
