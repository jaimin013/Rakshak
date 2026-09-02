-- Invariants enforced by the database, not by convention.
--
-- Application code can be bypassed — by a script, by a future contributor, by a
-- direct psql session. These constraints cannot. If a change here would need to
-- be relaxed to make a feature work, the feature is wrong.

-- ---------------------------------------------------------------------------
-- Invariant 2: the object key IS the fingerprint.
--
-- `originals/<sha[0:2]>/<sha[2:4]>/<sha>`. Postgres itself now refuses a row
-- whose key does not derive from its hash, so a mismatched pair cannot exist
-- even if written by hand.
-- ---------------------------------------------------------------------------
ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_sha256_format"
  CHECK ("sha256" ~ '^[0-9a-f]{64}$');--> statement-breakpoint

ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_key_is_content_address"
  CHECK ("object_key" = 'originals/' || substr("sha256", 1, 2) || '/' || substr("sha256", 3, 2) || '/' || "sha256");--> statement-breakpoint

ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_version_no_positive"
  CHECK ("version_no" >= 1);--> statement-breakpoint

-- A revision without a stated reason is not a revision, it is an edit.
ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_reason_required_after_first"
  CHECK ("version_no" = 1 OR ("change_reason" IS NOT NULL AND length(btrim("change_reason")) > 0));--> statement-breakpoint

ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_parent_version_id_fkey"
  FOREIGN KEY ("parent_version_id") REFERENCES "document_versions"("id");--> statement-breakpoint

-- Circular with document_versions.document_id, so it is deferred: a document
-- and its first version are inserted inside one transaction.
ALTER TABLE "documents"
  ADD CONSTRAINT "documents_current_version_id_fkey"
  FOREIGN KEY ("current_version_id") REFERENCES "document_versions"("id")
  DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Clearance and classification share one 0..4 scale.
-- ---------------------------------------------------------------------------
ALTER TABLE "users"
  ADD CONSTRAINT "users_clearance_level_range"
  CHECK ("clearance_level" BETWEEN 0 AND 4);--> statement-breakpoint

-- Break-glass without a stated reason is just access.
ALTER TABLE "access_requests"
  ADD CONSTRAINT "access_requests_reason_required"
  CHECK (length(btrim("reason")) > 0);--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Bitemporality: the system cannot learn of an event before it happens.
-- ---------------------------------------------------------------------------
ALTER TABLE "custody_events"
  ADD CONSTRAINT "custody_events_bitemporal_order"
  CHECK ("recorded_at" >= "occurred_at");--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Invariant 1: originals are never mutated or deleted.
--
-- Applied to every table that records a fact about the past. Derived data
-- (document_text, document_chunks) and process state (outbox, deadlines,
-- documents.status) stay mutable — they are conclusions, not evidence.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION sakshya_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION
    'SAKSHYA invariant: % is append-only; % is not permitted. Record a new row instead.',
    TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint

CREATE TRIGGER "document_versions_append_only"
  BEFORE UPDATE OR DELETE ON "document_versions"
  FOR EACH ROW EXECUTE FUNCTION sakshya_append_only();--> statement-breakpoint

CREATE TRIGGER "audit_events_append_only"
  BEFORE UPDATE OR DELETE ON "audit_events"
  FOR EACH ROW EXECUTE FUNCTION sakshya_append_only();--> statement-breakpoint

CREATE TRIGGER "custody_events_append_only"
  BEFORE UPDATE OR DELETE ON "custody_events"
  FOR EACH ROW EXECUTE FUNCTION sakshya_append_only();--> statement-breakpoint

CREATE TRIGGER "merkle_checkpoints_append_only"
  BEFORE UPDATE OR DELETE ON "merkle_checkpoints"
  FOR EACH ROW EXECUTE FUNCTION sakshya_append_only();--> statement-breakpoint

-- Documents and cases are withdrawn or closed by status, never removed.
CREATE OR REPLACE FUNCTION sakshya_no_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION
    'SAKSHYA invariant: % rows are never deleted. Change status instead.',
    TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint

CREATE TRIGGER "documents_no_delete"
  BEFORE DELETE ON "documents"
  FOR EACH ROW EXECUTE FUNCTION sakshya_no_delete();--> statement-breakpoint

CREATE TRIGGER "cases_no_delete"
  BEFORE DELETE ON "cases"
  FOR EACH ROW EXECUTE FUNCTION sakshya_no_delete();--> statement-breakpoint

CREATE TRIGGER "case_members_no_delete"
  BEFORE DELETE ON "case_members"
  FOR EACH ROW EXECUTE FUNCTION sakshya_no_delete();

-- TRUNCATE does not fire row-level triggers, so an append-only table could
-- still be emptied in one statement. These statement-level triggers close that
-- door; `pnpm db:reset` drops the database rather than truncating it.
CREATE OR REPLACE FUNCTION sakshya_no_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION
    'SAKSHYA invariant: % cannot be truncated. Drop the database to reset a dev environment.',
    TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint

CREATE TRIGGER "document_versions_no_truncate"
  BEFORE TRUNCATE ON "document_versions"
  FOR EACH STATEMENT EXECUTE FUNCTION sakshya_no_truncate();--> statement-breakpoint

CREATE TRIGGER "audit_events_no_truncate"
  BEFORE TRUNCATE ON "audit_events"
  FOR EACH STATEMENT EXECUTE FUNCTION sakshya_no_truncate();--> statement-breakpoint

CREATE TRIGGER "custody_events_no_truncate"
  BEFORE TRUNCATE ON "custody_events"
  FOR EACH STATEMENT EXECUTE FUNCTION sakshya_no_truncate();--> statement-breakpoint

CREATE TRIGGER "merkle_checkpoints_no_truncate"
  BEFORE TRUNCATE ON "merkle_checkpoints"
  FOR EACH STATEMENT EXECUTE FUNCTION sakshya_no_truncate();
