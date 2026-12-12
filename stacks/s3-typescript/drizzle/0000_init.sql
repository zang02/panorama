CREATE TABLE "assets" (
	"id" text PRIMARY KEY NOT NULL,
	"complex_id" text NOT NULL,
	"kind" text NOT NULL,
	"filename" text NOT NULL,
	"path" text NOT NULL,
	"size" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit" (
	"id" text PRIMARY KEY NOT NULL,
	"seq" bigserial NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"user" text NOT NULL,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text,
	"complex_id" text
);
--> statement-breakpoint
CREATE TABLE "buildings" (
	"id" text PRIMARY KEY NOT NULL,
	"seq" bigserial NOT NULL,
	"complex_id" text NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"kind" text NOT NULL,
	"frame" text DEFAULT 'slab' NOT NULL,
	"material" text DEFAULT 'glass' NOT NULL,
	"color" integer,
	"floors" integer NOT NULL,
	"per_floor" integer NOT NULL,
	"x" double precision DEFAULT 0 NOT NULL,
	"z" double precision DEFAULT 0 NOT NULL,
	"rot" double precision DEFAULT 0 NOT NULL,
	"ptype" text,
	"model" text
);
--> statement-breakpoint
CREATE TABLE "complexes" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "env" (
	"id" text PRIMARY KEY NOT NULL,
	"seq" bigserial NOT NULL,
	"complex_id" text NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"x" double precision NOT NULL,
	"z" double precision NOT NULL,
	"rot" double precision DEFAULT 0 NOT NULL,
	"css" text,
	"custom_css" text
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" text PRIMARY KEY NOT NULL,
	"complex_id" text NOT NULL,
	"unit_id" text NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "units" (
	"id" text PRIMARY KEY NOT NULL,
	"seq" bigserial NOT NULL,
	"complex_id" text NOT NULL,
	"building_id" text NOT NULL,
	"category" text NOT NULL,
	"number" text NOT NULL,
	"floor" integer NOT NULL,
	"idx" integer NOT NULL,
	"rooms" integer DEFAULT 0 NOT NULL,
	"area" double precision NOT NULL,
	"price" double precision NOT NULL,
	"status" text DEFAULT 'free' NOT NULL,
	"view" text,
	"purpose" text,
	"mortgage_override" jsonb,
	"mortgage" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_complex_id_complexes_id_fk" FOREIGN KEY ("complex_id") REFERENCES "public"."complexes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_complex_id_complexes_id_fk" FOREIGN KEY ("complex_id") REFERENCES "public"."complexes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "env" ADD CONSTRAINT "env_complex_id_complexes_id_fk" FOREIGN KEY ("complex_id") REFERENCES "public"."complexes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_complex_id_complexes_id_fk" FOREIGN KEY ("complex_id") REFERENCES "public"."complexes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_complex_id_complexes_id_fk" FOREIGN KEY ("complex_id") REFERENCES "public"."complexes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_building_id_buildings_id_fk" FOREIGN KEY ("building_id") REFERENCES "public"."buildings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_complex_idx" ON "audit" USING btree ("complex_id");--> statement-breakpoint
CREATE INDEX "buildings_complex_idx" ON "buildings" USING btree ("complex_id");--> statement-breakpoint
CREATE INDEX "units_complex_idx" ON "units" USING btree ("complex_id","building_id","floor","idx");