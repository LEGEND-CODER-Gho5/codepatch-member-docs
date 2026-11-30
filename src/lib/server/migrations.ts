/**
 * Ordered PostgreSQL migrations and the runner that applies them.
 *
 * - Embedded development database: applied automatically when the server first
 *   opens it.
 * - Any PostgreSQL database (Supabase, staging, production, local), in every
 *   environment: applied deliberately with `npm run db:migrate`; requests only
 *   check that the schema is current (see db.ts and DATABASE_AUTO_MIGRATE).
 * - `npm run db:print-sql` prints exactly what an empty database receives.
 *
 * Never edit a migration that has been applied to a shared or production
 * database; add a new one instead. This file must stay free of imports so the
 * command-line scripts can load it directly with Node.js.
 */

/**
 * Tables created by migration 1. Migrations 1 and 2 build their SQL from this
 * list, so it must never change: tables added by later migrations belong in
 * LATER_APP_TABLES, and every table is in ALL_APP_TABLES. Permission changes
 * are limited to this application's own tables.
 */
export const APP_TABLES = [
  "application_settings",
  "departments",
  "positions",
  "members",
  "member_credentials",
  "member_documentation",
  "contribution_entries",
  "volunteer_hours",
  "audit_logs",
  "notifications",
  "sessions",
  "login_attempts",
  "realtime_events",
  "schema_migrations",
] as const;

/** Tables added after migration 1. Each migration that adds one also revokes Supabase's API roles itself. */
export const LATER_APP_TABLES = [
  "member_departments", // migration 4
  "meetings", // migration 6
  "meeting_attendance", // migration 6
  "maintenance_status", // migration 8
  // migration 10: the member portal at /live
  "portal_announcements",
  "portal_openings",
  "portal_meetings",
  "portal_meeting_agenda",
  "portal_meeting_rsvps",
  "portal_meeting_attendance",
  "portal_meeting_hands",
  "portal_meeting_polls",
  "portal_meeting_votes",
  "portal_tasks",
  "portal_task_assignees",
  "portal_referrals",
  "portal_referral_events",
  "portal_rate_events",
  // migration 11: member messaging, resources, recognition, personal notifications
  "portal_messages",
  "portal_resources",
  "portal_kudos",
  "portal_notifications",
  // migration 13: member notes and chat inside a meeting
  "portal_meeting_posts",
] as const;

/** Every table this application creates, across all migrations. */
export const ALL_APP_TABLES: readonly string[] = [...APP_TABLES, ...LATER_APP_TABLES];

/** Sequences created by this application (member_number_seq and the bigserial columns). */
export const APP_SEQUENCES = [
  "member_number_seq",
  "audit_logs_id_seq",
  "notifications_id_seq",
  "login_attempts_id_seq",
  "realtime_events_id_seq",
] as const;

function sqlTextArray(items: readonly string[]): string {
  return `ARRAY[${items.map((item) => `'${item}'`).join(", ")}]`;
}

