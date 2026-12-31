import { eq, sql } from "drizzle-orm";
import type { GlassGroup, InventoryCategory, InventoryUnit, OrderFamily } from "@vawe/shared";
import type { Db } from "./index";
import { userPermissions, users } from "./schema";
import { appSettings, catalogOptions, inventoryItems, inventoryVariants, vendors } from "./schema-business";

// Reference data every installation starts with, applied once on an empty database (API start-up).
// Product and option names only: vendors, contacts and prices come from the client's workbook through
// `pnpm import:workbook`, so no client data lives in this repository.

// ---------- Catalogue: the DWG workbook's Mapping sheet ----------

// From the client's "Product categories" page (31 Dec 2026); migration 0020 adds these, the air hinge
// profiles and the leather colours to existing databases.
const PROFILE_HANDLES = [
  "CNC Hockey 200MM",
  "CNC Horizontal Concealed",
  "CNC Vertical Concealed",
  "Bella 3000 MM",
  "Leather Butterfly",
  "Leather Rod",
  "Leather 7/L Type",
  "Leather Concealed",
  "Air Hinge L 200MM",
  "Air Hinge L 1200MM",
];

const ORDER_TYPES: { name: string; family: OrderFamily; handles: string[] }[] = [
  {
    name: "Profile Shutter",
    family: "profile_shutter",
    handles: ["G Handle", "I Handle", "CNC Handle 200MM", "CNC Handle 1200MM", "No Handle", "Bella 200 MM", "Bella 1200 MM", "CNC D Handle", ...PROFILE_HANDLES],
  },
  { name: "FTC Sliding", family: "sliding", handles: ["C Handle", "H Handle", "I Handle", "T Handle"] },
  { name: "Synchro Sliding (2 F + 2 S)", family: "sliding", handles: ["1 Handle", "2 Handle"] },
  { name: "Synchro Sliding (2 S)", family: "sliding", handles: ["1 Handle", "2 Handle"] },
  { name: "Ghost Sliding", family: "sliding", handles: ["1 Handle", "2 Handle"] },
  ...[1, 2, 3, 4, 5].map((n) => ({ name: `Telescopic Sliding (1 F + ${n} S)`, family: "sliding" as const, handles: ["1 Handle", "2 Handle"] })),
];

const FRAME_TYPES = ["45 MM", "20 MM", "20 MM CNC", "50 MM Bella", "55 MM Leather", "25 MM Air Hinge (25 kg)", "25 MM Air Hinge (30 kg)", "FTC"];
const FRAME_COLOURS = ["Black", "Brush Gold", "Rose Gold", "Gold", "Champion", "CP Brush", "Electro Champagne", "Aluminum", "Grey", "Brown", "Teal Green", "No Profile Only Glass"];
const GLASS_TYPES: [string, GlassGroup][] = [
  ["Black Tinted", "regular"],
  ["Brown Tinted", "regular"],
  ["Clear Glass", "regular"],
  ["Frosted", "regular"],
  ["Black Fluted", "fluted"],
  ["Brown Fluted", "fluted"],
  ["Clear Fluted", "fluted"],
  ["Clear Mirror", "fluted"],
  ["Brown Mirror", "fluted"],
  ["Line Fluted", "fluted"],
  ["Grey Mirror", "fluted"],
  ["Lacquered Glass", "lacquered"],
  ["Digital Print", "digital_print"],
  ["Laminate Insertion", "laminate_insertion"],
  ["Cane Glass", "cane"],
  ["Laminate Glass", "laminate_glass"],
  // Decorative glass from the client's shutter notes (Dec 2026); migration 0012 adds them to existing databases.
  ["Etched Design", "fluted"],
  ["Pattern Glass", "fluted"],
  ["No Glass", "none"],
];
const HANDLE_POSITIONS = ["Right", "Left", "Top", "Bottom", "Only Bottom Right", "Only Bottom Left"];
const DIVIDERS = [
  "No Divider",
  "Top Only",
  "Bottom Only",
  "Top and Bottom",
  "Single Center Line",
  "Double Center Line",
  "Single Check - 2 Row",
  "Single Check - 3 Row",
  "Single Check - 4 Row",
  "Double Check - 2 Row",
  "Double Check - 3 Row",
  "Double Check - 4 Row",
  "Triple Check - 2 Row",
  "Triple Check - 3 Row",
  "Triple Check - 4 Row",
];

