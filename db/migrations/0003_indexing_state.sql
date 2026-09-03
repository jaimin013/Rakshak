CREATE TYPE "public"."indexing_status" AS ENUM('PENDING', 'EXTRACTED', 'INDEXED', 'NO_TEXT_LAYER', 'UNREADABLE');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "document_indexing" (
	"version_id" uuid PRIMARY KEY NOT NULL,
	"status" "indexing_status" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"engine" text,
	"page_count" integer DEFAULT 0 NOT NULL,
	"chunk_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "document_indexing" ADD CONSTRAINT "document_indexing_version_id_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."document_versions"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_indexing_status_idx" ON "document_indexing" USING btree ("status","updated_at");