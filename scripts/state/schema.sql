-- Run with a dedicated migration owner, never with the application's login.
-- Intentionally not IF NOT EXISTS: an unexpected existing target must stop import.
CREATE SCHEMA muvlk_state;
REVOKE ALL ON SCHEMA muvlk_state FROM PUBLIC;
CREATE TABLE muvlk_state.checkpoint (
  id integer PRIMARY KEY CHECK (id = 1),
  version integer NOT NULL CHECK (version = 1),
  source_digest text NOT NULL,
  restored_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE muvlk_state.records (
  name text PRIMARY KEY CHECK (name ~ '^[a-z][a-z0-9_]{0,40}$'),
  revision bigint NOT NULL CHECK (revision > 0),
  envelope jsonb NOT NULL CHECK (envelope->>'format' = 'muvlk-store-v1'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON ALL TABLES IN SCHEMA muvlk_state FROM PUBLIC;