// ---------- Inventory: the client's IMS list (as in their typed requirements PDF) ----------
// Existing databases were brought in line by migration 0003; keep the two in step.

type Stock = { name: string; category: InventoryCategory; unit: InventoryUnit; colours?: number; variants?: string[] };

const INVENTORY: Stock[] = [
  // Profiles & frames
  { name: "45mm frame", category: "profile", unit: "bar", colours: 9 },
  { name: "20mm frame", category: "profile", unit: "bar", colours: 5 },
  { name: "20mm CNC frame", category: "profile", unit: "bar", colours: 3 },
  { name: "16×45 frame", category: "profile", unit: "bar", colours: 3 },
  { name: "25mm air hinge profile", category: "profile", unit: "bar", colours: 3 },
  { name: "21mm pin hinge profile", category: "profile", unit: "bar", colours: 3 },
  { name: "55mm pasting profile (single slot)", category: "profile", unit: "bar", colours: 3 },
  { name: "55mm pasting profile (double slot)", category: "profile", unit: "bar", colours: 3 },
  { name: "55mm leather profile", category: "profile", unit: "bar", colours: 3 },
  { name: "55mm leather T&B", category: "profile", unit: "bar", colours: 3 },
  { name: "20mm dividers", category: "profile", unit: "bar", colours: 5 },
  // Handles
  { name: "45mm I handle", category: "handle", unit: "bar", colours: 9 },
  { name: "68mm G handle", category: "handle", unit: "bar", colours: 9 },
  { name: "20mm I handle", category: "handle", unit: "bar", colours: 5 },
  { name: "20mm CNC L handle", category: "handle", unit: "bar", colours: 3 },
  { name: "20mm CNC high handle", category: "handle", unit: "bar", colours: 3 },
  { name: "20mm CNC D-type handle", category: "handle", unit: "bar", colours: 3 },
  { name: "20mm vertical handle", category: "handle", unit: "bar", colours: 3 },
  { name: "20mm horizontal handle", category: "handle", unit: "bar", colours: 3 },
  { name: "C handle", category: "handle", unit: "bar", colours: 5 },
  { name: "H handle", category: "handle", unit: "bar", colours: 5 },
  { name: "T handle", category: "handle", unit: "bar", colours: 5 },
  { name: "Leather handle", category: "handle", unit: "piece" },
  // Sliding door parts
  { name: "Sliding door 2-door kit", category: "sliding", unit: "set", colours: 3 },
  { name: "Sliding door 3-door kit", category: "sliding", unit: "set", colours: 3 },
  { name: "Sliding door 4-door kit", category: "sliding", unit: "set", colours: 3 },
  { name: "Sliding door track (top & bottom)", category: "sliding", unit: "bar", colours: 5 },
  { name: "Sliding door dividers", category: "sliding", unit: "bar", colours: 5 },
  { name: "Sliding door locks", category: "sliding", unit: "piece", colours: 5 },
  { name: "Sliding door weather strip", category: "sliding", unit: "roll", colours: 3 },
  { name: "Sliding door gasket", category: "sliding", unit: "roll" },
  // Kits
  { name: "Synchro kit", category: "kit", unit: "set" },
  { name: "Telescopic kit", category: "kit", unit: "set", variants: ["T+1", "T+2", "T+3", "T+4"] },
  { name: "Slide-cum-fold kit", category: "kit", unit: "set", variants: ["S+1", "S+2", "S+3", "S+4", "S+5"] },
  { name: "Bi-fold pooja", category: "kit", unit: "set", colours: 3 },
  // Hardware
  { name: "Screws", category: "hardware", unit: "box", colours: 9 },
  { name: "20mm profile hinges", category: "hardware", unit: "piece", colours: 3 },
  { name: "Profile door locks", category: "hardware", unit: "piece", colours: 3 },
  { name: "Air hinge", category: "hardware", unit: "piece" },
  { name: "Pin hinge", category: "hardware", unit: "piece" },
  { name: "Profile connectors", category: "hardware", unit: "piece" },
  { name: "Profile door 5mm gasket", category: "hardware", unit: "roll" },
  { name: "Butterfly", category: "hardware", unit: "piece" },
  { name: "Rod", category: "hardware", unit: "piece" },
  // Glass and consumables (mentioned by the client; not on the IMS list)
  { name: "Glass", category: "glass", unit: "sqft", variants: GLASS_TYPES.filter(([, g]) => g !== "none").map(([n]) => n) },
  { name: "Silicone", category: "consumable", unit: "tube" },
  { name: "Screens", category: "consumable", unit: "piece" },
];

