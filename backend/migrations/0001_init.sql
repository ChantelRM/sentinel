-- Sentinel schema. All data is administrative. No locations, no deployment data.

CREATE TABLE orgs (
  id text PRIMARY KEY, name text NOT NULL, type text NOT NULL, region text NOT NULL
);

CREATE TABLE users (
  id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id), name text NOT NULL,
  role text NOT NULL CHECK (role IN ('Supervisor','Armourer','Response Officer','Inspector')),
  unit text NOT NULL, initials text NOT NULL
);

CREATE SEQUENCE firearm_seq; CREATE SEQUENCE document_seq; CREATE SEQUENCE handover_seq;
CREATE SEQUENCE inspection_seq; CREATE SEQUENCE audit_seq;

CREATE TABLE firearms (
  id text PRIMARY KEY, org_id text NOT NULL REFERENCES orgs(id),
  make text NOT NULL, model text NOT NULL, serial text NOT NULL, calibre text NOT NULL, licence_ref text NOT NULL,
  status text NOT NULL CHECK (status IN ('Active','In armoury','Under inspection','Awaiting documentation','Withdrawn')),
  custodian_id text NOT NULL REFERENCES users(id),
  registered_at timestamptz NOT NULL, updated_at timestamptz NOT NULL, registered_by text NOT NULL REFERENCES users(id)
);
CREATE UNIQUE INDEX firearms_org_serial ON firearms (org_id, lower(serial));

CREATE TABLE documents (
  id text PRIMARY KEY, firearm_id text NOT NULL REFERENCES firearms(id),
  name text NOT NULL, kind text NOT NULL CHECK (kind IN ('Licence','Purchase record','Inspection report','Other')),
  size text NOT NULL, uploaded_by text NOT NULL REFERENCES users(id), uploaded_at timestamptz NOT NULL,
  expires_at timestamptz,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  last_verified_at timestamptz, last_verified_by text REFERENCES users(id),
  last_verified_result text CHECK (last_verified_result IN ('match','mismatch')),
  commit_state text NOT NULL DEFAULT 'not-submitted' CHECK (commit_state IN ('not-submitted','submitted','confirmed','failed')),
  commit_ref text, commit_at timestamptz, commit_error text
);

CREATE TABLE handovers (
  id text PRIMARY KEY, firearm_id text NOT NULL REFERENCES firearms(id),
  from_id text NOT NULL REFERENCES users(id), to_id text NOT NULL REFERENCES users(id), requested_by text NOT NULL REFERENCES users(id),
  reason text NOT NULL, requested_at timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('Draft','Requested','Awaiting acceptance','Accepted','Rejected','Cancelled','Failed')),
  responded_at timestamptz, responded_by text REFERENCES users(id), reject_reason text, fail_reason text
);
-- At most one open handover per firearm.
CREATE UNIQUE INDEX one_open_handover ON handovers (firearm_id) WHERE state = 'Awaiting acceptance';

CREATE TABLE inspections (
  id text PRIMARY KEY, firearm_id text NOT NULL REFERENCES firearms(id), inspector_id text NOT NULL REFERENCES users(id),
  at timestamptz NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('Satisfactory','Follow-up required','Failed','Pending')),
  notes text NOT NULL DEFAULT '', status text NOT NULL CHECK (status IN ('Completed','Incomplete')), next_due timestamptz
);
CREATE TABLE inspection_docs (
  inspection_id text NOT NULL REFERENCES inspections(id), doc_id text NOT NULL REFERENCES documents(id),
  PRIMARY KEY (inspection_id, doc_id)
);

-- Append-only audit history with a hash chain per organisation.
CREATE TABLE audit_events (
  seq bigint PRIMARY KEY, id text NOT NULL UNIQUE, org_id text NOT NULL REFERENCES orgs(id),
  at timestamptz NOT NULL, actor_id text NOT NULL REFERENCES users(id),
  action text NOT NULL, entity_type text NOT NULL, entity_id text NOT NULL, firearm_id text REFERENCES firearms(id),
  prev_state text, next_state text, detail text NOT NULL, tone text NOT NULL DEFAULT 'steel',
  prev_hash text NOT NULL, hash text NOT NULL
);
CREATE INDEX audit_org_at ON audit_events (org_id, at DESC);
CREATE INDEX audit_firearm ON audit_events (firearm_id);

CREATE FUNCTION audit_event_hash(prev text, e audit_events) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(concat_ws('|', prev, e.id, e.org_id,
    to_char(e.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), e.actor_id, e.action, e.entity_type,
    e.entity_id, coalesce(e.firearm_id, ''), coalesce(e.prev_state, ''), coalesce(e.next_state, ''), e.detail), 'UTF8')), 'hex')
$$;

CREATE FUNCTION audit_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prev text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('audit:' || NEW.org_id));
  NEW.seq := nextval('audit_seq');
  NEW.id := 'AUD-' || lpad(NEW.seq::text, 4, '0');
  SELECT hash INTO prev FROM audit_events WHERE org_id = NEW.org_id ORDER BY seq DESC LIMIT 1;
  NEW.prev_hash := coalesce(prev, 'GENESIS');
  NEW.hash := audit_event_hash(NEW.prev_hash, NEW);
  RETURN NEW;
END $$;
CREATE TRIGGER audit_before_insert BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION audit_before_insert();

CREATE FUNCTION audit_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_events is append-only'; END $$;
CREATE TRIGGER audit_no_update BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION audit_immutable();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON audit_events FOR EACH STATEMENT EXECUTE FUNCTION audit_immutable();
