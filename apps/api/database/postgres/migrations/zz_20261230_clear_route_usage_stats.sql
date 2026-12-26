-- Rows written before the tracker stored route patterns hold request paths, which
-- can carry share tokens. No filter tells them apart reliably, and they do not add
-- up with the new pattern rows, so the statistics start over.
DELETE FROM route_usage_stats;
