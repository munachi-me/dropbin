-- Permissions for clearing eligible historical admin records.
INSERT INTO permissions (key, description) VALUES
  ('records.clear', 'Clear eligible historical operational records'),
  ('audit.clear', 'Clear eligible historical audit entries')
ON CONFLICT (key) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.key IN ('records.clear', 'audit.clear')
WHERE r.slug IN ('super_admin', 'administrator')
ON CONFLICT DO NOTHING;

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.key = 'records.clear'
WHERE r.slug = 'file_manager'
ON CONFLICT DO NOTHING;
