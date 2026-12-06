CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  legal_name TEXT,
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  state TEXT,
  postal_code TEXT,
  country TEXT,
  gstin TEXT,
  pan TEXT,
  iec TEXT,
  contact_name TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  default_currency TEXT,
  payment_terms TEXT,
  bank_details TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(company_id, code),
  UNIQUE(company_id, normalized_name)
);
CREATE INDEX IF NOT EXISTS idx_vendors_company_status_name ON vendors(company_id,status,name);

WITH legacy AS (
  SELECT company_id, lower(trim(json_extract(payload_json,'$.supplier'))) AS normalized_name,
         trim(json_extract(payload_json,'$.supplier')) AS name, min(created_at) AS created_at
  FROM workspace_records
  WHERE record_type='order' AND trim(coalesce(json_extract(payload_json,'$.supplier'),''))<>''
  GROUP BY company_id, lower(trim(json_extract(payload_json,'$.supplier')))
), numbered AS (
  SELECT *, row_number() OVER (PARTITION BY company_id ORDER BY normalized_name) AS seq FROM legacy
)
INSERT OR IGNORE INTO vendors(id,company_id,code,name,normalized_name,country,status,created_at,updated_at)
SELECT 'vendor_'||lower(hex(randomblob(16))), company_id, 'V-'||printf('%04d',seq), name, normalized_name, '', 'active', created_at, created_at
FROM numbered;

UPDATE workspace_records
SET payload_json=json_set(payload_json,'$.vendor_id',(
  SELECT v.id FROM vendors v WHERE v.company_id=workspace_records.company_id
    AND v.normalized_name=lower(trim(json_extract(workspace_records.payload_json,'$.supplier')))
)), updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE record_type='order' AND trim(coalesce(json_extract(payload_json,'$.supplier'),''))<>'';