export const WALK_IN_CODE = "WALK-IN";

/**
 * Admins used to have every power implicitly. Since admin access became per-person, admins who
 * existed before that change are given full edit once (marked in app_settings so it never repeats
 * and can't undo a later choice to make an admin view-only).
 */
async function backfillAdminPermissions(db: Db): Promise<void> {
  const KEY = "migration:admin_permissions";
  const [done] = await db.select().from(appSettings).where(eq(appSettings.key, KEY)).limit(1);
  if (done) return;
  const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
  for (const a of admins) {
    const existing = await db.select().from(userPermissions).where(eq(userPermissions.userId, a.id));
    if (existing.length) continue;
    await db.insert(userPermissions).values(
      (["sales", "vendor", "order", "finance", "inventory", "settings"] as const).map((module) => ({ userId: a.id, module, level: "edit" as const })),
    );
  }
  await db.insert(appSettings).values({ key: KEY, value: { at: new Date().toISOString(), admins: admins.length } });
}

export async function seedReferenceData(db: Db): Promise<void> {
  await backfillAdminPermissions(db);

  const [catalog] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(catalogOptions);
  if (!catalog?.n) {
    await db.transaction(async (tx) => {
      let sort = 0;
      for (const ot of ORDER_TYPES) {
        const [row] = await tx.insert(catalogOptions).values({ kind: "order_type", name: ot.name, family: ot.family, sort: sort++ }).returning();
        await tx.insert(catalogOptions).values(ot.handles.map((h, i) => ({ kind: "handle_type" as const, name: h, sort: i, orderTypeId: row!.id })));
      }
      const simple = (kind: "frame_type" | "frame_colour" | "handle_position" | "divider", names: string[]) =>
        tx.insert(catalogOptions).values(names.map((name, i) => ({ kind, name, sort: i })));
      await simple("frame_type", FRAME_TYPES);
      await simple("frame_colour", FRAME_COLOURS);
      await simple("handle_position", HANDLE_POSITIONS);
      await simple("divider", DIVIDERS);
      await tx.insert(catalogOptions).values(GLASS_TYPES.map(([name, glassGroup], i) => ({ kind: "glass_type" as const, name, glassGroup, sort: i })));
    });
  }

  const [stock] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(inventoryItems);
  if (!stock?.n) {
    await db.transaction(async (tx) => {
      for (const [i, s] of INVENTORY.entries()) {
        const [item] = await tx
          .insert(inventoryItems)
          .values({ name: s.name, category: s.category, unit: s.unit, colourCount: s.colours ?? null, sort: i })
          .returning();
        // Items without colours get their stock line(s) now; coloured items get theirs as admins add
        // each colour (the client hasn't named the colours per item yet).
        const variants = s.variants ?? (s.colours ? [] : ["Standard"]);
        if (variants.length) await tx.insert(inventoryVariants).values(variants.map((colour) => ({ itemId: item!.id, colour })));
      }
    });
  }

  const [walkIn] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(vendors).where(sql`${vendors.isWalkIn}`);
  if (!walkIn?.n) {
    await db.insert(vendors).values({
      code: WALK_IN_CODE,
      firmName: "Direct customer (walk-in)",
      isWalkIn: true,
      pricingModel: "sqft",
      paymentTerms: "before_delivery",
      remarks: "Used for walk-in and direct customers. Priced from the default price list.",
    });
  }
}
