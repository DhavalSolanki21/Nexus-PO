# Cloudflare deployment setup

## Worker and environment names

- Production is the explicit `production` environment and targets the connected Worker named `nexus-po`.
- Staging is the separate `nexus-po-staging` Wrangler environment.
- Local development is `nexus-po-local`; `npm run dev` forces Wrangler local bindings and does not connect to production resources.
- The GitHub Actions workflow validates production and staging with environment-specific dry runs. It does not deploy.
- The top-level Wrangler config contains invalid guard IDs. Always select `production`, `staging`, or `local`; a deploy without `--env` cannot use local or production resources accidentally.
- Production sets `DEMO_MODE=true`: unauthenticated visitors can read and write the demo tenant's D1 records. Do not store private or live business data in this demo environment.

## Create or locate account resources

Run `npx wrangler login` once, then list resources before creating anything so existing databases, namespaces, or buckets are reused rather than duplicated:

```sh
npx wrangler d1 list
npx wrangler kv namespace list
```

If a D1 database is missing, create it and copy the returned ID into its `database_id` in `wrangler.jsonc`:

```sh
npx wrangler d1 create nexus-ops-prod
npx wrangler d1 create nexus-ops-staging
```

Set `<SET_PRODUCTION_D1_DATABASE_ID>` under `env.production` and `<SET_STAGING_D1_DATABASE_ID>` under `env.staging`. Do not use the local sentinel as either value.

If an FX KV namespace is missing, create one per remote environment and copy each returned ID into the matching `FX_CACHE` binding:

```sh
npx wrangler kv namespace create nexus-po-fx-production
npx wrangler kv namespace create nexus-po-fx-staging
```

Set `<SET_PRODUCTION_FX_CACHE_NAMESPACE_ID>` under `env.production` and `<SET_STAGING_FX_CACHE_NAMESPACE_ID>` under `env.staging`. `FX_CACHE` is required: `src/server/fx.ts` uses it for refresh status and refresh throttling. The top-level `<SELECT_WRANGLER_ENV>` values are deliberate guards, not Cloudflare namespace IDs.

R2 is intentionally not configured in any Wrangler environment for the demo because R2 usage is not currently funded. Do not create or bind R2 buckets for this demo. The authenticated `/api/v1/settings/backups` endpoint returns HTTP 503, and scheduled backup execution is disabled. Backup implementation source remains dormant for future reactivation.

The strings `local-database-id` and `local-fx-cache` only identify Miniflare's local D1/KV state. They are configured under `env.local`, and all local commands include `--local`; never copy these values into a remote environment.

## Migrate and deploy

Apply the schema to the selected database before deploying the Worker:

```sh
npm run db:migrate:staging
npm run deploy:staging
```

For production, after reviewing and configuring production IDs:

```sh
npm run db:migrate:production
npm run deploy:production
```

These scripts explicitly choose their Wrangler environments. Production uses `--env production` and sets the environment's Worker name to the existing `nexus-po`; staging uses `--env staging` and the Worker name `nexus-po-staging`.

In **Workers & Pages → nexus-po → Settings → Build**, set the Workers Builds **Deploy command** to:

```text
npx wrangler deploy --env production
```

Workers Builds defaults to plain `npx wrangler deploy`. Replace that default with the explicit production command to avoid the “multiple environments” ambiguity. `npm run deploy:production` runs the same command. The checked-in GitHub Actions workflow runs dry runs for both production and staging; it does not deploy.

Production demo mode disables bootstrap and sign-in. For staging, store the bootstrap secret in Cloudflare, not in the repository:

```sh
npx wrangler secret put BOOTSTRAP_ADMIN_SECRET --env staging
```

The Worker uses static assets from the repository root. `.assetsignore` excludes server source, migrations, development dependencies, TypeScript configuration, and project documentation from public assets. The application entry points (`index.html`, `app.js`, `styles.css`) remain publishable. Production has an hourly FX refresh cron and no scheduled backup cron. Staging retains hourly FX refresh and nightly D1 auth-rate cleanup; local has no scheduled triggers. The backups API remains routed but returns 503 in the demo without making R2 requests.
