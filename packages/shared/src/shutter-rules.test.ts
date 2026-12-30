import assert from "node:assert/strict";
import { test } from "node:test";
import { orderItemSchema } from "./business-schemas";
import { defaultHingePosition, deliveryDays, frameTypeFor, isDesignGlass, isFtc, measureEdges, profileHingeEligible, sizeIssues } from "./domain";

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
  const base = { orderType: "Profile Shutter", frameType: "45 MM", frameColour: "Black", glassType: "Clear Glass", widthMm: 450, heightMm: 2100, handlePosition: "Right", handleType: "G Handle", handleColour: "Black", divider: "No Divider", quantity: 1 };
  assert.ok(orderItemSchema.safeParse({ ...base, hingeHoles: 6 }).success);
  assert.ok(!orderItemSchema.safeParse({ ...base, hingeHoles: 7 }).success);
});

test("delivery takes 3 working days for profile shutters with everyday glass, else 10", () => {
  const item = (family: "profile_shutter" | "sliding", glassGroup: "regular" | "fluted" | "laminate_glass" | "lacquered", glassType: string) => ({ family, glassGroup, glassType });
  const plain = item("profile_shutter", "regular", "Black Tinted");
  assert.equal(deliveryDays([plain]), 3);
  assert.equal(deliveryDays([item("profile_shutter", "fluted", "Clear Fluted")]), 3);
  assert.equal(deliveryDays([item("profile_shutter", "laminate_glass", "Laminate Glass")]), 10);
  assert.equal(deliveryDays([item("profile_shutter", "fluted", "Etched Design")]), 10);
  assert.equal(deliveryDays([item("sliding", "regular", "Black Tinted")]), 10);
  assert.equal(deliveryDays([plain, item("profile_shutter", "lacquered", "Lacquered")]), 10);
});
