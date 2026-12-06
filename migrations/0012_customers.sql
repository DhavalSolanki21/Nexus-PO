CREATE TABLE IF NOT EXISTS customers (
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
  iec TEXT,
  contact_name TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  default_currency TEXT,
  payment_terms TEXT,
  default_incoterm TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(company_id,code),
  UNIQUE(company_id,normalized_name)
);
CREATE INDEX IF NOT EXISTS idx_customers_company_status_name ON customers(company_id,status,name);

CREATE TABLE IF NOT EXISTS consignees (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  state TEXT,
  postal_code TEXT,
  country TEXT,
  contact_name TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(customer_id,name)
);
CREATE INDEX IF NOT EXISTS idx_consignees_company_customer ON consignees(company_id,customer_id,name);

WITH legacy AS (
  SELECT company_id,lower(trim(json_extract(payload_json,'$.customer'))) AS normalized_name,
         trim(json_extract(payload_json,'$.customer')) AS name,min(created_at) AS created_at
  FROM workspace_records
  WHERE record_type='order' AND trim(coalesce(json_extract(payload_json,'$.customer'),''))<>''
  GROUP BY company_id,lower(trim(json_extract(payload_json,'$.customer')))
), numbered AS (
  SELECT *,row_number() OVER(PARTITION BY company_id ORDER BY normalized_name) AS seq FROM legacy
)
INSERT OR IGNORE INTO customers(id,company_id,code,name,normalized_name,country,status,created_at,updated_at)
SELECT 'customer_'||lower(hex(randomblob(16))),company_id,'C-'||printf('%04d',seq),name,normalized_name,'','active',created_at,created_at FROM numbered;

UPDATE workspace_records
SET payload_json=json_set(payload_json,'$.customer_id',(
  SELECT c.id FROM customers c WHERE c.company_id=workspace_records.company_id
    AND c.normalized_name=lower(trim(json_extract(workspace_records.payload_json,'$.customer')))
)),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE record_type='order' AND trim(coalesce(json_extract(payload_json,'$.customer'),''))<>'';
