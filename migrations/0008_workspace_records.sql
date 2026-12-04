CREATE TABLE IF NOT EXISTS workspace_records (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  record_type TEXT NOT NULL CHECK(record_type IN ('order','release','document','activity')),
  parent_id TEXT REFERENCES workspace_records(id) ON DELETE RESTRICT,
  record_key TEXT,
  quantity INTEGER,
  payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK((record_type='order' AND parent_id IS NULL AND quantity > 0) OR record_type<>'order'),
  CHECK((record_type='release' AND parent_id IS NOT NULL AND quantity > 0) OR record_type<>'release')
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_record_key ON workspace_records(company_id,record_type,record_key) WHERE record_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_workspace_company_type_created ON workspace_records(company_id,record_type,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workspace_parent ON workspace_records(company_id,parent_id,record_type);

CREATE TRIGGER IF NOT EXISTS workspace_validate_parent_insert
BEFORE INSERT ON workspace_records
WHEN NEW.record_type IN ('release','document')
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM workspace_records p WHERE p.id=NEW.parent_id AND p.company_id=NEW.company_id AND p.record_type='order'
  ) THEN RAISE(ABORT,'workspace_parent_order_required') END;
END;

CREATE TRIGGER IF NOT EXISTS workspace_validate_release_quantity
BEFORE INSERT ON workspace_records
WHEN NEW.record_type='release'
BEGIN
  SELECT CASE WHEN COALESCE((SELECT SUM(quantity) FROM workspace_records WHERE company_id=NEW.company_id AND parent_id=NEW.parent_id AND record_type='release'),0)+NEW.quantity >
    (SELECT quantity FROM workspace_records WHERE id=NEW.parent_id AND company_id=NEW.company_id AND record_type='order')
    THEN RAISE(ABORT,'workspace_release_exceeds_order') END;
END;

INSERT OR IGNORE INTO role_permissions(role,module,action,allowed) VALUES
('manager','workspace','read',1),('manager','workspace','create',1),
('sales','workspace','read',1),('sales','workspace','create',1),
('dispatch','workspace','read',1),('dispatch','workspace','create',1),
('purchase','workspace','read',1),
('accounts','workspace','read',1),('accounts','workspace','create',1),
('viewer','workspace','read',1);
