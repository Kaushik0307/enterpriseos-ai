DO $access$
DECLARE
  relation record;
  qualified text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'enterpriseos_runtime') THEN
    CREATE ROLE enterpriseos_runtime NOLOGIN;
  END IF;
  REVOKE ALL ON SCHEMA enterpriseos_identity FROM PUBLIC, anon, authenticated, service_role;
  GRANT USAGE ON SCHEMA enterpriseos_identity, public TO enterpriseos_runtime;

  FOR relation IN
    SELECT c.relname, n.nspname, c.relkind, c.oid
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r','p','v') AND (n.nspname = 'enterpriseos_identity' OR
      (n.nspname = 'public' AND c.relname ~ '^(enterpriseos_|procurementservice_|cds_outbox_)'))
  LOOP
    qualified := format('%I.%I', relation.nspname, relation.relname);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC, anon, authenticated, service_role', qualified);
    IF relation.relkind = 'v' THEN
      EXECUTE format('ALTER VIEW %s SET (security_invoker = true)', qualified);
      EXECUTE format('GRANT SELECT ON %s TO enterpriseos_runtime', qualified);
    ELSE
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', qualified);
      IF relation.relname <> 'enterpriseos_schema_history' THEN
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO enterpriseos_runtime', qualified);
        IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = relation.oid AND polname = 'enterpriseos_cap_runtime') THEN
          EXECUTE format('CREATE POLICY enterpriseos_cap_runtime ON %s TO enterpriseos_runtime USING (true) WITH CHECK (true)', qualified);
        END IF;
      END IF;
    END IF;
  END LOOP;
END;
$access$;
