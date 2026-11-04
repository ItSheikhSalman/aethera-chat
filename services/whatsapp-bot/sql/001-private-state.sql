-- REVIEW/APPLY ONLY AFTER EXPLICIT PRODUCTION SCHEMA APPROVAL.
-- Run once in a transaction as the authorized provisioning operator. No passwords.
-- Existing roles/schema make this fail; never drop or replace them to force a rerun.
BEGIN;
CREATE ROLE muvlk_bot_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE muvlk_bot_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2;
CREATE ROLE muvlk_bot_import LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 1;
CREATE SCHEMA muvlk_bot_state AUTHORIZATION muvlk_bot_owner;
REVOKE ALL ON SCHEMA muvlk_bot_state FROM PUBLIC;
SET LOCAL ROLE muvlk_bot_owner;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA muvlk_bot_state REVOKE ALL ON TABLES FROM PUBLIC;
CREATE TABLE muvlk_bot_state.namespace (
  id integer PRIMARY KEY CHECK(id=1),
  namespace text NOT NULL CHECK(namespace='muvlk-private-admin-v1'),
  initialized boolean NOT NULL DEFAULT false,
  lease uuid, claimed_at timestamptz,
  import_xid xid8,
  record_count integer NOT NULL DEFAULT 0 CHECK(record_count BETWEEN 0 AND 16400),
  total_bytes bigint NOT NULL DEFAULT 0 CHECK(total_bytes BETWEEN 0 AND 16777216)
);
INSERT INTO muvlk_bot_state.namespace(id,namespace) VALUES(1,'muvlk-private-admin-v1');
CREATE TABLE muvlk_bot_state.records (
  id text PRIMARY KEY CHECK(id ~ '^[a-f0-9]{64}$'),
  revision bigint NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
  envelope text NOT NULL CHECK(octet_length(envelope) BETWEEN 40 AND 3145728)
);
ALTER TABLE muvlk_bot_state.namespace ENABLE ROW LEVEL SECURITY;
ALTER TABLE muvlk_bot_state.records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA muvlk_bot_state FROM PUBLIC;