export type Migration = { version: number; name: string; sql: string };

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "initial_schema",
    sql: /* sql */ `
CREATE TABLE application_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  organization_name text NOT NULL DEFAULT 'Code Patch STEM',
  chapter_name text NOT NULL DEFAULT 'South Brunswick High School (SBHS)',
  admin_display_name text NOT NULL DEFAULT 'Chapter Administrator',
  default_documentation_period text NOT NULL DEFAULT '',
  site_password_hash text NOT NULL,
  site_password_version integer NOT NULL DEFAULT 1,
  site_password_changed_at timestamptz NOT NULL DEFAULT now(),
  admin_password_hash text NOT NULL,
  admin_password_version integer NOT NULL DEFAULT 1,
  admin_password_changed_at timestamptz NOT NULL DEFAULT now(),
  site_session_hours integer NOT NULL DEFAULT 12 CHECK (site_session_hours BETWEEN 1 AND 168),
  member_idle_minutes integer NOT NULL DEFAULT 60 CHECK (member_idle_minutes BETWEEN 5 AND 720),
  admin_idle_minutes integer NOT NULL DEFAULT 60 CHECK (admin_idle_minutes BETWEEN 5 AND 720),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX departments_name_unique ON departments (lower(name));

CREATE TABLE positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX positions_name_unique ON positions (lower(name));

CREATE SEQUENCE member_number_seq START WITH 1001;

CREATE TABLE members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_number integer NOT NULL UNIQUE DEFAULT nextval('member_number_seq'),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 120),
  department_id uuid NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  position_id uuid NOT NULL REFERENCES positions(id) ON DELETE RESTRICT,
  email text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  start_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deactivated_at timestamptz
);
ALTER SEQUENCE member_number_seq OWNED BY members.member_number;
CREATE INDEX members_department_idx ON members (department_id);
CREATE INDEX members_status_idx ON members (status);

CREATE TABLE member_credentials (
  member_id uuid PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  password_version integer NOT NULL DEFAULT 1,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE member_documentation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('member_documentation', 'volunteer_hours_record')),
  period text NOT NULL DEFAULT '',
  supervisor_name text NOT NULL DEFAULT '',
  supervisor_position text NOT NULL DEFAULT '',
  supervisor_signature text NOT NULL DEFAULT '',
  member_confirmation text NOT NULL DEFAULT '',
  date_submitted date,
  verification_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_edited_by_type text,
  last_edited_by_name text
);
CREATE INDEX member_documentation_member_idx ON member_documentation (member_id, document_type, created_at);

CREATE TABLE contribution_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES member_documentation(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  entry_date date,
  title text NOT NULL DEFAULT '',
  details text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contribution_entries_document_idx ON contribution_entries (document_id, created_at);
CREATE INDEX contribution_entries_member_idx ON contribution_entries (member_id);

CREATE TABLE volunteer_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES member_documentation(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  service_date date,
  description text NOT NULL DEFAULT '',
  hours numeric(7, 2) CHECK (hours IS NULL OR (hours >= 0 AND hours <= 1000)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX volunteer_hours_document_idx ON volunteer_hours (document_id, created_at);
CREATE INDEX volunteer_hours_member_idx ON volunteer_hours (member_id);

-- Audit records intentionally have no foreign keys so they survive deletion of
-- the member, document, or entry they describe. Names are snapshotted.
CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  last_occurred_at timestamptz NOT NULL DEFAULT now(),
  revision_count integer NOT NULL DEFAULT 1,
  actor_type text NOT NULL CHECK (actor_type IN ('member', 'admin', 'system')),
  actor_id text,
  actor_name text NOT NULL,
  member_id uuid,
  member_name text,
  department_id uuid,
  department_name text,
  action text NOT NULL,
  entity_type text NOT NULL,
  document_type text,
  document_id uuid,
  record_id text,
  summary text NOT NULL,
  previous_values jsonb,
  new_values jsonb
);
CREATE INDEX audit_logs_recent_idx ON audit_logs (last_occurred_at DESC, id DESC);
CREATE INDEX audit_logs_member_idx ON audit_logs (member_id);
CREATE INDEX audit_logs_document_idx ON audit_logs (document_id);
CREATE INDEX audit_logs_record_idx ON audit_logs (entity_type, record_id, id DESC);

-- Append-only protection. The only permitted update is extending a still-open
-- editing session (consecutive autosaves by the same actor within 10 minutes),
-- which may change new_values / last_occurred_at / revision_count only.
CREATE FUNCTION audit_logs_protect() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: records cannot be deleted';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.occurred_at IS DISTINCT FROM OLD.occurred_at
     OR NEW.actor_type IS DISTINCT FROM OLD.actor_type
     OR NEW.actor_id IS DISTINCT FROM OLD.actor_id
     OR NEW.actor_name IS DISTINCT FROM OLD.actor_name
     OR NEW.member_id IS DISTINCT FROM OLD.member_id
     OR NEW.member_name IS DISTINCT FROM OLD.member_name
     OR NEW.department_id IS DISTINCT FROM OLD.department_id
     OR NEW.department_name IS DISTINCT FROM OLD.department_name
     OR NEW.action IS DISTINCT FROM OLD.action
     OR NEW.entity_type IS DISTINCT FROM OLD.entity_type
     OR NEW.document_type IS DISTINCT FROM OLD.document_type
     OR NEW.document_id IS DISTINCT FROM OLD.document_id
     OR NEW.record_id IS DISTINCT FROM OLD.record_id
     OR NEW.summary IS DISTINCT FROM OLD.summary
     OR NEW.previous_values IS DISTINCT FROM OLD.previous_values THEN
    RAISE EXCEPTION 'audit_logs is append-only: recorded fields cannot be changed';
  END IF;
  IF OLD.action NOT IN ('created', 'edited') OR OLD.last_occurred_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'audit_logs record is sealed';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER audit_logs_protect_rows BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_protect();
CREATE TRIGGER audit_logs_protect_truncate BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_protect();

CREATE TABLE notifications (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  type text NOT NULL,
  audit_log_id bigint REFERENCES audit_logs(id),
  member_id uuid,
  member_name text,
  department_name text,
  actor_type text NOT NULL,
  actor_id text,
  actor_name text NOT NULL,
  description text NOT NULL,
  link text,
  read_at timestamptz
);
CREATE INDEX notifications_recent_idx ON notifications (updated_at DESC, id DESC);
CREATE INDEX notifications_unread_idx ON notifications (id) WHERE read_at IS NULL;
CREATE INDEX notifications_audit_idx ON notifications (audit_log_id);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('site', 'member', 'admin')),
  member_id uuid REFERENCES members(id) ON DELETE CASCADE,
  credential_version integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ip_address text,
  user_agent text,
  CHECK ((kind = 'member') = (member_id IS NOT NULL))
);
CREATE INDEX sessions_member_idx ON sessions (member_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

CREATE TABLE login_attempts (
  id bigserial PRIMARY KEY,
  scope text NOT NULL CHECK (scope IN ('site', 'member', 'admin')),
  target text NOT NULL,
  ip_address text NOT NULL,
  succeeded boolean NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_key_idx ON login_attempts (scope, target, attempted_at DESC);
CREATE INDEX login_attempts_ip_idx ON login_attempts (ip_address, attempted_at DESC);

CREATE TABLE realtime_events (
  id bigserial PRIMARY KEY,
  scope text NOT NULL CHECK (scope IN ('directory', 'member', 'admin')),
  member_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX realtime_events_created_idx ON realtime_events (created_at);

-- Row Level Security: every table is deny-by-default for any role that is not
-- the table owner. The application connects as the owner from the server only;
-- on Supabase this blocks the public anon/authenticated API roles entirely.
-- The REVOKE below is limited to this application's own tables and sequences,
-- so other objects in a shared database keep their permissions.
ALTER TABLE application_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_documentation ENABLE ROW LEVEL SECURITY;
ALTER TABLE contribution_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteer_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE realtime_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  role_name text;
  object_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      FOREACH object_name IN ARRAY ${sqlTextArray(APP_TABLES)} LOOP
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', object_name, role_name);
      END LOOP;
      FOREACH object_name IN ARRAY ${sqlTextArray(APP_SEQUENCES)} LOOP
        EXECUTE format('REVOKE ALL ON SEQUENCE %I FROM %I', object_name, role_name);
      END LOOP;
    END IF;
  END LOOP;
END;
$$;
`,
  },
  {
    version: 2,
    name: "revoke_api_role_privileges",
    sql: /* sql */ `
-- Supabase automatically grants new objects in the public schema to its Data
-- API roles (anon, authenticated, service_role). This application never uses
-- the Data API, so those roles need no access to its tables, sequences, or the
-- audit trigger function. Only this application's own objects are changed.
-- Where the roles do not exist (plain PostgreSQL or the embedded development
-- database) this migration changes nothing.
DO $$
DECLARE
  api_role text;
  object_name text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      FOREACH object_name IN ARRAY ${sqlTextArray(APP_TABLES)} LOOP
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', object_name, api_role);
      END LOOP;
      FOREACH object_name IN ARRAY ${sqlTextArray(APP_SEQUENCES)} LOOP
        EXECUTE format('REVOKE ALL ON SEQUENCE %I FROM %I', object_name, api_role);
      END LOOP;
      EXECUTE format('REVOKE ALL ON FUNCTION audit_logs_protect() FROM %I', api_role);
    END IF;
  END LOOP;

  -- PostgreSQL grants EXECUTE on new functions to PUBLIC, which every role
  -- inherits. Triggers still fire for all writers without that privilege.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')) THEN
    REVOKE ALL ON FUNCTION audit_logs_protect() FROM PUBLIC;
  END IF;
END;
$$;
`,
  },
  {
    version: 3,
    name: "cap_merged_audit_edits",
    sql: /* sql */ `
-- Merged audit edits (consecutive saves by the same actor folded into one
-- entry) get a hard limit of 30 minutes, measured from the entry's first save
-- (occurred_at, which can never change). After that the entry is sealed, and
-- the application records the next save as a new entry. Every existing rule is
-- unchanged: no deletes or truncation, recorded fields frozen, only created and
-- edited entries can be extended, and only within 15 minutes of their last
-- change. CREATE OR REPLACE keeps the function's owner, its privileges
-- (migration 2), and both triggers that use it.
CREATE OR REPLACE FUNCTION audit_logs_protect() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: records cannot be deleted';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.occurred_at IS DISTINCT FROM OLD.occurred_at
     OR NEW.actor_type IS DISTINCT FROM OLD.actor_type
     OR NEW.actor_id IS DISTINCT FROM OLD.actor_id
     OR NEW.actor_name IS DISTINCT FROM OLD.actor_name
     OR NEW.member_id IS DISTINCT FROM OLD.member_id
     OR NEW.member_name IS DISTINCT FROM OLD.member_name
     OR NEW.department_id IS DISTINCT FROM OLD.department_id
     OR NEW.department_name IS DISTINCT FROM OLD.department_name
     OR NEW.action IS DISTINCT FROM OLD.action
     OR NEW.entity_type IS DISTINCT FROM OLD.entity_type
     OR NEW.document_type IS DISTINCT FROM OLD.document_type
     OR NEW.document_id IS DISTINCT FROM OLD.document_id
     OR NEW.record_id IS DISTINCT FROM OLD.record_id
     OR NEW.summary IS DISTINCT FROM OLD.summary
     OR NEW.previous_values IS DISTINCT FROM OLD.previous_values THEN
    RAISE EXCEPTION 'audit_logs is append-only: recorded fields cannot be changed';
  END IF;
  IF OLD.action NOT IN ('created', 'edited') OR OLD.last_occurred_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'audit_logs record is sealed';
  END IF;
  IF OLD.occurred_at <= now() - interval '30 minutes' THEN
    RAISE EXCEPTION 'audit_logs record is sealed: merged edits are limited to 30 minutes from the first save';
  END IF;
  RETURN NEW;
END;
$$;
`,
  },
  {
    version: 4,
    name: "member_extra_departments",
    sql: /* sql */ `
-- A member can belong to other departments besides their main one
-- (members.department_id). The main department is still the one used for
-- volunteer-hour totals per department, Edit History, and notifications; the
-- application keeps the main department out of this list. Deleting a member
-- removes their rows here; a department cannot be deleted while it is listed
-- for any member. Existing members start with no other departments.
CREATE TABLE member_departments (
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  department_id uuid NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, department_id)
);
CREATE INDEX member_departments_department_idx ON member_departments (department_id);
ALTER TABLE member_departments ENABLE ROW LEVEL SECURITY;

-- As in migration 2: Supabase's Data API roles get no access to the new table.
-- Where the roles do not exist this block changes nothing.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE member_departments FROM %I', api_role);
    END IF;
  END LOOP;
END;
$$;
`,
  },
  {
    version: 5,
    name: "site_rules_acceptance",
    sql: /* sql */ `
-- After entering the shared website password, visitors read the portal guide
-- and the chapter's policies and procedures and must accept them before the
-- directory opens. site_rules holds the administrator's text ('' = the
-- built-in default); site_rules_version increases whenever it is saved, so
-- every open session has to accept the new version. Each site session records
-- the version its visitor accepted. Existing sessions start with none, so
-- visitors who are already signed in see the page once.
ALTER TABLE application_settings
  ADD COLUMN site_rules text NOT NULL DEFAULT '',
  ADD COLUMN site_rules_version integer NOT NULL DEFAULT 1,
  ADD COLUMN site_rules_updated_at timestamptz;
ALTER TABLE sessions ADD COLUMN rules_accepted_version integer;
`,
  },
  {
    version: 6,
    name: "meeting_attendance",
    sql: /* sql */ `
-- Attendance taken by the administrator. Submitting a meeting adds one row to
-- each present member's Volunteer Hours Record (volunteer_hours), so totals,
-- PDFs, and Edit History work as for any other entry. meeting_attendance keeps
-- who attended, the hours credited (the meeting's hours minus any deduction),
-- and the entry it created. Deleting a member removes their attendance;
-- deleting an entry by hand only unlinks it.
CREATE TABLE meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  meeting_date date NOT NULL,
  hours numeric(7, 2) NOT NULL CHECK (hours > 0 AND hours <= 24),
  recorded_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX meetings_date_idx ON meetings (meeting_date DESC, created_at DESC);

CREATE TABLE meeting_attendance (
  meeting_id uuid NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  hours numeric(7, 2) NOT NULL CHECK (hours >= 0 AND hours <= 24),
  volunteer_hours_id uuid REFERENCES volunteer_hours(id) ON DELETE SET NULL,
  PRIMARY KEY (meeting_id, member_id)
);
CREATE INDEX meeting_attendance_member_idx ON meeting_attendance (member_id);
CREATE INDEX meeting_attendance_entry_idx ON meeting_attendance (volunteer_hours_id);

ALTER TABLE meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_attendance ENABLE ROW LEVEL SECURITY;

-- As in migration 2: Supabase's Data API roles get no access to the new tables.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE meetings, meeting_attendance FROM %I', api_role);
    END IF;
  END LOOP;
END;
$$;
`,
  },
  {
    version: 7,
    name: "live_meeting_times",
    sql: /* sql */ `
-- Live attendance: a meeting can be in progress. Each member's check-in and
-- leaving times are recorded by the server, and their hours are the time in
-- between, added to their record when they leave or the meeting ends. Hours
-- stay empty until then. Meetings recorded with a fixed number of hours
-- (migration 6) are kept as ended meetings without times. Only one meeting can
-- be in progress at a time.
ALTER TABLE meetings
  ADD COLUMN status text NOT NULL DEFAULT 'ended' CHECK (status IN ('in_progress', 'ended')),
  ADD COLUMN started_at timestamptz,
  ADD COLUMN ended_at timestamptz,
  ALTER COLUMN hours DROP NOT NULL;
CREATE UNIQUE INDEX meetings_one_live_idx ON meetings ((true)) WHERE status = 'in_progress';
ALTER TABLE meeting_attendance
  ADD COLUMN checked_in_at timestamptz,
  ADD COLUMN left_at timestamptz,
  ALTER COLUMN hours DROP NOT NULL;
`,
  },
  {
    version: 8,
    name: "maintenance_status",
    sql: /* sql */ `
-- One row per background job (currently only the daily backup): when it last
-- ran, when it last succeeded, and why it last failed. The daily backup writes
-- here every night, which also counts as database activity.
CREATE TABLE maintenance_status (
  job text PRIMARY KEY CHECK (job IN ('daily_backup')),
  last_run_at timestamptz NOT NULL DEFAULT now(),
  last_success_at timestamptz,
  last_error text,
  last_backup_name text,
  last_backup_bytes bigint
);
ALTER TABLE maintenance_status ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE maintenance_status FROM %I', api_role);
    END IF;
  END LOOP;
END;
$$;
`,
  },
  {
    version: 9,
    name: "record_verification",
    sql: /* sql */ `
-- The administrator's sign-off on a record. Set by "Verify this record";
-- cleared when the administrator removes it or when the member changes the
-- record afterwards (it then needs verifying again).
ALTER TABLE member_documentation
  ADD COLUMN verified_at timestamptz,
  ADD COLUMN verified_by_name text;
`,
  },
  {
    version: 10,
    name: "member_portal",
    sql: /* sql */ `
-- The member portal (/live): tasks, announcements, meetings (with live rooms),
-- hiring openings, and member referrals. Members sign in with the same personal
-- password as the documentation pages; portal_role is set only by the
-- administrator (Admin → Member portal) and decides who may lead.
ALTER TABLE members
  ADD COLUMN portal_role text NOT NULL DEFAULT 'member' CHECK (portal_role IN ('member', 'lead'));

-- Realtime events gain a 'portal' scope (visible to signed-in members and the administrator).
DO $$
DECLARE
  existing text;
BEGIN
  FOR existing IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'realtime_events'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%scope%'
  LOOP
    EXECUTE format('ALTER TABLE realtime_events DROP CONSTRAINT %I', existing);
  END LOOP;
END;
$$;
ALTER TABLE realtime_events
  ADD CONSTRAINT realtime_events_scope_check CHECK (scope IN ('directory', 'member', 'admin', 'portal'));

CREATE TABLE portal_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 5000),
  pinned boolean NOT NULL DEFAULT false,
  author_id uuid REFERENCES members(id) ON DELETE SET NULL,
  author_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portal_announcements_recent_idx ON portal_announcements (pinned DESC, created_at DESC);

CREATE TABLE portal_openings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 3000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE INDEX portal_openings_status_idx ON portal_openings (status, created_at DESC);

CREATE TABLE portal_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  kind text NOT NULL DEFAULT 'meeting' CHECK (kind IN ('meeting', 'event', 'workshop', 'social')),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 3000),
  department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  location text NOT NULL DEFAULT '' CHECK (length(location) <= 200),
  join_url text NOT NULL DEFAULT '' CHECK (length(join_url) <= 500),
  starts_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 5 AND 720),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'ended', 'cancelled')),
  host_id uuid REFERENCES members(id) ON DELETE SET NULL,
  host_name text NOT NULL,
  created_by_name text NOT NULL,
  started_at timestamptz,
  ended_at timestamptz,
  current_agenda_id uuid,
  agenda_started_at timestamptz,
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 50000),
  notes_version integer NOT NULL DEFAULT 0,
  notes_updated_by text,
  summary text NOT NULL DEFAULT '' CHECK (length(summary) <= 5000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portal_meetings_starts_idx ON portal_meetings (starts_at DESC);
CREATE INDEX portal_meetings_status_idx ON portal_meetings (status);

CREATE TABLE portal_meeting_agenda (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES portal_meetings(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  minutes integer NOT NULL DEFAULT 5 CHECK (minutes BETWEEN 1 AND 240),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'current', 'done')),
  started_at timestamptz,
  done_at timestamptz
);
CREATE INDEX portal_meeting_agenda_meeting_idx ON portal_meeting_agenda (meeting_id, position);

CREATE TABLE portal_meeting_rsvps (
  meeting_id uuid NOT NULL REFERENCES portal_meetings(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  response text NOT NULL CHECK (response IN ('going', 'maybe', 'no')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (meeting_id, member_id)
);
CREATE INDEX portal_meeting_rsvps_member_idx ON portal_meeting_rsvps (member_id);

CREATE TABLE portal_meeting_attendance (
  meeting_id uuid NOT NULL REFERENCES portal_meetings(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  added_by_host boolean NOT NULL DEFAULT false,
  PRIMARY KEY (meeting_id, member_id)
);
CREATE INDEX portal_meeting_attendance_member_idx ON portal_meeting_attendance (member_id);

CREATE TABLE portal_meeting_hands (
  meeting_id uuid NOT NULL REFERENCES portal_meetings(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  topic text NOT NULL DEFAULT '' CHECK (length(topic) <= 140),
  raised_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (meeting_id, member_id)
);

CREATE TABLE portal_meeting_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES portal_meetings(id) ON DELETE CASCADE,
  question text NOT NULL CHECK (length(btrim(question)) BETWEEN 1 AND 200),
  options jsonb NOT NULL,
  anonymous boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portal_meeting_polls_meeting_idx ON portal_meeting_polls (meeting_id, created_at);

CREATE TABLE portal_meeting_votes (
  poll_id uuid NOT NULL REFERENCES portal_meeting_polls(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  option_index integer NOT NULL CHECK (option_index BETWEEN 0 AND 9),
  voted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, member_id)
);

CREATE TABLE portal_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
  due_date date,
  meeting_id uuid REFERENCES portal_meetings(id) ON DELETE SET NULL,
  created_by_id uuid REFERENCES members(id) ON DELETE SET NULL,
  created_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX portal_tasks_recent_idx ON portal_tasks (created_at DESC) WHERE archived_at IS NULL;
CREATE INDEX portal_tasks_meeting_idx ON portal_tasks (meeting_id);

CREATE TABLE portal_task_assignees (
  task_id uuid NOT NULL REFERENCES portal_tasks(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, member_id)
);
CREATE INDEX portal_task_assignees_member_idx ON portal_task_assignees (member_id, status);

CREATE TABLE portal_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid REFERENCES members(id) ON DELETE SET NULL,
  referrer_name text NOT NULL,
  opening_id uuid REFERENCES portal_openings(id) ON DELETE SET NULL,
  candidate_name text NOT NULL CHECK (length(btrim(candidate_name)) BETWEEN 1 AND 120),
  candidate_email text CHECK (candidate_email IS NULL OR length(candidate_email) <= 200),
  interest_department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  relationship text NOT NULL DEFAULT '' CHECK (length(relationship) <= 200),
  reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 2000),
  stage text NOT NULL DEFAULT 'referred'
    CHECK (stage IN ('referred', 'screening', 'interview', 'offer', 'hired', 'declined', 'withdrawn')),
  assigned_to_id uuid REFERENCES members(id) ON DELETE SET NULL,
  assigned_to_name text,
  interview_at timestamptz,
  checklist jsonb NOT NULL DEFAULT '{}'::jsonb,
  version integer NOT NULL DEFAULT 1,
  erased_at timestamptz,
  stage_changed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portal_referrals_stage_idx ON portal_referrals (stage, updated_at DESC);
CREATE INDEX portal_referrals_referrer_idx ON portal_referrals (referrer_id);

CREATE TABLE portal_referral_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_id uuid NOT NULL REFERENCES portal_referrals(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('created', 'stage', 'note', 'assigned', 'interview', 'checklist', 'erased')),
  actor_type text NOT NULL,
  actor_id text,
  actor_name text NOT NULL,
  from_stage text,
  to_stage text,
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 3000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portal_referral_events_referral_idx ON portal_referral_events (referral_id, created_at);

-- Per-person write throttle for portal actions (temporary; not part of backups).
CREATE TABLE portal_rate_events (
  actor_key text NOT NULL,
  bucket text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portal_rate_events_key_idx ON portal_rate_events (actor_key, bucket, created_at DESC);

ALTER TABLE portal_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_meeting_agenda ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_meeting_rsvps ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_meeting_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_meeting_hands ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_meeting_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_meeting_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_task_assignees ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_referral_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_rate_events ENABLE ROW LEVEL SECURITY;

-- As in migrations 2 and 6: Supabase's Data API roles get no access to the new tables.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE portal_announcements, portal_openings, portal_meetings, portal_meeting_agenda, portal_meeting_rsvps, portal_meeting_attendance, portal_meeting_hands, portal_meeting_polls, portal_meeting_votes, portal_tasks, portal_task_assignees, portal_referrals, portal_referral_events, portal_rate_events FROM %I',
        api_role
      );
    END IF;
  END LOOP;
END;
$$;
`,
  },
  {
    version: 11,
    name: "portal_messaging_resources_recognition",
    sql: /* sql */ `
-- Direct messages between members, a shared resource library, kudos, and a
-- personal notification inbox for the member portal (/live).
CREATE TABLE portal_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX portal_messages_pair_idx ON portal_messages (sender_id, recipient_id, created_at DESC);
CREATE INDEX portal_messages_inbox_idx ON portal_messages (recipient_id, read_at, created_at DESC);

CREATE TABLE portal_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  url text NOT NULL CHECK (length(url) BETWEEN 8 AND 500 AND url ~* '^https?://'),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
  category text NOT NULL DEFAULT 'link' CHECK (category IN ('document', 'link', 'video', 'tool', 'other')),
  department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  pinned boolean NOT NULL DEFAULT false,
  created_by_id uuid REFERENCES members(id) ON DELETE SET NULL,
  created_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portal_resources_recent_idx ON portal_resources (pinned DESC, created_at DESC);

CREATE TABLE portal_kudos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_id uuid REFERENCES members(id) ON DELETE SET NULL,
  from_name text NOT NULL,
  to_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portal_kudos_recent_idx ON portal_kudos (created_at DESC);
CREATE INDEX portal_kudos_to_idx ON portal_kudos (to_id, created_at DESC);

CREATE TABLE portal_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('message', 'kudos', 'announcement', 'meeting', 'task', 'resource')),
  title text NOT NULL CHECK (length(title) <= 200),
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 400),
  href text NOT NULL DEFAULT '/live' CHECK (href LIKE '/live%'),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX portal_notifications_member_idx ON portal_notifications (member_id, read_at, created_at DESC);

ALTER TABLE portal_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_kudos ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_notifications ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE portal_messages, portal_resources, portal_kudos, portal_notifications FROM %I',
        api_role
      );
    END IF;
  END LOOP;
END;
$$;
`,
  },
  {
    version: 12,
    name: "portal_president_and_interview_links",
    sql: /* sql */ `
-- Members and leads now have the same portal permissions. One member may be the
-- President (highest portal permissions); "lead" stays valid only for old rows.
ALTER TABLE members DROP CONSTRAINT IF EXISTS members_portal_role_check;
ALTER TABLE members ADD CONSTRAINT members_portal_role_check CHECK (portal_role IN ('member', 'lead', 'president'));
CREATE UNIQUE INDEX members_one_president_idx ON members ((true)) WHERE portal_role = 'president';

-- Interviews run on the platform. A shareable guest link lets a candidate join
-- without an account; the link itself is derived on the server from the version
-- below, so revoking is just bumping the version and clearing the expiry.
ALTER TABLE portal_referrals
  ADD COLUMN interview_open boolean NOT NULL DEFAULT false,
  ADD COLUMN guest_link_version integer NOT NULL DEFAULT 0,
  ADD COLUMN guest_link_expires_at timestamptz;
`,
  },
  {
    version: 13,
    name: "portal_meeting_notes_and_chat",
    sql: /* sql */ `
-- Notes and chat inside a meeting, written by any member who can see it.
CREATE TABLE portal_meeting_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES portal_meetings(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('note', 'chat')),
  member_id uuid REFERENCES members(id) ON DELETE SET NULL,
  member_name text NOT NULL,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portal_meeting_posts_idx ON portal_meeting_posts (meeting_id, created_at, id);
ALTER TABLE portal_meeting_posts ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE portal_meeting_posts FROM %I', api_role);
    END IF;
  END LOOP;
END;
$$;
`,
  },
];

