import assert from "node:assert/strict";
import test from "node:test";
import { buildListeningChoices } from "../src/utils/listeningChoices";

// Deterministic "random" so the order and fill-ins are reproducible.
const seeded = (seed = 1) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const check = (choices: number[], answer: number, min: number, max: number) => {
  assert.ok(choices.includes(answer), "answer is offered");
  assert.equal(new Set(choices).size, choices.length, "no duplicates");
  assert.ok(choices.every((n) => Number.isSafeInteger(n) && n >= min && n <= max), "all inside the range");
};

test("offers four choices when the range allows", () => {
  for (const answer of [0, 7, 20, 55, 100]) {
    const choices = buildListeningChoices(answer, 0, 100, seeded(answer + 1));
    assert.equal(choices.length, 4);
    check(choices, answer, 0, 100);
  }
});

test("prefers the confusable 60–90 family with the same final digit", () => {
  const choices = buildListeningChoices(71, 60, 99, seeded());
  assert.deepEqual([...choices].sort((a, b) => a - b), [61, 71, 81, 91]);
  const big = buildListeningChoices(1971, 1900, 1999, seeded());
  assert.deepEqual([...big].sort((a, b) => a - b), [1961, 1971, 1981, 1991]);
});

test("pairs vingt with quatre-vingts and deux with douze", () => {
  assert.ok(buildListeningChoices(20, 0, 100, seeded()).includes(80));
  assert.ok(buildListeningChoices(80, 0, 100, seeded()).includes(20));
  assert.ok(buildListeningChoices(2, 0, 100, seeded()).includes(12));
  assert.ok(buildListeningChoices(16, 0, 100, seeded()).includes(6));
});

test("shows as many choices as the range has numbers when it is small", () => {
  assert.deepEqual(buildListeningChoices(7, 7, 7, seeded()), [7]);
  const two = buildListeningChoices(5, 5, 6, seeded());
  assert.deepEqual([...two].sort((a, b) => a - b), [5, 6]);
  const three = buildListeningChoices(9, 8, 10, seeded());
  assert.deepEqual([...three].sort((a, b) => a - b), [8, 9, 10]);
});

test("works at the top of the supported range without leaving it", () => {
  const max = 999_999_999_999_999;
  const choices = buildListeningChoices(max, max - 50, max, seeded());
  assert.equal(choices.length, 4);
  check(choices, max, max - 50, max);
});

test("does not always put the answer in the same slot", () => {
  const positions = new Set(
    Array.from({ length: 20 }, (_, i) => buildListeningChoices(71, 60, 99, seeded(i + 1)).indexOf(71)),
  );
  assert.ok(positions.size > 1);
});
