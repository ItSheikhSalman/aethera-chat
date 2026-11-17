CREATE SCHEMA IF NOT EXISTS muvlk_state;
REVOKE ALL ON SCHEMA muvlk_state FROM PUBLIC;
CREATE TABLE IF NOT EXISTS muvlk_state.checkpoint (
  id integer PRIMARY KEY CHECK (id = 1),
  version integer NOT NULL CHECK (version = 1),
  source_digest text NOT NULL,
  restored_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS muvlk_state.records (
  name text PRIMARY KEY CHECK (name ~ '^[a-z][a-z0-9_]{0,40}$'),
  revision bigint NOT NULL CHECK (revision > 0),
  envelope jsonb NOT NULL CHECK (envelope->>'format' = 'muvlk-store-v1'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON muvlk_state.checkpoint, muvlk_state.records FROM PUBLIC;
