CREATE TABLE IF NOT EXISTS tax_rates (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  hs_code TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  igst_rate TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(company_id,hs_code,effective_from)
);
CREATE INDEX IF NOT EXISTS idx_tax_rates_lookup ON tax_rates(company_id,hs_code,effective_from DESC,effective_to);
