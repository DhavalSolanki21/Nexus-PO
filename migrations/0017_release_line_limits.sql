DROP TRIGGER IF EXISTS workspace_validate_release_lines;
CREATE TRIGGER workspace_validate_release_lines
BEFORE INSERT ON workspace_records
WHEN NEW.record_type='release' AND json_type(NEW.payload_json,'$.lines')='array'
BEGIN
  SELECT CASE WHEN COALESCE((SELECT SUM(CAST(json_extract(line.value,'$.quantity') AS INTEGER))
    FROM json_each(NEW.payload_json,'$.lines') line),0) <> NEW.quantity
    THEN RAISE(ABORT,'workspace_release_lines_total_mismatch') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM (SELECT CAST(json_extract(value,'$.lineNo') AS INTEGER) AS line_no,
      SUM(CAST(json_extract(value,'$.quantity') AS INTEGER)) AS quantity
      FROM json_each(NEW.payload_json,'$.lines') GROUP BY CAST(json_extract(value,'$.lineNo') AS INTEGER)) line
    LEFT JOIN po_lines pl ON pl.company_id=NEW.company_id AND pl.po_id=NEW.parent_id
      AND pl.line_no=line.line_no
    WHERE pl.id IS NULL
      OR line.quantity<=0
      OR line.quantity
        + COALESCE((SELECT SUM(CAST(json_extract(oldLine.value,'$.quantity') AS INTEGER))
          FROM workspace_records r, json_each(r.payload_json,'$.lines') oldLine
          WHERE r.company_id=NEW.company_id AND r.parent_id=NEW.parent_id AND r.record_type='release'
            AND CAST(json_extract(oldLine.value,'$.lineNo') AS INTEGER)=pl.line_no
            AND NOT EXISTS(SELECT 1 FROM release_voids v WHERE v.release_id=r.id AND v.company_id=r.company_id)),0)
        + MIN(pl.quantity,MAX(0,COALESCE((SELECT SUM(r.quantity) FROM workspace_records r
          WHERE r.company_id=NEW.company_id AND r.parent_id=NEW.parent_id AND r.record_type='release'
            AND json_type(r.payload_json,'$.lines') IS NOT 'array'
            AND NOT EXISTS(SELECT 1 FROM release_voids v WHERE v.release_id=r.id AND v.company_id=r.company_id)),0)
          - COALESCE((SELECT SUM(previous.quantity) FROM po_lines previous WHERE previous.company_id=NEW.company_id
            AND previous.po_id=NEW.parent_id AND previous.line_no<pl.line_no),0))) > pl.quantity
  ) THEN RAISE(ABORT,'workspace_release_line_exceeds_remaining') END;
END;
