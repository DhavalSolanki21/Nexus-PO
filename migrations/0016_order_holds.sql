CREATE TABLE IF NOT EXISTS order_holds (
  order_id TEXT PRIMARY KEY REFERENCES workspace_records(id) ON DELETE RESTRICT,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL,
  held_at TEXT NOT NULL,
  held_by TEXT,
  request_id TEXT
);

DROP TRIGGER IF EXISTS workspace_validate_release_quantity;
CREATE TRIGGER workspace_validate_release_quantity
BEFORE INSERT ON workspace_records
WHEN NEW.record_type='release'
BEGIN
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM order_cancellations c WHERE c.order_id=NEW.parent_id AND c.company_id=NEW.company_id)
      THEN RAISE(ABORT,'workspace_order_cancelled')
    WHEN EXISTS (SELECT 1 FROM order_holds h WHERE h.order_id=NEW.parent_id AND h.company_id=NEW.company_id)
      THEN RAISE(ABORT,'workspace_order_on_hold')
    WHEN COALESCE((SELECT SUM(r.quantity) FROM workspace_records r
      WHERE r.company_id=NEW.company_id AND r.record_type='release' AND r.parent_id=NEW.parent_id
        AND NOT EXISTS (SELECT 1 FROM release_voids v WHERE v.release_id=r.id AND v.company_id=r.company_id)),0)
      + NEW.quantity > (SELECT po.quantity FROM workspace_records po WHERE po.id=NEW.parent_id AND po.company_id=NEW.company_id)
      THEN RAISE(ABORT,'workspace_release_exceeds_order')
  END;
END;
