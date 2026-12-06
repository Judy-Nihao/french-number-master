import assert from "node:assert/strict";
import test from "node:test";
import { isNumberAnswerCorrect, isSpellingAnswerCorrect } from "../src/utils/answerCheck";
import { getFrenchRepresentation } from "../src/utils/frenchConverter";

const MAX = 999_999_999_999_999;

test("spelling answers keep the forgiving accent, hyphen, case and space rules", () => {
  assert.equal(isSpellingAnswerCorrect("dix-neuf", "dix-neuf"), true);
  assert.equal(isSpellingAnswerCorrect("  Dix   Neuf ", "dix-neuf"), true);
  assert.equal(isSpellingAnswerCorrect("zero", "zéro"), true);
  assert.equal(isSpellingAnswerCorrect("dix-huit", "dix-neuf"), false);
  assert.equal(isSpellingAnswerCorrect("   ", "zéro"), false);
});

test("number answers accept the drawn integer, including 0 and leading zeros", () => {
  for (const n of [0, 21, 71, 80, 81, 92, MAX]) {
    assert.equal(isNumberAnswerCorrect(String(n), n), true, `exact ${n}`);
  }
  assert.equal(isNumberAnswerCorrect("092", 92), true);
  assert.equal(isNumberAnswerCorrect("000", 0), true);
  assert.equal(isNumberAnswerCorrect(" 71 ", 71), true);
});

test("number answers reject blanks, wrong values and non-integer notation", () => {
  for (const input of ["", "   ", "93", "-92", "92.0", "9.2e1", "1,000", "1 000", "0x5c", "92a"]) {
    const expected = input === "1,000" || input === "1 000" ? 1000 : 92;
    assert.equal(isNumberAnswerCorrect(input, expected), false, JSON.stringify(input));
  }
  // Beyond the supported range is never equal to a drawn number, even near float precision limits.
  assert.equal(isNumberAnswerCorrect("1000000000000000", MAX), false);
  assert.equal(isNumberAnswerCorrect("999999999999999", MAX - 1), false);
});

test("number answers match the French the question shows", () => {
  for (const n of [71, 80, 81, 92]) {
    assert.ok(getFrenchRepresentation(n).word.length > 0);
    assert.equal(isNumberAnswerCorrect(String(n), n), true);
  }
});
