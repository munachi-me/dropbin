-- Public-link tombstones, one-hour Free expiry and shared management lifetime.
-- Tombstones intentionally contain only a token hash and lifecycle timestamps.

CREATE TABLE IF NOT EXISTS share_link_tombstones (
  token_hash text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('file', 'collection')),
  state text NOT NULL CHECK (state IN ('expired', 'revoked', 'deleted')),
  expired_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS share_link_tombstones_state_idx ON share_link_tombstones (state);

-- New Free uploads: 15 minutes, 30 minutes or 1 hour only.
UPDATE plans
SET allowed_expiration_hours = '{0.25,0.5,1}'::numeric(8, 2)[],
    default_expiration_hours = 1,
    max_expiration_hours = 1
WHERE slug = 'free';

-- Existing uploads keep their original expiry (never extended). Their
-- management capability is shortened to the upload boundary.
UPDATE management_tokens mt
SET expires_at = LEAST(mt.expires_at, s.expires_at)
FROM upload_sessions s
WHERE mt.upload_session_id = s.id
  AND mt.expires_at > s.expires_at;

UPDATE upload_sessions
SET management_token_expires_at = LEAST(management_token_expires_at, expires_at)
WHERE management_token_expires_at > expires_at;
