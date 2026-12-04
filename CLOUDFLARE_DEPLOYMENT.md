# Cloudflare deployment setup

## Worker and environment names

- Production is the top-level Worker named `nexus-po`, matching the connected Workers Builds project.
- Staging is the separate `nexus-po-staging` Wrangler environment.
- Local development is `nexus-po-local`; `npm run dev` forces Wrangler local bindings and does not connect to production resources.
- The repo has no GitHub Actions deployment workflow. Workers Builds deployment settings are configured in the Cloudflare dashboard, not in Git.

## Create or locate account resources

Run `npx wrangler login` once, then list resources before creating anything so existing databases, namespaces, or buckets are reused rather than duplicated:

```sh
npx wrangler d1 list
npx wrangler kv namespace list
npx wrangler r2 bucket list
```

If a D1 database is missing, create it and copy the returned ID into its `database_id` in `wrangler.jsonc`:

```sh
npx wrangler d1 create nexus-ops-prod
npx wrangler d1 create nexus-ops-staging
```

Set `<SET_PRODUCTION_D1_DATABASE_ID>` on the top-level `DB` binding and `<SET_STAGING_D1_DATABASE_ID>` under `env.staging`. Do not use the local sentinel as either value.

If an FX KV namespace is missing, create one per remote environment and copy each returned ID into the matching `FX_CACHE` binding:

```sh
npx wrangler kv namespace create nexus-po-fx-production
npx wrangler kv namespace create nexus-po-fx-staging
```

Set `<SET_PRODUCTION_FX_CACHE_NAMESPACE_ID>` and `<SET_STAGING_FX_CACHE_NAMESPACE_ID>`. `FX_CACHE` is required: `src/server/fx.ts` uses it for refresh status and refresh throttling.

Create only the R2 buckets that are absent from the account listing:

```sh
npx wrangler r2 bucket create nexus-ops-files-prod
npx wrangler r2 bucket create nexus-ops-backups-prod
npx wrangler r2 bucket create nexus-ops-files-staging
npx wrangler r2 bucket create nexus-ops-backups-staging
```

`FILES` and `BACKUPS` bindings use these names consistently in local, staging, and production. `BACKUPS` is used by backup code; `FILES` is reserved for uploaded source files and currently has no application read/write path. Wrangler local emulation does not require creating remote local-named R2 buckets.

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

These scripts explicitly choose the Wrangler environment. Production uses `--env=""` because the existing production Worker is the top-level `nexus-po`; staging uses `--env staging` and becomes `nexus-po-staging`.

In **Workers & Pages → nexus-po → Settings → Build**, set the Workers Builds **Deploy command** to:

```text
npm run deploy:production
```

Workers Builds defaults to plain `npx wrangler deploy`. Do not leave that default: selecting the package script makes the production target explicit and avoids the “multiple environments” ambiguity. There is no checked-in GitHub Actions workflow to edit.

Store bootstrap secrets in Cloudflare, not in the repository:

```sh
npx wrangler secret put BOOTSTRAP_ADMIN_SECRET --env=""
npx wrangler secret put BOOTSTRAP_ADMIN_SECRET --env staging
```

The Worker uses static assets from the repository root. `.assetsignore` excludes server source, migrations, development dependencies, TypeScript configuration, and project documentation from public assets. The application entry points (`index.html`, `app.js`, `styles.css`) remain publishable. Production and staging each have hourly FX refresh and nightly backup cron triggers; local has no scheduled triggers.
