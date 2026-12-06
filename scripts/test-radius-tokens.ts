import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Every corner must come from the four shared radius tokens; a built-in scale or arbitrary
// value is invisible to token changes and drifts out of step (as the mobile bar did with rounded-xl).
const ALLOWED = new Set(["card", "card-inner", "field", "pill", "none"]);
const SIDES = "(?:t|b|l|r|s|e|tl|tr|bl|br|ss|se|es|ee)";
const ROUNDED = new RegExp(`(?<![\\w-])rounded(?:-${SIDES})?(?:-([\\w-]+|\\[[^\\]]*\\]))?(?![\\w-])(?!\\s*:)`, "g"); // not object keys (tailwind-merge config)

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) return sourceFiles(file);
    return /\.(tsx?|css)$/.test(name) ? [file] : [];
  });

// fileURLToPath decodes the non-ASCII project folder; URL.pathname would keep it percent-encoded.
const root = fileURLToPath(new URL("../src", import.meta.url));

test("all rounded classes use the shared radius tokens", () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(root)) {
    // Strip comments so prose such as "rounded up" is not mistaken for a class.
    const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    for (const match of code.matchAll(ROUNDED)) {
      if (!ALLOWED.has(match[1] ?? "")) offenders.push(`${path.relative(root, file)}: ${match[0]}`);
    }
  }
  assert.deepEqual(offenders, [], "Use rounded-card / rounded-card-inner / rounded-field / rounded-pill");
});

test("the radius tokens step down from outer to control", () => {
  const css = readFileSync(path.join(root, "index.css"), "utf8");
  const rem = (name: string) => Number(css.match(new RegExp(`--radius-${name}:\\s*([\\d.]+)rem`))?.[1]);
  assert.deepEqual([rem("card"), rem("card-inner"), rem("field")], [1.5, 1, 0.75]);
});
