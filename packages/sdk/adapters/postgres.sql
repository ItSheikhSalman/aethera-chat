-- Run using a migration role. The application role needs only SELECT/INSERT/UPDATE/DELETE.
CREATE TABLE IF NOT EXISTS muvlk_history_conversations (
  app_id varchar(64) NOT NULL, conversation_id varchar(64) NOT NULL,
  next_seq bigint NOT NULL DEFAULT 0 CHECK (next_seq >= 0 AND next_seq < 9007199254740991),
  record_count bigint NOT NULL DEFAULT 0 CHECK (record_count >= 0),
  record_bytes bigint NOT NULL DEFAULT 0 CHECK (record_bytes >= 0),
  PRIMARY KEY (app_id, conversation_id)
);
CREATE TABLE IF NOT EXISTS muvlk_history_streams (
  app_id varchar(64) NOT NULL, conversation_id varchar(64) NOT NULL,
  account_id varchar(64) NOT NULL, device_id varchar(64) NOT NULL,
  deleted_before bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (app_id, conversation_id, account_id, device_id),
  FOREIGN KEY (app_id, conversation_id) REFERENCES muvlk_history_conversations(app_id, conversation_id)
);
CREATE TABLE IF NOT EXISTS muvlk_history_records (
  record_key char(64) PRIMARY KEY, app_id varchar(64) NOT NULL,
  conversation_id varchar(64) NOT NULL, account_id varchar(64) NOT NULL,
  device_id varchar(64) NOT NULL, sequence bigint NOT NULL,
  expires_at bigint NOT NULL, byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 65536),
  digest char(64) NOT NULL, envelope jsonb NOT NULL CHECK (jsonb_typeof(envelope) = 'object'),
  UNIQUE (app_id, conversation_id, sequence),
  FOREIGN KEY (app_id, conversation_id) REFERENCES muvlk_history_conversations(app_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS muvlk_history_recipient_page ON muvlk_history_records
  (app_id, conversation_id, account_id, device_id, sequence);
CREATE INDEX IF NOT EXISTS muvlk_history_retention ON muvlk_history_records
  (app_id, conversation_id, expires_at);
