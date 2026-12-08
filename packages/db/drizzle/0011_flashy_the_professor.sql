ALTER TABLE "users" ADD COLUMN "order_widgets" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "urgent" boolean DEFAULT false NOT NULL;