CREATE FUNCTION muvlk_bot_state.claim(p_token uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF session_user <> 'muvlk_bot_runtime' OR p_token IS NULL THEN RAISE EXCEPTION 'bot state denied'; END IF;
  PERFORM 1 FROM muvlk_bot_state.namespace WHERE id=1 FOR UPDATE;
  UPDATE muvlk_bot_state.namespace SET lease=p_token,claimed_at=clock_timestamp()
    WHERE id=1 AND initialized AND lease IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'bot state unavailable'; END IF;
END $$;

CREATE FUNCTION muvlk_bot_state.probe(p_token uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF session_user <> 'muvlk_bot_runtime' OR p_token IS NULL THEN RAISE EXCEPTION 'bot state denied'; END IF;
  PERFORM 1 FROM muvlk_bot_state.namespace WHERE id=1 AND initialized AND lease=p_token FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'bot state unavailable'; END IF;
END $$;

CREATE FUNCTION muvlk_bot_state.read_page(p_token uuid,p_after text)
RETURNS TABLE(id text, revision bigint, envelope text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM muvlk_bot_state.probe(p_token);
  IF p_after IS NULL OR (p_after <> '' AND p_after !~ '^[a-f0-9]{64}$') THEN RAISE EXCEPTION 'bot state denied'; END IF;
  RETURN QUERY WITH candidates AS (
    SELECT r.id,r.revision,r.envelope FROM muvlk_bot_state.records r WHERE r.id>p_after ORDER BY r.id LIMIT 64
  ), bounded AS (
    SELECT c.*,sum(octet_length(c.envelope)) OVER(ORDER BY c.id) AS bytes FROM candidates c
  ) SELECT b.id,b.revision,b.envelope FROM bounded b WHERE b.bytes<=4194304 ORDER BY b.id;
END $$;

CREATE FUNCTION muvlk_bot_state.put(p_token uuid,p_id text,p_expected bigint,p_envelope text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE old_revision bigint; old_size integer;
BEGIN
  PERFORM muvlk_bot_state.probe(p_token);
  IF p_expected IS NULL OR p_expected < 0 OR p_expected >= 9007199254740991 OR p_envelope IS NULL THEN RAISE EXCEPTION 'bot state denied'; END IF;
  SELECT revision,octet_length(envelope) INTO old_revision,old_size FROM muvlk_bot_state.records WHERE id=p_id;
  IF coalesce(old_revision,0) <> p_expected THEN RAISE EXCEPTION 'bot state revision conflict'; END IF;
  UPDATE muvlk_bot_state.namespace SET record_count=record_count+CASE WHEN old_revision IS NULL THEN 1 ELSE 0 END,
    total_bytes=total_bytes-coalesce(old_size,0)+octet_length(p_envelope) WHERE id=1;
  INSERT INTO muvlk_bot_state.records(id,revision,envelope) VALUES(p_id,p_expected+1,p_envelope)
    ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,envelope=excluded.envelope;
END $$;

CREATE FUNCTION muvlk_bot_state.release(p_token uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM muvlk_bot_state.probe(p_token);
  UPDATE muvlk_bot_state.namespace SET lease=NULL,claimed_at=NULL WHERE id=1;
END $$;

-- A temporary import-only login can seed exactly once, in ONE transaction.
CREATE FUNCTION muvlk_bot_state.begin_import() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF session_user <> 'muvlk_bot_import' THEN RAISE EXCEPTION 'bot import denied'; END IF;
  UPDATE muvlk_bot_state.namespace SET import_xid=pg_current_xact_id()
    WHERE id=1 AND NOT initialized AND lease IS NULL AND record_count=0;
  IF NOT FOUND THEN RAISE EXCEPTION 'bot import unavailable'; END IF;
END $$;
CREATE FUNCTION muvlk_bot_state.import_record(p_id text,p_envelope text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF session_user <> 'muvlk_bot_import' OR p_envelope IS NULL THEN RAISE EXCEPTION 'bot import denied'; END IF;
  UPDATE muvlk_bot_state.namespace SET record_count=record_count+1,total_bytes=total_bytes+octet_length(p_envelope)
    WHERE id=1 AND NOT initialized AND lease IS NULL AND import_xid=pg_current_xact_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'bot import unavailable'; END IF;
  INSERT INTO muvlk_bot_state.records(id,revision,envelope) VALUES(p_id,1,p_envelope);
END $$;
CREATE FUNCTION muvlk_bot_state.finish_import(p_count integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF session_user <> 'muvlk_bot_import' OR p_count IS NULL OR p_count<4 THEN RAISE EXCEPTION 'bot import denied'; END IF;
  UPDATE muvlk_bot_state.namespace SET initialized=true,import_xid=NULL
    WHERE id=1 AND NOT initialized AND lease IS NULL AND import_xid=pg_current_xact_id() AND record_count=p_count;
  IF NOT FOUND THEN RAISE EXCEPTION 'bot import unavailable'; END IF;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA muvlk_bot_state FROM PUBLIC;
RESET ROLE;
GRANT USAGE ON SCHEMA muvlk_bot_state TO muvlk_bot_runtime,muvlk_bot_import;
GRANT EXECUTE ON FUNCTION muvlk_bot_state.claim(uuid),muvlk_bot_state.probe(uuid),
  muvlk_bot_state.read_page(uuid,text),muvlk_bot_state.put(uuid,text,bigint,text),
  muvlk_bot_state.release(uuid) TO muvlk_bot_runtime;
GRANT EXECUTE ON FUNCTION muvlk_bot_state.begin_import(),muvlk_bot_state.import_record(text,text),
  muvlk_bot_state.finish_import(integer) TO muvlk_bot_import;
COMMIT;
-- Operator supplies independent runtime/import passwords privately after approval.
-- Import role: NOLOGIN after successful offline import; never put it on Render.
-- Do not add this schema to PostgREST exposed schemas or Realtime publications.
