CREATE TABLE "render_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"seq" bigserial NOT NULL,
	"complex_id" text NOT NULL,
	"kind" text NOT NULL,
	"quality" text DEFAULT 'preview' NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"progress" double precision DEFAULT 0 NOT NULL,
	"geometry_hash" text NOT NULL,
	"error" text,
	"remote_id" text,
	"snapshot" jsonb,
	"base_url" text NOT NULL,
	"manifest_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "job_id" text;--> statement-breakpoint
ALTER TABLE "env" ADD COLUMN "model" text;--> statement-breakpoint
CREATE INDEX "render_jobs_complex_idx" ON "render_jobs" USING btree ("complex_id","created_at");--> statement-breakpoint
CREATE INDEX "render_jobs_state_idx" ON "render_jobs" USING btree ("state");--> statement-breakpoint
CREATE INDEX "assets_job_idx" ON "assets" USING btree ("job_id");