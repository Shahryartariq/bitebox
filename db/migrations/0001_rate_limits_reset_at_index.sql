-- Applied to production on 2027-01-02. Run by hand on the Neon database, outside a transaction.
--
-- Bitebox clears old rate limit rows now and then with
--   DELETE FROM bitebox_rate_limits WHERE reset_at < now() - interval '1 day'
-- Without this index that reads the whole table. It adds an index only; no data changes.
CREATE INDEX CONCURRENTLY IF NOT EXISTS bitebox_rate_limits_reset_at_idx
  ON bitebox_rate_limits (reset_at);

-- To undo: DROP INDEX CONCURRENTLY IF EXISTS bitebox_rate_limits_reset_at_idx;
