ALTER TABLE "transaction" ADD COLUMN "split_group_id" uuid;--> statement-breakpoint
CREATE INDEX "transaction_split_group_idx" ON "transaction" USING btree ("household_id","split_group_id");