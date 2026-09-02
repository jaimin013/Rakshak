-- SAKSHYA initial schema.
--
-- pgcrypto  gen_random_uuid() for primary keys
-- vector    pgvector, 1024-dim bge-m3 embeddings + HNSW index
-- pg_trgm   fuzzy name matching in the lexical half of hybrid search
CREATE EXTENSION IF NOT EXISTS "pgcrypto";--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS "vector";--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS "pg_trgm";--> statement-breakpoint
CREATE TYPE "public"."access_request_status" AS ENUM('PENDING', 'GRANTED', 'DENIED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."audit_action" AS ENUM('LOGIN', 'LOGOUT', 'CASE_CREATE', 'CASE_UPDATE', 'CASE_MEMBER_ADD', 'CASE_MEMBER_REMOVE', 'DOCUMENT_UPLOAD', 'DOCUMENT_VERSION_CREATE', 'VIEW', 'DOWNLOAD', 'SEARCH', 'ASK', 'VERIFY', 'ACCESS_DENIED', 'BREAK_GLASS_REQUEST', 'BREAK_GLASS_GRANT', 'BREAK_GLASS_EXPIRE', 'CHECKPOINT_SIGNED', 'DEADLINE_TRANSITION');--> statement-breakpoint
CREATE TYPE "public"."case_status" AS ENUM('OPEN', 'UNDER_INVESTIGATION', 'AWAITING_FORENSICS', 'CHARGE_SHEET_FILED', 'IN_TRIAL', 'CLOSED');--> statement-breakpoint
CREATE TYPE "public"."classification" AS ENUM('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED', 'PROTECTED_WITNESS');--> statement-breakpoint
CREATE TYPE "public"."custody_event_type" AS ENUM('REGISTERED', 'VERSION_CREATED', 'TRANSFERRED', 'EXAMINED', 'SEALED', 'RELEASED_TO_COURT', 'TAMPER_DRILL');--> statement-breakpoint
CREATE TYPE "public"."deadline_status" AS ENUM('PENDING', 'DUE_SOON', 'BREACHED', 'SATISFIED');--> statement-breakpoint
CREATE TYPE "public"."doc_type" AS ENUM('FIR', 'INVESTIGATION_RECORD', 'WITNESS_STATEMENT', 'CHARGE_SHEET', 'FORENSIC_REPORT', 'COURT_FILING', 'EVIDENCE_RECORD', 'LEGAL_NOTICE', 'JUDGMENT');--> statement-breakpoint
CREATE TYPE "public"."document_status" AS ENUM('INGESTING', 'ACTIVE', 'SUPERSEDED', 'WITHDRAWN');--> statement-breakpoint
CREATE TYPE "public"."org_type" AS ENUM('POLICE', 'FSL', 'PROSECUTION', 'COURT');--> statement-breakpoint
CREATE TYPE "public"."resource_type" AS ENUM('CASE', 'DOCUMENT', 'DOCUMENT_VERSION', 'USER', 'SYSTEM');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "access_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"resource_type" "resource_type" NOT NULL,
	"resource_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" "access_request_status" DEFAULT 'PENDING' NOT NULL,
	"granted_by" uuid,
	"granted_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_events" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"actor_id" uuid,
	"action" "audit_action" NOT NULL,
	"resource_type" "resource_type" NOT NULL,
	"resource_id" uuid,
	"case_id" uuid,
	"ip" text,
	"user_agent" text,
	"reason" text,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"leaf_hash" text NOT NULL,
	"outbox_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "authz_tuples" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject" text NOT NULL,
	"relation" text NOT NULL,
	"object" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "case_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"unassigned_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_number" text NOT NULL,
	"fir_id" text NOT NULL,
	"title" text NOT NULL,
	"police_station" text NOT NULL,
	"jurisdiction" text NOT NULL,
	"offence_sections" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"max_punishment_years" integer DEFAULT 0 NOT NULL,
	"status" "case_status" DEFAULT 'OPEN' NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "custody_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"document_id" uuid,
	"version_id" uuid,
	"event_type" "custody_event_type" NOT NULL,
	"from_user" uuid,
	"to_user" uuid,
	"from_org" uuid,
	"to_org" uuid,
	"occurred_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "document_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_id" uuid NOT NULL,
	"page_no" integer NOT NULL,
	"chunk_no" integer NOT NULL,
	"content" text NOT NULL,
	"embedding" vector(1024),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "document_text" (
	"version_id" uuid NOT NULL,
	"page_no" integer NOT NULL,
	"content" text NOT NULL,
	"lang" text DEFAULT 'unknown' NOT NULL,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', "document_text"."content")) STORED,
	CONSTRAINT "document_text_version_id_page_no_pk" PRIMARY KEY("version_id","page_no")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "document_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"parent_version_id" uuid,
	"object_key" text NOT NULL,
	"sha256" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"change_reason" text,
	"is_original" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"doc_type" "doc_type" NOT NULL,
	"title" text NOT NULL,
	"classification" "classification" DEFAULT 'INTERNAL' NOT NULL,
	"status" "document_status" DEFAULT 'INGESTING' NOT NULL,
	"current_version_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "merkle_checkpoints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tree_size" integer NOT NULL,
	"root_hash" text NOT NULL,
	"signed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"signature" text NOT NULL,
	"key_id" text NOT NULL,
	"algorithm" text DEFAULT 'RSASSA-PKCS1-v1_5/SHA-256' NOT NULL,
	"anchor_ref" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"type" "org_type" NOT NULL,
	"jurisdiction" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"topic" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "statutory_deadlines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"rule_code" text NOT NULL,
	"description" text NOT NULL,
	"basis_section" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"satisfied_at" timestamp with time zone,
	"satisfied_by" uuid,
	"status" "deadline_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"org_id" uuid NOT NULL,
	"rank" text NOT NULL,
	"clearance_level" integer DEFAULT 0 NOT NULL,
	"password_hash" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_outbox_id_outbox_id_fk" FOREIGN KEY ("outbox_id") REFERENCES "public"."outbox"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "case_members" ADD CONSTRAINT "case_members_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "case_members" ADD CONSTRAINT "case_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cases" ADD CONSTRAINT "cases_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_version_id_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."document_versions"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_from_user_users_id_fk" FOREIGN KEY ("from_user") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_to_user_users_id_fk" FOREIGN KEY ("to_user") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_from_org_organizations_id_fk" FOREIGN KEY ("from_org") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_to_org_organizations_id_fk" FOREIGN KEY ("to_org") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_version_id_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."document_versions"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "document_text" ADD CONSTRAINT "document_text_version_id_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."document_versions"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "documents" ADD CONSTRAINT "documents_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "documents" ADD CONSTRAINT "documents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "statutory_deadlines" ADD CONSTRAINT "statutory_deadlines_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "statutory_deadlines" ADD CONSTRAINT "statutory_deadlines_satisfied_by_documents_id_fk" FOREIGN KEY ("satisfied_by") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "users" ADD CONSTRAINT "users_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "access_requests_active_idx" ON "access_requests" USING btree ("user_id","resource_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_events_actor_idx" ON "audit_events" USING btree ("actor_id","occurred_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_events_case_idx" ON "audit_events" USING btree ("case_id","occurred_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_events_resource_idx" ON "audit_events" USING btree ("resource_type","resource_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_events_action_idx" ON "audit_events" USING btree ("action");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "authz_tuples_key" ON "authz_tuples" USING btree ("subject","relation","object");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "authz_tuples_object_idx" ON "authz_tuples" USING btree ("object","relation");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "case_members_lookup_idx" ON "case_members" USING btree ("user_id","case_id","unassigned_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "case_members_case_idx" ON "case_members" USING btree ("case_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "cases_fir_id_key" ON "cases" USING btree ("fir_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "cases_case_number_key" ON "cases" USING btree ("case_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cases_status_idx" ON "cases" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "custody_events_document_idx" ON "custody_events" USING btree ("document_id","occurred_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "custody_events_case_idx" ON "custody_events" USING btree ("case_id","occurred_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_chunks_version_idx" ON "document_chunks" USING btree ("version_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "document_chunks_key" ON "document_chunks" USING btree ("version_id","page_no","chunk_no");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_chunks_embedding_idx" ON "document_chunks" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_text_tsv_idx" ON "document_text" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_text_trgm_idx" ON "document_text" USING gin ("content" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "document_versions_doc_no_key" ON "document_versions" USING btree ("document_id","version_no");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_versions_sha_idx" ON "document_versions" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_versions_object_key_idx" ON "document_versions" USING btree ("object_key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_versions_parent_idx" ON "document_versions" USING btree ("parent_version_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documents_case_idx" ON "documents" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documents_classification_idx" ON "documents" USING btree ("classification");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "merkle_checkpoints_tree_size_key" ON "merkle_checkpoints" USING btree ("tree_size");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "outbox_unpublished_idx" ON "outbox" USING btree ("published_at","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "statutory_deadlines_case_rule_key" ON "statutory_deadlines" USING btree ("case_id","rule_code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "statutory_deadlines_due_idx" ON "statutory_deadlines" USING btree ("status","due_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_org_idx" ON "users" USING btree ("org_id");