CREATE TABLE IF NOT EXISTS landesverband_role_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landesverband_id TEXT NOT NULL REFERENCES landesverbaende(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role_key TEXT NOT NULL,
  role_label TEXT NOT NULL,
  bundesland TEXT NOT NULL,
  created_role BOOLEAN NOT NULL,
  assigned_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT lv_role_user_unique UNIQUE (user_id, landesverband_id, role_key)
);

-- Older clients can replace the entire defaults document. Keep managed roles
-- in place, discard stale markers after revocation and preserve personal fields.
CREATE OR REPLACE FUNCTION reconcile_lv_roles() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  roles jsonb := NEW.user_defaults #> '{profile,roles}';
  managed record;
  identity_fields jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM landesverband_role_assignments WHERE user_id = NEW.id)
     AND NOT COALESCE(roles @? '$[*].lvAssignmentId', false) THEN
    RETURN NEW;
  END IF;
  SELECT COALESCE(jsonb_agg(r ORDER BY pos), '[]'::jsonb) INTO roles
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(roles) = 'array' THEN roles ELSE '[]' END)
      WITH ORDINALITY AS items(r,pos)
    WHERE NOT (r ? 'lvAssignmentId') OR EXISTS (
      SELECT 1 FROM landesverband_role_assignments a
      WHERE a.user_id = NEW.id AND a.id::text = r->>'lvAssignmentId'
    );
  FOR managed IN SELECT * FROM landesverband_role_assignments
                 WHERE user_id = NEW.id ORDER BY assigned_at LOOP
    identity_fields := jsonb_build_object('ebene','land','rolle',managed.role_label,
      'bundesland',managed.bundesland,'lvAssignmentId',managed.id);
    IF roles @> jsonb_build_array(jsonb_build_object('lvAssignmentId',managed.id)) THEN
      SELECT jsonb_agg(CASE WHEN r->>'lvAssignmentId' = managed.id::text
                            THEN r || identity_fields ELSE r END ORDER BY pos) INTO roles
        FROM jsonb_array_elements(roles) WITH ORDINALITY AS items(r,pos);
    ELSIF roles @> jsonb_build_array(identity_fields - 'lvAssignmentId') THEN
      SELECT jsonb_agg(CASE WHEN r @> (identity_fields - 'lvAssignmentId')
                            THEN r || identity_fields ELSE r END ORDER BY pos) INTO roles
        FROM jsonb_array_elements(roles) WITH ORDINALITY AS items(r,pos);
    ELSE
      roles := roles || COALESCE((
        SELECT r FROM jsonb_array_elements(OLD.user_defaults #> '{profile,roles}') AS items(r)
        WHERE r->>'lvAssignmentId' = managed.id::text LIMIT 1
      ), identity_fields);
    END IF;
  END LOOP;
  NEW.user_defaults := COALESCE(NEW.user_defaults,'{}') || jsonb_build_object('profile',
    COALESCE(NEW.user_defaults->'profile','{}') || jsonb_build_object('roles',roles));
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER reconcile_lv_roles_before_write
BEFORE UPDATE OF user_defaults ON profiles
FOR EACH ROW EXECUTE FUNCTION reconcile_lv_roles();
