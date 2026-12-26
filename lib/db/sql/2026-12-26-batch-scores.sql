-- Per-batch relevance scores.
-- ───────────────────────────
-- Adds `jobs.relevance_by_batch`: graduation year → the score a student of
-- that batch gets, with the reason. Until now one year (the last edited
-- profile's) was scored into `relevance_score` for everybody.
--
-- ADDITIVE ONLY. Adds one column; drops nothing, renames nothing, rewrites no
-- existing row (a constant default is metadata in Postgres 11+). An empty
-- object means "no batch effect", so rows keep today's score until they are
-- next re-classified, which every scheduled sync does for the whole table.
-- POST /api/admin/backfill-relevance does it at once. Idempotent.
--
-- No index: the per-student order is computed, and docs/phase-7-search-
-- performance.md measures what that costs.
--
-- Apply BEFORE deploying the code that reads this column, with the DIRECT
-- Neon endpoint. The running version ignores it.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f lib/db/sql/2026-12-26-batch-scores.sql

ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS relevance_by_batch jsonb NOT NULL DEFAULT '{}'::jsonb;

SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'jobs'
  AND column_name = 'relevance_by_batch';
