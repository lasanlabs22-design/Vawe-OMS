import assert from "node:assert/strict";
import { test } from "node:test";
import { orderItemSchema } from "./business-schemas";
import type { OrderShareItem } from "./business-types";
import { defaultHingePosition, deliveryDays, frameTypeFor, goesWith, hingeIssue, hingeSpan, isDesignGlass, isFtc, measureEdges, placeHinges, profileHingeEligible, sizeIssues } from "./domain";
import { itemExtras } from "./item-text";

test("size limits: sliding 600 to 1200 mm wide, profile up to 600 mm, both up to 2950 mm high", () => {
  assert.deepEqual(sizeIssues("sliding", 900, 2400), []);
  assert.deepEqual(sizeIssues("sliding", 500, 2400), ["width under 600 mm"]);
  assert.deepEqual(sizeIssues("sliding", 1300, 3000), ["width over 1200 mm", "height over 2950 mm"]);
  assert.deepEqual(sizeIssues("profile_shutter", 600, 2950), []);
  assert.deepEqual(sizeIssues("profile_shutter", 601, 2100), ["width over 600 mm"]);
  assert.deepEqual(sizeIssues("profile_shutter", 300, 2951), ["height over 2950 mm"]);
});

test("hinges default to the side across from the handle", () => {
  assert.equal(defaultHingePosition("Right"), "Left");
  assert.equal(defaultHingePosition("Only Bottom Left"), "Right");
  assert.equal(defaultHingePosition("Top"), "Bottom");
  assert.deepEqual(measureEdges("Left"), ["Top", "Bottom"]);
  assert.deepEqual(measureEdges("Top"), ["Left", "Right"]);
});

test("every hinge needs a place inside the shutter, in order", () => {
  assert.equal(hingeSpan("Left", 450, 2100), 2100);
  assert.equal(hingeSpan("Top", 450, 2100), 450);
  assert.equal(hingeIssue([100, 1050, 2000], 3, "Left", 2100), null);
  assert.match(hingeIssue([100, null, 2000], 3, "Left", 2100)!, /hinge 2 is from the top or bottom/);
  assert.match(hingeIssue([100, 2000], 3, "Left", 2100)!, /hinge 3 is from/);
  assert.match(hingeIssue([100, 2100], 2, "Left", 2100)!, /hinge 2 is outside the shutter, which is 2100 mm high/);
  assert.match(hingeIssue([300, 200], 2, "Top", 450)!, /hinge 2 must be to the right of hinge 1/);
  assert.match(hingeIssue([100, 200, 300], 2, "Left", 2100)!, /more hinge measurements/);
});

test("hinges are placed from the top, the bottom and hinge to hinge", () => {
  assert.deepEqual(placeHinges(100, 100, [null, null, null], "Left", 2100), { points: [100, 733, 1367, 2000], between: [633, 634, 633] });
  assert.deepEqual(placeHinges(100, 150, [600, null, null], "Left", 2100), { points: [100, 700, 1325, 1950], between: [600, 625, 625] });
  assert.deepEqual(placeHinges(100, 150, [600, 600, 650], "Left", 2100), { points: [100, 700, 1300, 1950], between: [600, 600, 650] });
  assert.deepEqual(placeHinges(60, 60, [null], "Top", 450), { points: [60, 390], between: [330] });
  const issue = (...a: Parameters<typeof placeHinges>) => (placeHinges(...a) as { issue: string }).issue;
  assert.match(issue(null, 100, [null], "Left", 2100), /1st hinge is from the top/);
  assert.match(issue(100, null, [null], "Left", 2100), /last hinge is from the bottom/);
  assert.match(issue(100, 100, [600, 600], "Left", 2100), /add up to 1400 mm, but the shutter is 2100 mm high/);
  assert.match(issue(1200, 1000, [null], "Left", 2100), /add up to 2200 mm/);
  assert.match(issue(0, 100, [null], "Left", 2100), /more than 0/);
});

test("hinges are written from both edges and hinge to hinge", () => {
  const item = { family: "profile_shutter", hingePosition: "Left", hingeHoles: 3, hingePoints: [100, 700, 1200], widthMm: 300, heightMm: 1300, hingeMeasure: null, hingeFrom: null, profileHinge: null, divider: "No Divider", dividerMeasure: null, toughened: false } as OrderShareItem;
  const text = Object.fromEntries(itemExtras(item).map((e) => [e.label, e.value]));
  assert.equal(text["1st hinge from top"], "100 mm");
  assert.equal(text["Hinge to hinge"], "600, 500 mm");
  assert.equal(text["Last hinge from bottom"], "100 mm");
  const old = itemExtras({ ...item, hingePoints: null, hingeFrom: "Top", hingeMeasure: "100, 700" });
  assert.equal(old[0]!.value, "3, left side (100, 700 from top)");
  assert.ok(!old.some((e) => e.label === "Hinge to hinge"));
});

test("profile hinge applies to 20 mm, air and pin hinge profiles only", () => {
  assert.ok(profileHingeEligible("20 MM"));
  assert.ok(profileHingeEligible("20 MM CNC"));
  assert.ok(profileHingeEligible("25mm Air Hinge"));
  assert.ok(!profileHingeEligible("45 MM"));
  assert.ok(!profileHingeEligible("50 MM Bella"));
});

