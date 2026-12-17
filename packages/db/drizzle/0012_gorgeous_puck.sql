CREATE TABLE "order_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid,
	"jpeg" text NOT NULL,
	"bytes" integer NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "toughened" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "has_lock" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "hinge_position" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "profile_hinge" boolean;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "hinge_from" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "hinge_measure" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "divider_from" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "divider_measure" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "size_confirmed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "glass_procurement" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "sections" jsonb;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "measurement_file_id" uuid;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "design_file_id" uuid;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "glass_file_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "measured_by" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "site_visit_date" date;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "glass_procured_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "glass_procured_by" uuid;--> statement-breakpoint
ALTER TABLE "order_files" ADD CONSTRAINT "order_files_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_files" ADD CONSTRAINT "order_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_files_order_idx" ON "order_files" USING btree ("order_id");--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_measurement_file_id_order_files_id_fk" FOREIGN KEY ("measurement_file_id") REFERENCES "public"."order_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_design_file_id_order_files_id_fk" FOREIGN KEY ("design_file_id") REFERENCES "public"."order_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_glass_file_id_order_files_id_fk" FOREIGN KEY ("glass_file_id") REFERENCES "public"."order_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_glass_procured_by_users_id_fk" FOREIGN KEY ("glass_procured_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Decorative glass from the client's shutter notes, for databases already seeded (an empty database
-- gets them from the seed; inserting here would stop the seed from running).
INSERT INTO "catalog_options" ("kind", "name", "glass_group", "sort")
SELECT 'glass_type', v.name, 'fluted', (SELECT coalesce(max("sort"), 0) FROM "catalog_options" WHERE "kind" = 'glass_type') + v.n
FROM (VALUES ('Etched Design', 1), ('Pattern Glass', 2)) AS v(name, n)
WHERE EXISTS (SELECT 1 FROM "catalog_options" WHERE "kind" = 'glass_type')
  AND NOT EXISTS (SELECT 1 FROM "catalog_options" c WHERE c."kind" = 'glass_type' AND lower(c."name") = lower(v.name));--> statement-breakpoint
UPDATE "catalog_options" SET "sort" = (SELECT max("sort") + 1 FROM "catalog_options" WHERE "kind" = 'glass_type') WHERE "kind" = 'glass_type' AND "name" = 'No Glass';--> statement-breakpoint
INSERT INTO "inventory_variants" ("item_id", "colour")
SELECT i."id", v.name FROM "inventory_items" i CROSS JOIN (VALUES ('Etched Design'), ('Pattern Glass')) AS v(name)
WHERE i."name" = 'Glass'
ON CONFLICT DO NOTHING;