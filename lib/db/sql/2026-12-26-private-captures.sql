-- Captured jobs belong to the student who added them.
-- ───────────────────────────────────────────────────
-- Adds `jobs.captured_by`: the Clerk id of the student who pasted the job in,
-- and NULL for every job that came from a source. Until now a captured job,
-- with the text pasted into it, joined the list everybody sees.
--
-- ADDITIVE ONLY. Adds one nullable column; drops nothing, renames nothing,
-- rewrites no existing row. Jobs captured before this have no owner recorded,
-- so they stay shared, exactly as they are today. Idempotent.
--
-- Apply BEFORE deploying the code that reads this column, with the DIRECT
-- Neon endpoint. The running version ignores it.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f lib/db/sql/2026-12-26-private-captures.sql

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS captured_by text;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'jobs' AND column_name = 'captured_by';

-- Optional, and only if they are all yours: take the older captures out of the
-- shared list. Look at them first, then run the UPDATE with your own id.
--
--   SELECT id, title, created_at FROM jobs WHERE source_platform = 'manual';
--   UPDATE jobs SET captured_by = 'user_...'
--   WHERE source_platform = 'manual' AND captured_by IS NULL;
