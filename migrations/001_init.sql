-- DropBin initial schema
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Admin roles and permissions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_role_permissions (
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  display_name text,
  password_hash text NOT NULL,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  is_bootstrap boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES admins(id) ON DELETE SET NULL,
  last_login_at timestamptz,
  password_changed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS admins_username_lower_idx ON admins (lower(username));
CREATE INDEX IF NOT EXISTS admins_role_idx ON admins (role_id);
CREATE TRIGGER admins_updated_at BEFORE UPDATE ON admins FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS admin_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  ip_hash text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS admin_sessions_admin_idx ON admin_sessions (admin_id);
CREATE INDEX IF NOT EXISTS admin_sessions_expires_idx ON admin_sessions (expires_at);

-- ---------------------------------------------------------------------------
-- Plans and entitlements
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  price_cents integer NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  currency text NOT NULL DEFAULT 'USD',
  billing_interval text NOT NULL DEFAULT 'month' CHECK (billing_interval IN ('month', 'year', 'one_time')),
  max_file_size_bytes bigint NOT NULL CHECK (max_file_size_bytes > 0),
  max_upload_size_bytes bigint NOT NULL CHECK (max_upload_size_bytes > 0),
  max_files_per_upload integer NOT NULL CHECK (max_files_per_upload > 0),
  max_collection_size_bytes bigint NOT NULL CHECK (max_collection_size_bytes > 0),
  allowed_expiration_hours integer[] NOT NULL DEFAULT '{1,6,24,72,168}',
  download_limits integer[] NOT NULL DEFAULT '{1,5,10,25}',
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  is_coming_soon boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS plans_one_default_idx ON plans (is_default) WHERE is_default = true;
CREATE TRIGGER plans_updated_at BEFORE UPDATE ON plans FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  feature_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  limit_value bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, feature_key)
);

-- ---------------------------------------------------------------------------
-- Guest uploads
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS upload_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'expired', 'deleted')),
  mode text NOT NULL CHECK (mode IN ('individual', 'collection')),
  plan_id uuid REFERENCES plans(id) ON DELETE SET NULL,
  password_hash text,
  expires_at timestamptz NOT NULL,
  download_limit integer CHECK (download_limit IS NULL OR download_limit > 0),
  max_files integer NOT NULL CHECK (max_files > 0),
  max_file_size_bytes bigint NOT NULL CHECK (max_file_size_bytes > 0),
  max_total_size_bytes bigint NOT NULL CHECK (max_total_size_bytes > 0),
  total_bytes bigint NOT NULL DEFAULT 0,
  file_count integer NOT NULL DEFAULT 0,
  upload_secret_hash text NOT NULL,
  upload_secret_expires_at timestamptz NOT NULL,
  management_token_expires_at timestamptz NOT NULL,
  completed_at timestamptz,
  deleted_at timestamptz,
  ip_hash text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS upload_sessions_status_idx ON upload_sessions (status);
CREATE INDEX IF NOT EXISTS upload_sessions_expires_idx ON upload_sessions (expires_at);
CREATE INDEX IF NOT EXISTS upload_sessions_created_idx ON upload_sessions (created_at DESC);
CREATE TRIGGER upload_sessions_updated_at BEFORE UPDATE ON upload_sessions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_session_id uuid NOT NULL REFERENCES upload_sessions(id) ON DELETE CASCADE,
  name text NOT NULL,
  total_bytes bigint NOT NULL DEFAULT 0,
  file_count integer NOT NULL DEFAULT 0,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS collections_session_unique ON collections (upload_session_id);
CREATE INDEX IF NOT EXISTS collections_created_idx ON collections (created_at DESC);
CREATE TRIGGER collections_updated_at BEFORE UPDATE ON collections FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_session_id uuid NOT NULL REFERENCES upload_sessions(id) ON DELETE CASCADE,
  collection_id uuid REFERENCES collections(id) ON DELETE SET NULL,
  original_name text NOT NULL,
  safe_name text NOT NULL,
  object_key text NOT NULL UNIQUE,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  checksum text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'deleting', 'expired', 'deleted', 'deletion_failed')),
  download_count bigint NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  uploaded_at timestamptz,
  deleted_at timestamptz,
  deletion_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS files_session_idx ON files (upload_session_id);