/* ------------------------------------------------------------------------- */
/* Migration runner (shared by the application and scripts/db.mjs)            */
/* ------------------------------------------------------------------------- */

/** Transaction-scoped advisory lock so parallel server instances never migrate at once. */
export const MIGRATION_LOCK_ID = 727274001;

/**
 * How long a migration waits for any lock (the advisory lock above, or a lock
 * on a table another session is using) before giving up. Set with SET LOCAL,
 * so it ends with the migration's transaction.
 */
export const MIGRATION_LOCK_TIMEOUT = "5s";
const LOCK_TIMEOUT_SQL = `SET LOCAL lock_timeout = '${MIGRATION_LOCK_TIMEOUT}'`;

export const SCHEMA_MIGRATIONS_TABLE_SQL =
  "CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())";

export interface MigrationQueryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  exec(text: string): Promise<void>;
}

export interface MigrationDatabase extends MigrationQueryable {
  transaction<T>(fn: (tx: MigrationQueryable) => Promise<T>): Promise<T>;
}

export class DatabaseSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseSchemaError";
  }
}

/** A migration gave up waiting for a lock; its transaction was rolled back. */
export class MigrationLockTimeoutError extends Error {
  code = "55P03";
  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = "MigrationLockTimeoutError";
  }
}

/** Applied migration versions, or null when no migration has ever run. Read-only. */
export async function readAppliedVersions(db: MigrationQueryable): Promise<number[] | null> {
  const [state] = await db.query<{ present: boolean }>("SELECT to_regclass('schema_migrations') IS NOT NULL AS present");
  if (!state?.present) return null;
  const rows = await db.query<{ version: number }>("SELECT version FROM schema_migrations ORDER BY version");
  return rows.map((row) => Number(row.version));
}

