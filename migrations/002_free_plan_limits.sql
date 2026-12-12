-- Free-tier limits and plan-level expiry/file-type controls.
-- Allowed expiration values are stored as fractional hours so 15 and 30 minute
-- options remain first-class plan settings.

ALTER TABLE plans
  ALTER COLUMN allowed_expiration_hours TYPE numeric(8, 2)[]
  USING allowed_expiration_hours::numeric(8, 2)[];

ALTER TABLE plans
  ADD COLUMN IF NOT EXISTS default_expiration_hours numeric(8, 2),
  ADD COLUMN IF NOT EXISTS max_expiration_hours numeric(8, 2),
  ADD COLUMN IF NOT EXISTS allowed_file_types text[] NOT NULL DEFAULT '{}';

UPDATE plans
SET default_expiration_hours = COALESCE(default_expiration_hours, 1),
    max_expiration_hours = COALESCE(
      max_expiration_hours,
      (SELECT max(value) FROM unnest(allowed_expiration_hours) AS value)
    );

ALTER TABLE plans
  ALTER COLUMN default_expiration_hours SET NOT NULL,
  ALTER COLUMN max_expiration_hours SET NOT NULL;

ALTER TABLE plans
  ADD CONSTRAINT plans_expiration_default_check CHECK (default_expiration_hours > 0),
  ADD CONSTRAINT plans_expiration_max_check CHECK (max_expiration_hours >= default_expiration_hours);

-- Apply the economical Free defaults once. Name, description, price, features,
-- availability and display order are intentionally left untouched.
UPDATE plans
SET max_file_size_bytes = 52428800,
    max_upload_size_bytes = 52428800,
    max_collection_size_bytes = 52428800,
    max_files_per_upload = 5,
    allowed_expiration_hours = '{0.25,0.5,1,2}'::numeric(8, 2)[],
    default_expiration_hours = 1,
    max_expiration_hours = 2,
    download_limits = '{1,5,10}'
WHERE slug = 'free';
