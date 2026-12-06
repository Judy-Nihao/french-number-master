import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

// Browser integration checks through the Playwright CLI; all storage requests are mocked.
const cli = path.join(process.env.CODEX_HOME || path.join(homedir(), ".codex"), "skills/playwright/scripts/playwright_cli.sh");
const session = "french-navigation-check";
const url = process.argv[2] || "http://localhost:3000/";
const run = (...args) => execFileSync(cli, [`-s=${session}`, ...args], { stdio: "inherit" });

const checks = `async (page) => {
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  await page.route("**/*.supabase.co/**", (route) => route.fulfill({ status: 404, body: "mock missing audio" }));
  // Device speech is a boundary double: browser checks must not make sound.
  await page.addInitScript(() => Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: { cancel: () => {}, getVoices: () => [], speak: (utterance) => setTimeout(() => utterance.onend?.(), 0) },
  }));
  await page.goto(${JSON.stringify(url)});
  const sidebar = page.getByRole("navigation", { name: "Exercise navigation", exact: true });
  const exercise = page.getByRole("region", { name: "Write French practice" });
  const tool = page.getByRole("group", { name: "Number practice", exact: true });
  const trigger = page.getByRole("button", { name: /^Choose exercise:/ });
  const dialog = page.getByRole("dialog", { name: "Choose an exercise" });
  const checkDesktopEdges = async (state) => {
    await page.waitForFunction(() => {
      const nav = document.querySelector('nav[aria-label="Exercise navigation"]').getBoundingClientRect();
      const card = document.querySelector('[role="group"][aria-label="Number practice"]').getBoundingClientRect();
      return Math.abs(nav.top - card.top) < 1 && Math.abs(nav.bottom - card.bottom) < 1;
    }, undefined, { timeout: 3000 }).catch(async () => {
      const nav = await sidebar.boundingBox();
      const card = await tool.boundingBox();
      throw new Error(state + ": desktop card edges differ: " + JSON.stringify({ nav, card }));
    });
  };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await checkDesktopEdges("Initial desktop question");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  // Wait for the pause to commit before sampling; animationstart can fire per pseudo-element.
  const freezeAtMidpoint = async () => dialog.evaluate(async (node) => {
    // Flush the pseudo-element as well: its animation may be created after the sheet's.
    getComputedStyle(node, "::backdrop").opacity;
    await new Promise(requestAnimationFrame);
    const animations = document.getAnimations().filter((animation) =>
      animation instanceof CSSAnimation && animation.animationName.startsWith("exercise-"),
    );
    for (const animation of animations) {
      animation.pause();
      await animation.ready;
      animation.currentTime = Number(animation.effect.getTiming().duration) / 2;
    }
    await new Promise(requestAnimationFrame);
  });
  const checkMidpoint = async (label) => {
    const sample = await dialog.evaluate((node) => ({
      open: node.open,
      y: node.getBoundingClientRect().y,
      restingY: innerHeight - node.offsetHeight,
      viewport: innerHeight,
      backdrop: Number(getComputedStyle(node, "::backdrop").opacity),
      animations: node.getAnimations().length,
    }));
    check(sample.animations > 0, label + " jumps instantly without animation");
    check(sample.open && sample.y > sample.restingY && sample.y < sample.viewport, label + " has no visible slide midpoint");
    check(sample.backdrop > 0 && sample.backdrop < 1, label + " backdrop does not fade");
  };
  await trigger.click();
  await freezeAtMidpoint();
  await checkMidpoint("Opening drawer");
  await dialog.evaluate((node) => node.getAnimations().forEach((animation) => animation.finish()));
  await page.keyboard.press("Escape");
  await freezeAtMidpoint();
  await checkMidpoint("Closing drawer");
  await dialog.evaluate((node) => node.getAnimations().forEach((animation) => animation.finish()));
  await dialog.waitFor({ state: "hidden" });
  check(await trigger.evaluate((node) => node === document.activeElement), "Animated close lost trigger focus");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  const getMetrics = async () => {
    const card = await tool.boundingBox();
    const question = await exercise.boundingBox();
    const title = await page.getByRole("heading", { level: 1 }).boundingBox();
    return { card, question, title };
  };
  for (const width of [1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    check(await sidebar.isVisible(), "Desktop navigation must be visible at " + width);
    check(!await trigger.isVisible(), "Desktop must not have duplicate mobile navigation");
    const { card, question, title } = await getMetrics();
    // Measured before this change at 1440px on 2026-12-01: tool 512px, question 462px.
    check(Math.abs(card.width - 512) < 1, "Practice card was stretched at " + width);
    check(Math.abs(question.width - 462) < 1, "Question width changed at " + width);
    check(Math.abs((title.x + title.width / 2) - (card.x + card.width / 2)) < 1, "Product title is not centered on the practice card");
    const workspace = await tool.evaluate((node) => {
      const rect = node.parentElement.getBoundingClientRect();
      return { top: rect.top, height: rect.height, viewport: innerHeight };
    });
    check(Math.abs(workspace.top + workspace.height / 2 - workspace.viewport / 2) < 1, "Desktop workspace is not vertically centered at " + width);
    await checkDesktopEdges("Question at " + width);
  }
  await page.setViewportSize({ width: 1440, height: 400 });
  check((await page.getByRole("heading", { level: 1 }).boundingBox()).y >= 0, "Short desktop viewport clips the title");
  await page.setViewportSize({ width: 1440, height: 1000 });
  check(await sidebar.getByRole("button", { name: /French → Number/ }).isDisabled(), "Unfinished number exercise is enabled");
  check(await sidebar.getByRole("button", { name: /Audio → Number/ }).isDisabled(), "Unfinished listening exercise is enabled");
  check(await sidebar.getByRole("button", { name: "Number → French", exact: true }).count() === 1, "Practice navigation must use one concise label");
  check(await sidebar.getByText("Write French", { exact: true }).count() === 0, "Duplicate exercise title is still visible");

  const answer = page.getByRole("textbox", { name: "French spelling" });
  await answer.fill("bonjour");
  await sidebar.getByRole("button", { name: "Lookup", exact: true }).click();
  const lookup = page.getByRole("textbox", { name: "Enter a number" });
  await checkDesktopEdges("Empty lookup");
  await lookup.fill("19");
  await page.getByText("dix-neuf", { exact: true }).waitFor();
  await checkDesktopEdges("Lookup result");
  const speechToast = page.getByText("Using your device’s French voice.", { exact: true });
  check(await speechToast.count() === 0, "Silent preload must not show a fallback notice");
  await page.getByRole("button", { name: "Play lookup pronunciation" }).click();
  await speechToast.waitFor();
  check(await speechToast.count() === 1, "One fallback must show one toast");
  const toastText = await speechToast.innerText();
  check(![String.fromCharCode(36, 123), "undefined", "[object"].some((text) => toastText.includes(text)), "Toast has unresolved content");
  await page.getByRole("button", { name: "Dismiss audio notice" }).click();
  await speechToast.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Play lookup pronunciation" }).click();
  await speechToast.waitFor();
  await speechToast.waitFor({ state: "hidden", timeout: 7000 });
  await page.getByRole("button", { name: "Play lookup pronunciation" }).click();
  await speechToast.waitFor();
  check(await page.getByRole("textbox", { name: "Minimum practice number" }).isDisabled(), "Lookup must disable practice range");
  await sidebar.getByRole("button", { name: /Number → French/ }).click();
  await speechToast.waitFor({ state: "hidden" });
  check(await answer.inputValue() === "bonjour", "Mode switching lost the answer draft");

  for (const width of [320, 390, 768, 1023]) {
    await page.setViewportSize({ width, height: 844 });
    const mobileTop = (await page.getByRole("heading", { level: 1 }).boundingBox()).y;
    await page.setViewportSize({ width, height: 1000 });
    check(Math.abs((await page.getByRole("heading", { level: 1 }).boundingBox()).y - mobileTop) < 1, "Mobile content must remain top-aligned");
    await page.setViewportSize({ width, height: 844 });
    check(!await sidebar.isVisible(), "Sidebar must collapse below desktop width");
    check(await trigger.isVisible(), "Mobile exercise selector is missing");
    const bottom = await trigger.boundingBox();
    check(Math.abs(844 - bottom.y - bottom.height - 16) < 1, "Selector is not fixed to the bottom");
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Horizontal overflow at " + width);
    await trigger.click();
    await dialog.waitFor();
    check(await dialog.getByRole("button", { name: /French → Number/ }).isDisabled(), "Coming soon row must stay disabled");
    check(await dialog.getByRole("button", { name: /Audio → Number/ }).isDisabled(), "Coming soon row must stay disabled");
    await page.keyboard.press("Tab");
    check(await page.evaluate(() => document.querySelector("dialog").contains(document.activeElement)), "Modal focus escaped");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    check(await trigger.evaluate((node) => node === document.activeElement), "Closing must restore selector focus");
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await trigger.click();
  await dialog.getByRole("button", { name: "Lookup", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  check(await lookup.inputValue() === "19", "Mobile mode switching lost lookup input");
  check(await trigger.getAttribute("aria-label") === "Choose exercise: Lookup", "Selector does not show current mode");
  await page.getByRole("button", { name: "Play lookup pronunciation" }).click();
  await speechToast.waitFor();
  const mobileToast = await speechToast.locator("..").boundingBox();
  check(mobileToast.x >= 0 && mobileToast.x + mobileToast.width <= 390 && mobileToast.y >= 0 && mobileToast.y + mobileToast.height < (await trigger.boundingBox()).y, "Mobile toast overlaps navigation or exceeds the viewport");
  await page.getByRole("button", { name: "Dismiss audio notice" }).click();
  await trigger.click();
  await page.mouse.click(5, 5);
  await dialog.waitFor({ state: "hidden" });
  await trigger.click();
  await dialog.getByRole("button", { name: "Close exercise menu" }).click();
  await dialog.waitFor({ state: "hidden" });
  await trigger.click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await dialog.waitFor({ state: "hidden" });
  // CSS hides the sheet before the resize handler closes the native modal.
  await page.waitForFunction(() => !document.querySelector("dialog").open);
  check(await sidebar.isVisible(), "Resizing with open sheet must restore desktop navigation");
  check(await page.evaluate(() => getComputedStyle(document.documentElement).overflow !== "hidden"), "Closing the sheet left the page locked");

  await sidebar.getByRole("button", { name: /Number → French/ }).click();
  const minimum = page.getByRole("textbox", { name: "Minimum practice number" });
  const maximum = page.getByRole("textbox", { name: "Maximum practice number" });
  await minimum.fill("5"); await maximum.fill("5");
  await page.getByRole("button", { name: "Apply Changes" }).click();
  await answer.fill("cinq"); await answer.press("Enter");
  await page.getByText("PERFECT", { exact: false }).waitFor();
  await checkDesktopEdges("Correct answer");
  await page.getByRole("button", { name: "Next question" }).click();
  check(await answer.isEnabled() && await answer.inputValue() === "", "Next question did not reset the answer");
  await checkDesktopEdges("Next question");
  await answer.fill("wrong"); await answer.press("Enter");
  await page.getByText("Correct Answer", { exact: true }).waitFor();
  await checkDesktopEdges("Incorrect answer");
  await page.getByRole("button", { name: "Next question" }).click();

  // Real long content must fit without relying on guessed pixel heights.
  await minimum.fill("999999999999999"); await maximum.fill("999999999999999");
  await page.getByRole("button", { name: "Apply Changes" }).click();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Long number overflow");
  }
  await answer.fill("wrong"); await answer.press("Enter");
  await page.getByText("Correct Answer", { exact: true }).waitFor();
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Long answer overflow");
  await checkDesktopEdges("Long answer");
  await page.setViewportSize({ width: 390, height: 600 });
  await trigger.click();
  await dialog.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
  const sheet = await dialog.boundingBox();
  check(sheet.y >= 0 && sheet.y + sheet.height <= 601, "Sheet exceeds short viewport");
  await page.keyboard.press("Escape");
  check(await page.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map((node) => node.id);
    return new Set(ids).size === ids.length;
  }), "Duplicate accessibility IDs");
}`;

try {
  run("open", "about:blank");
  run("run-code", checks);
  console.log("PASS: responsive navigation, card proportions, focus, answers, long content and speech fallback toast");
} finally {
  run("close");
}
