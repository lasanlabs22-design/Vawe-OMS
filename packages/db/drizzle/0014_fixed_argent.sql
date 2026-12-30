CREATE TYPE "public"."measurer_type" AS ENUM('vendor', 'vawe');--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "measured_by_type" "measurer_type";