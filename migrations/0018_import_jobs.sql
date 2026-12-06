CREATE TABLE IF NOT EXISTS import_jobs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  file_hash TEXT NOT NULL CHECK(length(file_hash)=64),
  file_name TEXT NOT NULL,
  expected_records INTEGER NOT NULL CHECK(expected_records BETWEEN 0 AND 5000),
  records_saved INTEGER NOT NULL DEFAULT 0 CHECK(records_saved >= 0),
  next_chunk_index INTEGER NOT NULL DEFAULT 0 CHECK(next_chunk_index >= 0),
  status TEXT NOT NULL DEFAULT 'receiving' CHECK(status IN ('receiving','complete','failed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE(company_id,file_hash)
);

CREATE TABLE IF NOT EXISTS import_job_chunks (
  job_id TEXT NOT NULL REFERENCES import_jobs(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL CHECK(chunk_index >= 0),
  chunk_hash TEXT NOT NULL CHECK(length(chunk_hash)=64),
  record_count INTEGER NOT NULL CHECK(record_count BETWEEN 1 AND 50),
  row_start INTEGER,
  row_end INTEGER,
  saved_at TEXT NOT NULL,
  PRIMARY KEY(job_id,chunk_index)
);

CREATE TRIGGER IF NOT EXISTS import_job_chunk_order_guard
BEFORE INSERT ON import_job_chunks
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM import_jobs
    WHERE id=NEW.job_id AND status='receiving' AND next_chunk_index=NEW.chunk_index
  ) THEN RAISE(ABORT,'import_chunk_out_of_order') END;
END;
