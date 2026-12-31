-- Profiles, colours and handles from the client's "Product categories" page, for databases already seeded
-- (an empty database gets them from the seed; inserting here would stop the seed from running).
INSERT INTO "catalog_options" ("kind", "name", "sort")
SELECT v.kind::"catalog_kind", v.name, (SELECT max("sort") FROM "catalog_options" c WHERE c."kind" = v.kind::"catalog_kind") + v.n
FROM (VALUES
  ('frame_type', '25 MM Air Hinge (25 kg)', 1), ('frame_type', '25 MM Air Hinge (30 kg)', 2),
  ('frame_colour', 'Grey', 1), ('frame_colour', 'Brown', 2), ('frame_colour', 'Teal Green', 3)
) AS v(kind, name, n)
WHERE EXISTS (SELECT 1 FROM "catalog_options" c WHERE c."kind" = v.kind::"catalog_kind")
  AND NOT EXISTS (SELECT 1 FROM "catalog_options" c WHERE c."kind" = v.kind::"catalog_kind" AND lower(c."name") = lower(v.name));--> statement-breakpoint
UPDATE "catalog_options" SET "sort" = (SELECT max("sort") + 1 FROM "catalog_options" WHERE "kind" = 'frame_type') WHERE "kind" = 'frame_type' AND "name" = 'FTC';--> statement-breakpoint
UPDATE "catalog_options" SET "sort" = (SELECT max("sort") + 1 FROM "catalog_options" WHERE "kind" = 'frame_colour') WHERE "kind" = 'frame_colour' AND "name" = 'No Profile Only Glass';--> statement-breakpoint
INSERT INTO "catalog_options" ("kind", "name", "order_type_id", "sort")
SELECT 'handle_type', v.name, o."id", (SELECT coalesce(max("sort"), 0) FROM "catalog_options" h WHERE h."order_type_id" = o."id") + v.n
FROM "catalog_options" o CROSS JOIN (VALUES
  ('CNC Hockey 200MM', 1), ('CNC Horizontal Concealed', 2), ('CNC Vertical Concealed', 3), ('Bella 3000 MM', 4),
  ('Leather Butterfly', 5), ('Leather Rod', 6), ('Leather 7/L Type', 7), ('Leather Concealed', 8),
  ('Air Hinge L 200MM', 9), ('Air Hinge L 1200MM', 10)
) AS v(name, n)
WHERE o."kind" = 'order_type' AND o."family" = 'profile_shutter'
  AND NOT EXISTS (SELECT 1 FROM "catalog_options" h WHERE h."order_type_id" = o."id" AND lower(h."name") = lower(v.name));
