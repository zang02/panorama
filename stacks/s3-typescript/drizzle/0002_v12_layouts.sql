ALTER TABLE "buildings" ADD COLUMN "layout" text;--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "sections" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "section_floors" jsonb;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "section" integer;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "side" text;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "corner" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "facade" jsonb;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "plan" jsonb;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "depth" double precision;