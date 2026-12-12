ALTER TABLE "buildings" ADD COLUMN "w" double precision;--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "d" double precision;--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "ramp_side" text;--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "ramp_at" double precision;--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "finishes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "geometry" jsonb;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "spot_type" text;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "near_lift" jsonb;--> statement-breakpoint
ALTER TABLE "env" ADD COLUMN "w" double precision;--> statement-breakpoint
ALTER TABLE "env" ADD COLUMN "d" double precision;--> statement-breakpoint
ALTER TABLE "env" ADD COLUMN "floors" integer;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "finish" text;--> statement-breakpoint
UPDATE "buildings" SET "finishes" = '["rough","whitebox","turnkey"]'::jsonb WHERE "kind" = 'residential';
