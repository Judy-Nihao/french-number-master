import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Every theme token earns its place: an unused color, shadow or radius is dead weight that
// drifts out of step with the rest of the system.
const root = fileURLToPath(new URL("../src", import.meta.url));
const cssPath = process.env.TOKEN_CSS ?? path.join(root, "index.css");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) return sourceFiles(file);
    return /\.(tsx?|css)$/.test(name) ? [file] : [];
  });

test("every color, shadow and radius token is used", () => {
  const css = readFileSync(cssPath, "utf8");
  const tokens = [...css.matchAll(/^\s*--(color|shadow|radius)-([\w-]+):/gm)];
  // Usage elsewhere: a utility suffix (bg-app-dark, shadow-elevation-panel, rounded-t-card) or var(--token).
  const code = sourceFiles(root).map((file) => readFileSync(file, "utf8")).join("\n");
  const usage = code.replace(/^\s*--(color|shadow|radius)-[\w-]+:.*$/gm, "");
  const unused = tokens
    .map(([, kind, name]) => ({ token: `--${kind}-${name}`, name }))
    .filter(({ token, name }) => !usage.includes(`var(${token})`) && !new RegExp(`-${name}(?![\\w-])`).test(usage))
    .map(({ token }) => token);
  assert.deepEqual(unused, [], "Remove unused tokens or use them");
});
