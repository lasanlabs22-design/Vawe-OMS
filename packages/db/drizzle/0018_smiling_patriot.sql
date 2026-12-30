ALTER TABLE "order_drafts" DROP CONSTRAINT "order_drafts_pkey";--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
CREATE INDEX "order_drafts_user_idx" ON "order_drafts" USING btree ("user_id");
