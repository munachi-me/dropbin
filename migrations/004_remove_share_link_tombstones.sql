-- Expired uploads are now purged completely after their storage objects are
-- confirmed deleted. Token hashes are no longer retained after cleanup.
DROP INDEX IF EXISTS share_link_tombstones_state_idx;
DROP TABLE IF EXISTS share_link_tombstones;
