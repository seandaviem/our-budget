ALTER TABLE "payment_method" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "payment_method" AS p SET "sort_order" = r.n FROM (SELECT "id", (row_number() OVER (PARTITION BY "household_id" ORDER BY lower("name")) - 1)::int AS n FROM "payment_method") AS r WHERE p."id" = r."id";
