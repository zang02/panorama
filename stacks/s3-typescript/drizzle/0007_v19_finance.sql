CREATE TABLE "finance_catalog" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "sales_stage" text DEFAULT 'ddu' NOT NULL;--> statement-breakpoint
ALTER TABLE "buildings" ADD COLUMN "handover" text;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "quotas" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "complexes" ADD COLUMN "finance" jsonb;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "finance" jsonb;