export function findPendingMigrations(applied: readonly number[] | null): Migration[] {
  const done = new Set(applied ?? []);
  return MIGRATIONS.filter((migration) => !done.has(migration.version));
}

/**
 * Applies every pending migration in one transaction. PostgreSQL DDL is
 * transactional, so a failure leaves the database exactly as it was.
 * Waiting for a lock is limited to MIGRATION_LOCK_TIMEOUT, so a migration fails
 * fast (MigrationLockTimeoutError) instead of queueing behind another session.
 * Returns the versions applied by this call.
 */
export async function applyMigrations(db: MigrationDatabase, options: { advisoryLock: boolean }): Promise<number[]> {
  try {
    return await db.transaction(async (tx) => {
      await tx.exec(LOCK_TIMEOUT_SQL);
      if (options.advisoryLock) await tx.query(`SELECT pg_advisory_xact_lock(${MIGRATION_LOCK_ID})`);
      await tx.exec(SCHEMA_MIGRATIONS_TABLE_SQL);
      const rows = await tx.query<{ version: number }>("SELECT version FROM schema_migrations");
      const applied = new Set(rows.map((row) => Number(row.version)));
      const appliedNow: number[] = [];
      for (const migration of MIGRATIONS) {
        if (applied.has(migration.version)) continue;
        await tx.exec(migration.sql);
        await tx.query("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [migration.version, migration.name]);
        appliedNow.push(migration.version);
      }
      return appliedNow;
    });
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === "55P03") {
      throw new MigrationLockTimeoutError(
        `Migration stopped: it waited more than ${MIGRATION_LOCK_TIMEOUT} for a database lock (another migration may be ` +
          "running, or another session is holding a lock on one of the tables). Nothing was changed. Run it again once that work has finished.",
        error,
      );
    }
    throw error;
  }
}

