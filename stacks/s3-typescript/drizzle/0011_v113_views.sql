ALTER TABLE "buildings" ADD COLUMN "views" jsonb DEFAULT '[]'::jsonb NOT NULL;
