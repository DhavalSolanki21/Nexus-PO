CREATE TABLE IF NOT EXISTS fx_snapshots (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  base_currency TEXT NOT NULL,
  provider_rate_date TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ok','error')),
  error_code TEXT
);
CREATE INDEX IF NOT EXISTS idx_fx_snapshots_date ON fx_snapshots(provider_rate_date DESC, fetched_at DESC);
CREATE TABLE IF NOT EXISTS fx_snapshot_rates (
  snapshot_id TEXT NOT NULL REFERENCES fx_snapshots(id) ON DELETE CASCADE,
  quote_currency TEXT NOT NULL,
  rate TEXT NOT NULL,
  PRIMARY KEY(snapshot_id, quote_currency)
);
CREATE TABLE IF NOT EXISTS fx_latest (
  quote_currency TEXT PRIMARY KEY,
  rate_vs_usd TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_rate_date TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fx_settings (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  refresh_minutes INTEGER NOT NULL DEFAULT 60 CHECK(refresh_minutes BETWEEN 15 AND 1440),
  primary_provider TEXT NOT NULL DEFAULT 'frankfurter',
  fallback_provider TEXT NOT NULL DEFAULT 'open_er_api',
  default_spread_percent TEXT NOT NULL DEFAULT '0',
  stale_after_hours INTEGER NOT NULL DEFAULT 24 CHECK(stale_after_hours BETWEEN 1 AND 168),
  show_on_dashboard INTEGER NOT NULL DEFAULT 1 CHECK(show_on_dashboard IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO fx_settings(company_id) SELECT id FROM companies;