CREATE INDEX IF NOT EXISTS files_collection_idx ON files (collection_id);
CREATE INDEX IF NOT EXISTS files_status_idx ON files (status);
CREATE INDEX IF NOT EXISTS files_expires_idx ON files (expires_at);
CREATE INDEX IF NOT EXISTS files_created_idx ON files (created_at DESC);
CREATE INDEX IF NOT EXISTS files_name_trgm_idx ON files USING gin (original_name gin_trgm_ops);
CREATE TRIGGER files_updated_at BEFORE UPDATE ON files FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS share_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_session_id uuid NOT NULL REFERENCES upload_sessions(id) ON DELETE CASCADE,
  file_id uuid REFERENCES files(id) ON DELETE CASCADE,
  collection_id uuid REFERENCES collections(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('file', 'collection')),
  token text NOT NULL UNIQUE,
  token_prefix text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'revoked', 'expired')),
  expires_at timestamptz NOT NULL,
  download_limit integer CHECK (download_limit IS NULL OR download_limit > 0),
  download_count integer NOT NULL DEFAULT 0,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT share_links_target_check CHECK (
    (kind = 'file' AND file_id IS NOT NULL AND collection_id IS NULL) OR
    (kind = 'collection' AND collection_id IS NOT NULL AND file_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS share_links_session_idx ON share_links (upload_session_id);
CREATE INDEX IF NOT EXISTS share_links_file_idx ON share_links (file_id);
CREATE INDEX IF NOT EXISTS share_links_collection_idx ON share_links (collection_id);
CREATE INDEX IF NOT EXISTS share_links_status_idx ON share_links (status);
CREATE TRIGGER share_links_updated_at BEFORE UPDATE ON share_links FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS management_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_session_id uuid NOT NULL REFERENCES upload_sessions(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  token_prefix text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS management_tokens_active_session_idx
  ON management_tokens (upload_session_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS management_tokens_expires_idx ON management_tokens (expires_at);

-- ---------------------------------------------------------------------------
-- Observability, deletion and platform settings
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS download_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_link_id uuid REFERENCES share_links(id) ON DELETE SET NULL,
  file_id uuid REFERENCES files(id) ON DELETE SET NULL,
  upload_session_id uuid REFERENCES upload_sessions(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('file', 'collection')),
  bytes bigint NOT NULL DEFAULT 0,
  ip_hash text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS download_events_created_idx ON download_events (created_at DESC);
CREATE INDEX IF NOT EXISTS download_events_link_idx ON download_events (share_link_id);
CREATE INDEX IF NOT EXISTS download_events_file_idx ON download_events (file_id);
CREATE INDEX IF NOT EXISTS download_events_session_idx ON download_events (upload_session_id);

CREATE TABLE IF NOT EXISTS deletion_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id uuid REFERENCES files(id) ON DELETE SET NULL,
  upload_session_id uuid REFERENCES upload_sessions(id) ON DELETE SET NULL,
  object_key text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('expired', 'guest_delete', 'admin_delete', 'collection_delete', 'aborted')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  requested_by_admin_id uuid REFERENCES admins(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS deletion_jobs_status_idx ON deletion_jobs (status);
CREATE INDEX IF NOT EXISTS deletion_jobs_file_idx ON deletion_jobs (file_id);
CREATE INDEX IF NOT EXISTS deletion_jobs_created_idx ON deletion_jobs (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS deletion_jobs_open_file_idx
  ON deletion_jobs (file_id) WHERE status <> 'completed' AND file_id IS NOT NULL;
CREATE TRIGGER deletion_jobs_updated_at BEFORE UPDATE ON deletion_jobs FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES admins(id) ON DELETE SET NULL,
  actor text NOT NULL DEFAULT 'system',
  action text NOT NULL,
  target_type text,
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_admin_idx ON audit_logs (admin_id);
CREATE INDEX IF NOT EXISTS audit_logs_action_idx ON audit_logs (action);

CREATE TABLE IF NOT EXISTS platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES admins(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS cleanup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'partial', 'failed')),
  triggered_by text NOT NULL DEFAULT 'system' CHECK (triggered_by IN ('cron', 'admin', 'system', 'script')),
  admin_id uuid REFERENCES admins(id) ON DELETE SET NULL,
  files_found integer NOT NULL DEFAULT 0,
  files_deleted integer NOT NULL DEFAULT 0,
  files_failed integer NOT NULL DEFAULT 0,
  links_expired integer NOT NULL DEFAULT 0,
  error text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS cleanup_runs_started_idx ON cleanup_runs (started_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL DEFAULT 0,
  reset_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_reset_idx ON rate_limits (reset_at);

CREATE TABLE IF NOT EXISTS contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS contact_messages_created_idx ON contact_messages (created_at DESC);
