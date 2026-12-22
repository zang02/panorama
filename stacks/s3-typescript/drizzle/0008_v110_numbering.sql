ALTER TABLE "units" ADD COLUMN "no" integer;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "np_no" integer;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "label" text;--> statement-breakpoint
CREATE INDEX "units_no_idx" ON "units" USING btree ("complex_id","category","no");
