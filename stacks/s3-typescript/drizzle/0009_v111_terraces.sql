ALTER TABLE "buildings" ADD COLUMN "terraces" jsonb DEFAULT '[]'::jsonb NOT NULL;
