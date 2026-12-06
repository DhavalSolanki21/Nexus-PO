CREATE TABLE IF NOT EXISTS po_lines (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  po_id TEXT NOT NULL REFERENCES workspace_records(id) ON DELETE RESTRICT,
  line_no INTEGER NOT NULL CHECK(line_no > 0),
  item_description TEXT NOT NULL,
  specification TEXT,
  hs_code TEXT,
  quantity REAL NOT NULL CHECK(quantity > 0),
  quantity_unit TEXT NOT NULL DEFAULT 'units',
  unit_rate TEXT,
  line_amount TEXT,
  net_weight_kg TEXT,
  gross_weight_kg TEXT,
  marks TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(po_id,line_no)
);
CREATE INDEX IF NOT EXISTS idx_po_lines_company_po ON po_lines(company_id,po_id,line_no);

INSERT OR IGNORE INTO po_lines(id,company_id,po_id,line_no,item_description,specification,quantity,quantity_unit,line_amount,net_weight_kg,gross_weight_kg,marks,created_at)
SELECT 'pol_'||lower(hex(randomblob(16))),company_id,id,1,
       COALESCE(NULLIF(trim(json_extract(payload_json,'$.item')),''),'Imported item'),
       NULLIF(trim(json_extract(payload_json,'$.spec')),''),quantity,
       COALESCE(NULLIF(trim(json_extract(payload_json,'$.quantityUnit')),''),'units'),
       CASE WHEN json_type(payload_json,'$.totalAmount') IN ('integer','real') THEN CAST(json_extract(payload_json,'$.totalAmount') AS TEXT) ELSE NULL END,
       NULLIF(trim(json_extract(payload_json,'$.netWeight')),''),
       NULLIF(trim(json_extract(payload_json,'$.grossWeight')),''),
       NULLIF(trim(json_extract(payload_json,'$.marks')),''),created_at
FROM workspace_records WHERE record_type='order';