/** Used when automatic migration is off: refuse to run against an outdated schema. */
export async function assertSchemaIsCurrent(db: MigrationQueryable): Promise<void> {
  const applied = await readAppliedVersions(db);
  const pending = findPendingMigrations(applied);
  if (pending.length === 0) return;
  const state =
    applied === null
      ? "The database has no application schema yet"
      : `The database schema is out of date (pending migration${pending.length === 1 ? "" : "s"}: ${pending
          .map((migration) => migration.version)
          .join(", ")})`;
  throw new DatabaseSchemaError(
    `${state}. Run \`npm run db:migrate\` against this database first (it needs --confirm-target for a database that is not ` +
      "on this machine), or set DATABASE_AUTO_MIGRATE=true to apply migrations automatically.",
  );
}

/**
 * The complete SQL that `npm run db:migrate` executes on an empty database, as
 * one transaction. Contains no data and no secrets. Intended for review, or to
 * run manually (for example in the Supabase SQL Editor) on an empty database.
 */
export function renderMigrationScript(): string {
  const lines = [
    "-- Code Patch STEM member documentation: complete database schema.",
    "-- Generated by `npm run db:print-sql`. This is exactly what `npm run db:migrate`",
    "-- runs against an EMPTY database, in a single transaction. It contains no data",
    "-- and no secrets. For a database that already has some migrations, use",
    "-- `npm run db:migrate`, which applies only the pending ones.",
    `-- Migrations: ${MIGRATIONS.map((migration) => `${migration.version} ${migration.name}`).join(", ")}`,
    "",
    "BEGIN;",
    "",
    `${LOCK_TIMEOUT_SQL};`,
    `SELECT pg_advisory_xact_lock(${MIGRATION_LOCK_ID});`,
    `${SCHEMA_MIGRATIONS_TABLE_SQL};`,
  ];
  for (const migration of MIGRATIONS) {
    lines.push(
      "",
      `-- ---------------------------------------------------------------------------`,
      `-- Migration ${migration.version}: ${migration.name}`,
      `-- ---------------------------------------------------------------------------`,
      migration.sql.trim(),
      "",
      `INSERT INTO schema_migrations (version, name) VALUES (${migration.version}, '${migration.name.replace(/'/g, "''")}');`,
    );
  }
  lines.push("", "COMMIT;", "");
  return lines.join("\n");
}