test("only FTC Sliding has no frame type", () => {
  assert.equal(frameTypeFor("FTC Sliding", "45 MM"), "");
  for (const other of ["Ghost Sliding", "Profile Shutter", "FTC Shutter"]) assert.equal(frameTypeFor(other, "45 MM"), "45 MM");
});

test("FTC and design glass are recognised by name", () => {
  assert.ok(isFtc("FTC Sliding"));
  assert.ok(!isFtc("Ghost Sliding"));
  assert.ok(isDesignGlass("Digital Print"));
  assert.ok(isDesignGlass("Etched Design"));
  assert.ok(!isDesignGlass("Clear Glass"));
});

test("order items take 2 to 6 hinge holes", () => {
  const base = { orderType: "Profile Shutter", frameType: "45 MM", frameColour: "Black", glassType: "Clear Glass", widthMm: 450, heightMm: 2100, handlePosition: "Right", handleType: "G Handle", divider: "No Divider", quantity: 1 };
  assert.ok(orderItemSchema.safeParse({ ...base, hingeHoles: 6 }).success);
  assert.ok(!orderItemSchema.safeParse({ ...base, hingeHoles: 7 }).success);
});

test("each profile has its own handles and colours", () => {
  const offered = (frameType: string, kind: "handles" | "colours", names: string[], orderType = "Profile Shutter") =>
    names.filter((n) => goesWith({ orderType, family: orderType === "Profile Shutter" ? "profile_shutter" : "sliding", frameType }, kind, n));
  const handles = ["G Handle", "I Handle", "CNC Handle 200MM", "CNC Hockey 200MM", "CNC D Handle", "CNC Vertical Concealed", "Bella 3000 MM", "Leather Rod", "Leather Concealed", "Air Hinge L 200MM"];
  assert.deepEqual(offered("45 MM", "handles", handles), ["G Handle", "I Handle"]);
  assert.deepEqual(offered("20 MM", "handles", handles), ["I Handle"]);
  assert.deepEqual(offered("20 MM CNC", "handles", handles), ["CNC Handle 200MM", "CNC Hockey 200MM", "CNC D Handle", "CNC Vertical Concealed"]);
  assert.deepEqual(offered("50 MM Bella", "handles", handles), ["Bella 3000 MM"]);
  assert.deepEqual(offered("55 MM Leather", "handles", handles), ["Leather Rod", "Leather Concealed"]);
  assert.deepEqual(offered("25 MM Air Hinge (30 kg)", "handles", handles), ["Air Hinge L 200MM"]);
  const colours = ["Black", "Brush Gold", "Rose Gold", "Gold", "Champion", "CP Brush", "Electro Champagne", "Aluminum", "Grey", "Brown", "Teal Green"];
  assert.deepEqual(offered("45 MM", "colours", colours), colours.slice(0, 9));
  assert.deepEqual(offered("20 MM", "colours", colours), colours.slice(0, 5));
  for (const p of ["20 MM CNC", "50 MM Bella", "25 MM Air Hinge (25 kg)"]) assert.deepEqual(offered(p, "colours", colours), colours.slice(0, 3));
  assert.deepEqual(offered("55 MM Leather", "colours", colours), ["Grey", "Brown", "Teal Green"]);
  // Wardrobe sliding.
  assert.deepEqual(offered("", "handles", ["C Handle", "H Handle", "I Handle", "T Handle"], "FTC Sliding"), ["C Handle", "H Handle", "T Handle"]);
  assert.deepEqual(offered("", "colours", colours, "FTC Sliding"), ["Black", "Brush Gold", "Rose Gold", "Champion", "Electro Champagne"]);
  // Not in the client's note: nothing is held back.
  assert.deepEqual(offered("45 MM", "colours", colours, "Ghost Sliding"), colours);
  assert.deepEqual(offered("Pasting", "handles", handles), handles);
  assert.deepEqual(offered("20 MM CNC", "handles", ["No Handle", "New Handle"]), ["No Handle", "New Handle"]);
  assert.deepEqual(offered("55 MM Leather", "colours", ["No Profile Only Glass"]), ["No Profile Only Glass"]);
});

test("delivery takes 3 working days for 45 and 20 mm profile shutters with everyday glass, else 10", () => {
  const item = (family: "profile_shutter" | "sliding", glassGroup: "regular" | "fluted" | "laminate_glass" | "lacquered", glassType: string, frameType = "45 MM") => ({ orderType: family === "sliding" ? "FTC Sliding" : "Profile Shutter", family, frameType, glassGroup, glassType });
  const plain = item("profile_shutter", "regular", "Black Tinted");
  assert.equal(deliveryDays([plain]), 3);
  assert.equal(deliveryDays([item("profile_shutter", "fluted", "Clear Fluted")]), 3);
  assert.equal(deliveryDays([item("profile_shutter", "laminate_glass", "Laminate Glass")]), 10);
  assert.equal(deliveryDays([item("profile_shutter", "fluted", "Etched Design")]), 10);
  assert.equal(deliveryDays([item("sliding", "regular", "Black Tinted")]), 10);
  assert.equal(deliveryDays([plain, item("profile_shutter", "lacquered", "Lacquered")]), 10);
  assert.equal(deliveryDays([item("profile_shutter", "regular", "Black Tinted", "20 MM")]), 3);
  for (const slow of ["20 MM CNC", "50 MM Bella", "55 MM Leather", "25 MM Air Hinge (25 kg)", "Pasting"]) assert.equal(deliveryDays([plain, item("profile_shutter", "regular", "Black Tinted", slow)]), 10);
});
