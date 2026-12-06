import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Secondary text has exactly two tones, and no text is set below 12px (text-xs).
// /35 is reserved for the decorative, aria-hidden search icon inside the Lookup field.
const TONES = new Set(["35", "60", "75"]);

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) return sourceFiles(file);
    return /\.tsx?$/.test(name) ? [file] : [];
  });

const root = fileURLToPath(new URL("../src", import.meta.url));
const files = sourceFiles(root).map((file) => ({ file: path.relative(root, file), code: readFileSync(file, "utf8") }));

test("secondary text uses only the shared tones", () => {
  const offenders = files.flatMap(({ file, code }) =>
    [...code.matchAll(/text-app-dark\/(\d+)/g)].filter((m) => !TONES.has(m[1])).map((m) => `${file}: ${m[0]}`),
  );
  assert.deepEqual(offenders, [], "Use text-app-dark/75 (secondary) or /60 (faint)");
});

test("no text is set below 12px", () => {
  const offenders = files.flatMap(({ file, code }) =>
    [...code.matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g)].filter((m) => Number(m[1]) < 12).map((m) => `${file}: ${m[0]}`),
  );
  assert.deepEqual(offenders, [], "Use text-xs (12px) or larger");
});
