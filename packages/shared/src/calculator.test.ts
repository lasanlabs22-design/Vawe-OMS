import assert from "node:assert/strict";
import { test } from "node:test";
import { plainNumber, pressKey, prettySum, workOut } from "./calculator";

const type = (...keys: string[]) => keys.reduce(pressKey, "");

test("sums follow the usual order, with percentages of what's before them", () => {
  assert.equal(workOut("2+3×4"), 14);
  assert.equal(workOut("100-20÷4"), 95);
  assert.equal(workOut("1200+18%"), 1416);
  assert.equal(workOut("1416-10%"), 1274.4);
  assert.equal(workOut("1200×18%"), 216);
  assert.equal(workOut("50%"), 0.5);
  assert.equal(workOut("-5+8"), 3);
  assert.equal(workOut("0.1+0.2"), 0.3);
  assert.equal(workOut("2100-100-150"), 1850);
});

test("half-typed sums still have an answer, impossible ones don't", () => {
  assert.equal(workOut("12+"), 12);
  assert.equal(workOut("5."), 5);
  assert.equal(workOut(""), null);
  assert.equal(workOut("-"), null);
  assert.equal(workOut("5÷0"), null);
  assert.equal(workOut("0÷0"), null);
});

test("keys can't build a broken sum", () => {
  assert.equal(type("1", "2", "+", "×", "3"), "12×3");
  assert.equal(type("+", "5"), "5");
  assert.equal(type("-", "5"), "-5");
  assert.equal(type("-", "×"), "");
  assert.equal(type("0", "0", "7"), "7");
  assert.equal(type("00", "5"), "5");
  assert.equal(type("1", "00"), "100");
  assert.equal(type(".", "5", ".", "2"), "0.52");
  assert.equal(type("1", "8", "%", "%", "5"), "18%");
  assert.equal(type("+", "%"), "");
  assert.equal(type("1", "2", "back"), "1");
  assert.equal(type("1", "2", "C"), "");
  assert.equal(type(...Array<string>(80).fill("9")).length, 60);
});

test("numbers read with Indian commas and copy without", () => {
  assert.equal(prettySum("1234567.5+18%"), "12,34,567.5 + 18%");
  assert.equal(prettySum("-5×2"), "−5 × 2");
  assert.equal(prettySum("12+"), "12 +");
  assert.equal(plainNumber(1234567.5), "1234567.5");
  assert.equal(plainNumber(1e21), "1000000000000000000000");
});
