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
    value: (() => {
      const synth = {
        voices: [], spoken: 0, cancelled: 0, behavior: "normal", utterance: null,
        cancel: () => { synth.cancelled += 1; },
        getVoices: () => synth.voices,
        speak: (utterance) => {
          synth.spoken += 1; synth.utterance = utterance;
          const behavior = synth.behavior;
          setTimeout(() => {
            if (behavior === "silent") return;
            utterance.onstart?.();
            if (behavior === "normal") setTimeout(() => utterance.onend?.(), 20);
          }, 0);
        },
      };
      return synth;
    })(),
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
  // Height springs and resizes must settle first: the same card and Next bottoms across two frames.
  const waitForStableLayout = () => page.waitForFunction(() => new Promise((resolve) => {
    const sample = () => [...document.querySelectorAll(".exercise-surface, [aria-label='Next question']")].map((el) => el.getBoundingClientRect().bottom).join();
    const first = sample();
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(first === sample())));
  }), undefined, { timeout: 3000 });
  const checkNestedGeometry = async () => {
    await waitForStableLayout();
    const geometry = await tool.evaluate((node) => {
      const inner = node.querySelector(".exercise-surface");
      const outerRect = node.getBoundingClientRect(), innerRect = inner.getBoundingClientRect();
      const minimum = node.querySelector('[aria-label="Minimum practice number"]').getBoundingClientRect();
      const update = node.querySelector('fieldset button').getBoundingClientRect();
      return {
        outerRadius: parseFloat(getComputedStyle(node).borderTopLeftRadius),
        innerRadius: parseFloat(getComputedStyle(inner).borderTopLeftRadius),
        left: innerRect.left - outerRect.left,
        right: outerRect.right - innerRect.right,
        bottom: outerRect.bottom - innerRect.bottom,
        minimumLeft: minimum.left - innerRect.left,
        updateRight: update.right - innerRect.right,
      };
    });
    check(Math.abs(geometry.left - geometry.right) < 0.1 && Math.abs(geometry.left - geometry.bottom) < 0.1, "Nested card inset differs between adjacent edges: " + JSON.stringify(geometry));
    // Shared radius tokens (2026-12-06 board): outer 24 → question card 16 → controls 12; insets 24 desktop / 16 mobile.
    // Optical step-down, deliberately not outer = inner + inset.
    const desktop = await page.evaluate(() => innerWidth >= 1024);
    check(Math.abs(geometry.innerRadius - 16) < 0.1 && Math.abs(geometry.outerRadius - 24) < 0.1 && Math.abs(geometry.left - (desktop ? 24 : 16)) < 0.1, "Outer and question card corners must be 24 and 16 with the original inset: " + JSON.stringify(geometry));
    const controls = await tool.evaluate((node) => {
      const card = node.querySelector(".exercise-surface"), cardRect = card.getBoundingClientRect();
      const shape = (el) => { const rect = el.getBoundingClientRect(); return { radius: parseFloat(getComputedStyle(el).borderTopLeftRadius), height: rect.height, inset: rect.left - cardRect.left }; };
      return {
        range: [...node.querySelectorAll("fieldset input, fieldset button")].map(shape),
        inner: [...card.querySelectorAll("input, textarea, button:not([aria-label*='pronunciation'])")].map(shape),
      };
    });
    // Capsules: the corner reaches half the height. Inner controls keep the original 24px card padding.
    const control = (c) => Math.abs(c.radius - 12) < 0.1;
    check(controls.range.length === 3 && controls.range.every(control), "Range controls must use the 12px control corner: " + JSON.stringify(controls.range));
    check(controls.inner.length > 0 && controls.inner.every((c) => control(c) && Math.abs(c.inset - 24) < 0.1), "Question card controls must use 12px corners and the original 24px padding: " + JSON.stringify(controls.inner));
    const rangeStyles = await tool.locator('fieldset').evaluate((node) => {
      const input = node.querySelector('input'), button = node.querySelector('button');
      return { image: getComputedStyle(input).backgroundImage, shadow: getComputedStyle(button).boxShadow, minWidth: input.getBoundingClientRect().width, maxWidth: node.querySelectorAll('input')[1].getBoundingClientRect().width };
    });
    check(rangeStyles.image === "none", "Range inputs must have a solid background");
    check(!rangeStyles.shadow.includes("rgb("), "Update Range must not cast a shadow");
    check(Math.abs(rangeStyles.minWidth - rangeStyles.maxWidth) < 0.1, "Range inputs must have equal widths");
    check(Math.abs(geometry.minimumLeft) < 0.1 && Math.abs(geometry.updateRight) < 0.1, "Range controls must share the question card edges");
  };
  const checkAnsweredGeometry = async (state) => {
    await waitForStableLayout();
    const g = await tool.evaluate((node) => {
      const card = node.querySelector(".exercise-surface"), next = node.querySelector('[aria-label="Next question"]');
      const feedback = document.getElementById("answer-feedback").parentElement;
      const outer = node.getBoundingClientRect(), n = next.getBoundingClientRect();
      return {
        outer: parseFloat(getComputedStyle(node).borderTopLeftRadius),
        next: parseFloat(getComputedStyle(next).borderBottomLeftRadius),
        nextBottom: outer.bottom - n.bottom, nextHeight: n.height,
        gap: card.getBoundingClientRect().bottom - feedback.getBoundingClientRect().bottom,
      };
    });
    check(Math.abs(g.nextHeight - 56) < 0.5, state + ": Next must be 56px tall like Check Answer: " + JSON.stringify(g));
    check(Math.abs(g.next - 12) < 0.1 && Math.abs(g.nextBottom - 24) < 0.1, state + ": Next must use the 12px control corner on the 24px bottom inset: " + JSON.stringify(g));
    check(Math.abs(g.gap) < 0.01, state + ": answer feedback must reach the card bottom without a strip: " + JSON.stringify(g));
  };
  // WCAG 2.2 AA on what users see: text 4.5:1 (large 3:1, 1.4.3) and input edges 3:1 (1.4.11).
  // Inactive controls are exempt by WCAG, so disabled fields and fieldsets are skipped.
  const checkContrast = async (state) => {
    await waitForStableLayout();
    // Color transitions (hover, pending range, mode switch) must finish: judge the settled colors.
    const failures = await page.evaluate(async () => {
      await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {})));
      const parse = (c) => { const m = c.match(/[\\d.]+/g); if (!m) return null; const [r, g, b, a = 1] = m.map(Number); return { r, g, b, a }; };
      const blend = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
      const lum = ({ r, g, b }) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const bgOf = (el) => { const stack = []; for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } } return stack.reverse().reduce((base, c) => blend(c, base), { r: 255, g: 255, b: 255, a: 1 }); };
      const opacityOf = (el) => { let o = 1; for (let n = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
      const inactive = (el) => !!el.closest(":disabled, fieldset[disabled], [aria-disabled='true']");
      const out = [];
      for (const el of document.querySelectorAll("body *")) {
        const rect = el.getBoundingClientRect(), cs = getComputedStyle(el);
        if (!rect.width || !rect.height || cs.visibility === "hidden" || inactive(el) || el.closest("[aria-hidden='true']")) continue;
        const placeholder = el.matches("input, textarea") && !el.value ? el.placeholder : "";
        const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || placeholder;
        if (!text) continue;
        const bg = bgOf(el), raw = parse(placeholder ? getComputedStyle(el, "::placeholder").color : cs.color);
        const fg = blend({ ...raw, a: raw.a * opacityOf(el) }, bg);
        const size = parseFloat(cs.fontSize), large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
        const r = ratio(fg, bg);
        if (r < (large ? 3 : 4.5)) out.push({ text: (placeholder || el.textContent).trim().slice(0, 24), ratio: Math.round(r * 100) / 100, fg: cs.color, bg: JSON.stringify(bg), opacity: opacityOf(el) });
      }
      for (const el of document.querySelectorAll("input, textarea")) {
        if (!el.getBoundingClientRect().width || inactive(el)) continue;
        // User decision 2026-12-07: range fields share Update Range's light border (below 1.4.11 by choice).
        if (el.matches('[aria-label$="practice number"]')) continue;
        const outside = bgOf(el.parentElement), cs = getComputedStyle(el);
        const edge = Math.max(ratio(blend(parse(cs.borderTopColor), outside), outside), ratio(bgOf(el), outside));
        if (edge < 3) out.push({ edge: el.getAttribute("aria-label"), ratio: Math.round(edge * 100) / 100 });
      }
      return out;
    });
    check(failures.length === 0, state + ": WCAG contrast failures " + JSON.stringify(failures));
    const rangeBorders = await page.evaluate(() => [...document.querySelectorAll("fieldset input, fieldset button")].map((el) => getComputedStyle(el).borderTopColor));
    check(new Set(rangeBorders).size === 1, state + ": range fields must share Update Range's border color " + JSON.stringify(rangeBorders));
  };
  let selectedDesktopColor;
  const getMetrics = async () => {
    const card = await tool.boundingBox();
    const title = await page.getByRole("heading", { level: 1 }).boundingBox();
    return { card, title };
  };
  for (const width of [1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    check(await sidebar.isVisible(), "Desktop navigation must be visible at " + width);
    check(!await trigger.isVisible(), "Desktop must not have duplicate mobile navigation");
    const { card, title } = await getMetrics();
    // Restore the original single-panel desktop width; the sidebar adds to the workspace.
    check(Math.abs(card.width - 512) < 1, "Practice card was stretched at " + width);
    await checkNestedGeometry();
    check((await exercise.boundingBox()).width >= 462, "Answer area must retain the original single-panel desktop content width");
    check(await sidebar.locator("svg").count() === 0, "Desktop navigation must be text only");
    // Layering (2026-12-07 direction B): white outer panel floats above both the gray page and the slightly gray question card.
    const surfaceLevels = await page.evaluate(() => {
      const lum = (el) => { const [r, g, b] = getComputedStyle(el).backgroundColor.match(/[\\d.]+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const tool = document.querySelector('[role="group"][aria-label="Number practice"]');
      return { page: lum(document.body), panel: lum(tool), card: lum(tool.querySelector(".exercise-surface")) };
    });
    check(surfaceLevels.panel > surfaceLevels.page && surfaceLevels.panel > surfaceLevels.card, "Outer panel must be the brightest layer: " + JSON.stringify(surfaceLevels));
    // Outer cards share one restrained shadow: faint layers, short reach.
    const outerShadows = await page.evaluate(() => [document.querySelector('[role="group"][aria-label="Number practice"]'), ...document.querySelectorAll('nav[aria-label="Exercise navigation"] > *')].map((el) => getComputedStyle(el).boxShadow));
    const shadowLayers = (value) => value.split(/,(?![^(]*\\))/).map((layer) => ({ alpha: Number(layer.match(/rgba?\\([^)]*,\\s*([\\d.]+)\\)/)?.[1] ?? 1), blur: Number(layer.match(/(-?[\\d.]+)px\\s+(-?[\\d.]+)px\\s+([\\d.]+)px/)?.[3] ?? 0) }));
    check(new Set(outerShadows).size === 1 && shadowLayers(outerShadows[0]).every((l) => l.alpha <= 0.08 && l.blur <= 24), "Outer cards must share a restrained shadow: " + JSON.stringify(outerShadows));
    check(await sidebar.getByText("Coming soon", { exact: true }).count() === 0, "Desktop navigation must omit Coming soon labels");
    selectedDesktopColor = await sidebar.locator('[aria-current="page"]').evaluate((node) => getComputedStyle(node).backgroundColor);
    check(selectedDesktopColor === await page.evaluate(() => {
      const color = getComputedStyle(document.documentElement).getPropertyValue("--color-app-answer").trim();
      const canvas = document.createElement("canvas");const ctx = canvas.getContext("2d");ctx.fillStyle = color;ctx.fillRect(0,0,1,1);const [r,g,b] = ctx.getImageData(0,0,1,1).data;return "rgb("+r+", "+g+", "+b+")";
    }), "Desktop selection must use the shared pale-green surface");
    const navBounds = await sidebar.boundingBox();
    check(Math.abs(title.x + title.width / 2 - (card.x + card.width / 2)) < 1, "Product title must be centered over the practice panel");
    const workspace = await tool.evaluate((node) => {
      const rect = node.parentElement.getBoundingClientRect();
      return { top: rect.top, height: rect.height, viewport: innerHeight };
    });
    check(Math.abs(workspace.top + workspace.height / 2 - workspace.viewport / 2) < 1, "Desktop workspace is not vertically centered at " + width);
    // Desktop sidebar = exercise card + a separate Lookup card that is itself the button.
    const navGeometry = await sidebar.evaluate((node) => {
      const first = node.querySelector("button"), lookup = [...node.querySelectorAll("button")].at(-1);
      const menu = [...node.children].find((child) => child.contains(first) && child !== lookup);
      const bounds = node.getBoundingClientRect(), panel = menu.getBoundingClientRect(), start = first.getBoundingClientRect(), look = lookup.getBoundingClientRect();
      return {
        outer: parseFloat(getComputedStyle(menu).borderTopLeftRadius),
        inner: parseFloat(getComputedStyle(first).borderTopLeftRadius),
        left: start.left - panel.left, top: start.top - panel.top, startY: start.top, rowHeight: start.height,
        // The list card wraps its rows: same space below the last row as above the first.
        bottomInset: panel.bottom - [...menu.querySelectorAll("button")].at(-1).getBoundingClientRect().bottom,
        menuTop: panel.top - bounds.top,
        lookupIsCard: lookup.parentElement === node && !menu.contains(lookup),
        lookupRadius: parseFloat(getComputedStyle(lookup).borderTopLeftRadius),
        lookupGap: look.top - panel.bottom,
        lookupBottom: bounds.bottom - look.bottom,
        lookupNested: lookup.querySelectorAll("button").length,
      };
    });
    // Narrowest width that keeps "Listening → Number" (136px) on one line with 8px row padding.
    check(Math.abs(navBounds.width - 208) < 1, "Desktop sidebar must be 208px wide at " + width);
    check(Math.abs(navGeometry.bottomInset - navGeometry.top) < 0.5 && Math.abs(navGeometry.menuTop) < 0.5, "Exercise list card must hug its rows symmetrically at the top of the sidebar: " + JSON.stringify(navGeometry));
    check(Math.abs(navGeometry.outer - 24) < 0.1 && Math.abs(navGeometry.inner - 12) < 0.1 && Math.abs(navGeometry.left - 24) < 0.1, "Sidebar must use the 24px shell with 12px rows: " + JSON.stringify(navGeometry));
    // Count rendered text lines, not box height: the Lookup label box is a 56px row.
    const rowLines = await sidebar.locator("button span").evaluateAll((spans) => spans.map((span) => {
      const range = document.createRange(); range.selectNodeContents(span);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    }));
    check(rowLines.every((lines) => lines === 1), "Sidebar labels must stay on one line: " + JSON.stringify(rowLines));
    // Labels sit in the visual middle of their row, so the space on both sides reads the same.
    const labelGaps = await sidebar.locator("button span").evaluateAll((spans) => spans.map((span) => {
      const range = document.createRange(); range.selectNodeContents(span);
      const text = range.getBoundingClientRect(), row = span.closest("button").getBoundingClientRect();
      return { left: text.left - row.left, right: row.right - text.right };
    }));
    check(labelGaps.every((gap) => Math.abs(gap.left - gap.right) < 1), "Desktop sidebar labels must be centred: " + JSON.stringify(labelGaps));
    check(navGeometry.lookupIsCard && navGeometry.lookupNested === 0 && Math.abs(navGeometry.lookupRadius - 24) < 0.1, "Lookup must be its own 24px card that is itself the button: " + JSON.stringify(navGeometry));
    check(navGeometry.lookupGap > 0 && Math.abs(navGeometry.lookupBottom) < 0.1, "Lookup card must sit apart from the exercise card and end at the sidebar bottom: " + JSON.stringify(navGeometry));
    const rangeStart = await page.getByRole("textbox", { name: "Minimum practice number" }).boundingBox();
    check(Math.abs(navGeometry.startY - rangeStart.y) < 0.1, "Navigation and range controls must share the same vertical starting point");
    check(Math.abs(navGeometry.left - (rangeStart.x - card.x)) < 0.1, "Both panels must share the same horizontal content inset");
    await checkDesktopEdges("Question at " + width);
    if (width === 1440) await checkContrast("Desktop question");
  }
  await page.setViewportSize({ width: 1440, height: 400 });
  check((await page.getByRole("heading", { level: 1 }).boundingBox()).y >= 0, "Short desktop viewport clips the title");
  await page.setViewportSize({ width: 1440, height: 1000 });
  check(await sidebar.getByRole("button", { name: /Spelling → Number/ }).isEnabled(), "Spelling → Number must be available");
  check(await sidebar.getByRole("button", { name: /Listening → Number/ }).isEnabled(), "Listening → Number must be available");
  check(await sidebar.getByRole("button", { name: "Number → Spelling", exact: true }).count() === 1, "Practice navigation must use one concise label");
  check(await sidebar.getByText("Write French", { exact: true }).count() === 0, "Duplicate exercise title is still visible");

  const answer = page.getByRole("textbox", { name: "French spelling" });
  await answer.fill("bonjour");
  await sidebar.getByRole("button", { name: "Lookup", exact: true }).click();
  const lookup = page.getByRole("textbox", { name: "Enter a number" });
  // The card fades its background, so wait for the final color instead of sampling mid-transition.
  await sidebar.getByRole("button", { name: "Lookup", exact: true }).evaluate((node, color) => Promise.all(node.getAnimations().map((a) => a.finished)).then(() => {
    if (getComputedStyle(node).backgroundColor !== color) throw new Error("Selected Lookup card must use the shared pale-green surface: " + getComputedStyle(node).backgroundColor);
  }), selectedDesktopColor);
  await checkDesktopEdges("Empty lookup");
  await lookup.fill("19");
  await page.getByText("dix-neuf", { exact: true }).waitFor();
  await checkDesktopEdges("Lookup result");
  await checkContrast("Lookup result");
  const speechToast = page.getByText("Using your device’s French voice.", { exact: true });
  check(await speechToast.count() === 0, "Silent preload must not show a fallback notice");
  await page.getByRole("button", { name: "Play lookup pronunciation" }).click();
  await speechToast.waitFor();
  check(await speechToast.count() === 1, "One fallback must show one toast");
  const toastText = await speechToast.innerText();
  check(![String.fromCharCode(36, 123), "undefined", "[object"].some((text) => toastText.includes(text)), "Toast has unresolved content");
  // The toast hugs its sentence: no empty space between the text and the close button, and it stays centred.
  const toastFit = await speechToast.evaluate((message) => {
    const range = document.createRange();
    range.selectNodeContents(message);
    const textRight = range.getBoundingClientRect().right;
    const toast = message.parentElement;
    const box = toast.getBoundingClientRect();
    const dismiss = toast.querySelector('button[aria-label="Dismiss audio notice"]').getBoundingClientRect();
    return { trailing: dismiss.left - textRight, gap: parseFloat(getComputedStyle(toast).columnGap), centreOffset: box.left + box.width / 2 - window.innerWidth / 2 };
  });
  check(toastFit.trailing <= toastFit.gap + 1, "Toast must hug its message: " + JSON.stringify(toastFit));
  check(Math.abs(toastFit.centreOffset) < 1, "Toast must stay centred: " + JSON.stringify(toastFit));
  await page.getByRole("button", { name: "Dismiss audio notice" }).click();
  await speechToast.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Play lookup pronunciation" }).click();
  await speechToast.waitFor();
  await speechToast.waitFor({ state: "hidden", timeout: 7000 });
  await page.getByRole("button", { name: "Play lookup pronunciation" }).click();
  await speechToast.waitFor();
  check(await page.getByRole("textbox", { name: "Minimum practice number" }).isDisabled(), "Lookup must disable practice range");
  await sidebar.getByRole("button", { name: /Number → Spelling/ }).click();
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
    await checkNestedGeometry();
    // The fixed bar and the sheet are outer surfaces: same corner token as the practice card above.
    const outerCorner = await tool.evaluate((node) => getComputedStyle(node).borderTopLeftRadius);
    check(await trigger.evaluate((node) => getComputedStyle(node).borderTopLeftRadius) === outerCorner, "Mobile bottom selector must share the outer card corner");
    const bottom = await trigger.boundingBox();
    check(Math.abs(bottom.height - 56) < 0.5, "Mobile bottom selector must be 56px tall like the menu rows: " + bottom.height);
    if (width === 390) {
      // Hover must read as interaction: clearly darker than rest, and darker than the disabled-row gray.
      const luminance = (rgb) => { const [r, g, b] = rgb.match(/\\d+/g).slice(0, 3).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const settled = () => trigger.evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)).then(() => getComputedStyle(node).backgroundColor));
      await page.mouse.move(0, 0); // an earlier click may have left the pointer over the bar
      const resting = await settled();
      await trigger.hover();
      const hovered = await settled();
      const disabled = await page.evaluate(() => { const el = document.createElement("div"); el.className = "bg-app-bg"; document.body.append(el); const c = getComputedStyle(el).backgroundColor; el.remove(); return c; });
      await page.mouse.move(0, 0);
      check((luminance(resting) + 0.05) / (luminance(hovered) + 0.05) >= 1.15 && luminance(hovered) < luminance(disabled), "Hover must be clearly darker than rest and than disabled rows: " + JSON.stringify({ resting, hovered, disabled }));
    }
    check(Math.abs(844 - bottom.y - bottom.height - 16) < 1, "Selector is not fixed to the bottom");
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Horizontal overflow at " + width);
    await trigger.click();
    await dialog.waitFor();
    check(await dialog.locator('[aria-current="page"]').evaluate((node) => getComputedStyle(node).backgroundColor) === selectedDesktopColor, "Desktop and mobile selection colors must match");
    check(await dialog.evaluate((node) => getComputedStyle(node).borderTopLeftRadius) === outerCorner, "Mobile sheet top must share the outer card corner");
    check(await dialog.getByRole("button", { name: /Spelling → Number/ }).isEnabled(), "Spelling → Number must be available on mobile");
    check(await dialog.getByRole("button", { name: /Spelling → Number/ }).getByText("Coming soon").count() === 0, "Available exercise must not say Coming soon");
    check(await dialog.getByRole("button", { name: /Listening → Number/ }).isEnabled(), "Listening → Number must be available on mobile");
    check(await dialog.getByText("Coming soon").count() === 0, "No exercise is Coming soon any more");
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

  await sidebar.getByRole("button", { name: /Number → Spelling/ }).click();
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
  await page.mouse.move(0, 0);
  await checkContrast("Incorrect answer");
  await page.getByRole("button", { name: "Next question" }).click();

  // Spelling → Number: French prompt, digit-only answer, its own session.
  await answer.fill("cin");
  await sidebar.getByRole("button", { name: /Spelling → Number/ }).click();
  const numberPanel = page.getByRole("region", { name: "Write Number practice" });
  const numberAnswer = page.getByRole("textbox", { name: "Number answer" });
  await numberPanel.waitFor();
  check(await numberPanel.getByText("cinq", { exact: true }).isVisible(), "French prompt is missing");
  check(!/\\d/.test(await numberPanel.innerText()), "Number prompt must not reveal the answer before checking");
  check(await numberAnswer.getAttribute("inputmode") === "numeric" && await numberAnswer.getAttribute("type") === "text", "Number answer must be a numeric text field");
  check(await page.getByRole("button", { name: /^Check Answer/ }).isDisabled(), "Empty number answer must not be checkable");
  await checkDesktopEdges("Number question");
  await checkContrast("Number question");
  for (const invalid of ["-5", "5.0", "5e0", "1,000", "五"]) {
    await numberAnswer.fill(invalid);
    check(await numberAnswer.inputValue() === "", "Number answer accepted " + invalid);
  }
  await numberAnswer.fill("4");
  await sidebar.getByRole("button", { name: /Number → Spelling/ }).click();
  check(await answer.inputValue() === "cin", "Switching exercises lost the spelling draft");
  check(await page.getByText("Correct Answer", { exact: true }).count() === 0, "Switching exercises revealed an answer");
  await sidebar.getByRole("button", { name: /Spelling → Number/ }).click();
  check(await numberAnswer.inputValue() === "4", "Switching exercises lost the number draft");
  await numberAnswer.fill("005"); await numberAnswer.press("Enter");
  await page.getByText("PERFECT", { exact: false }).waitFor();
  const reveal = await page.locator("#answer-feedback").innerText();
  check(reveal.includes("5") && reveal.includes("cinq") && !/\\$\\{|undefined|\\[object/.test(reveal), "Number answer must reveal the number and French: " + reveal);
  await checkDesktopEdges("Correct number answer");
  await checkAnsweredGeometry("Correct number answer");
  await page.getByRole("button", { name: "Next question" }).click();
  check(await numberAnswer.isEnabled() && await numberAnswer.inputValue() === "", "Next did not reset the number answer");
  check(await numberAnswer.evaluate((node) => node === document.activeElement), "Next must focus the number answer");
  await numberAnswer.fill("6"); await numberAnswer.press("Enter");
  await page.getByText("Correct Answer", { exact: true }).waitFor();
  check(await numberAnswer.getAttribute("aria-invalid") === "true", "Wrong number answer must be marked invalid");
  await page.getByRole("button", { name: "Next question" }).click();
  check(await numberAnswer.inputValue() === "" && await page.getByText("Correct Answer", { exact: true }).count() === 0, "Next must open a fresh number question");
  await page.setViewportSize({ width: 390, height: 844 });
  check(await trigger.getAttribute("aria-label") === "Choose exercise: Spelling → Number", "Selector does not show the number exercise");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await sidebar.getByRole("button", { name: /Number → Spelling/ }).click();
  await answer.fill("");

  // Listening → Number: any range, four choices (fewer in tiny ranges), Next autoplays, Skip when nothing can play.
  const spokenCount = () => page.evaluate(() => speechSynthesis.spoken);
  const listenPanel = page.getByRole("region", { name: "Listening practice" });
  const listenChoices = listenPanel.getByRole("group", { name: "Choose the number you heard" }).getByRole("button");
  const playButton = page.getByRole("button", { name: "Play the number" });
  await sidebar.getByRole("button", { name: /Listening → Number/ }).click();
  await listenPanel.waitFor();
  check(await listenChoices.count() === 1, "A one-number range must offer exactly one choice");
  await minimum.fill("60"); await maximum.fill("99");
  await page.getByRole("button", { name: "Apply Changes" }).click();
  await page.waitForFunction(() => document.querySelectorAll('[aria-label="Choose the number you heard"] button').length === 4);
  const firstChoices = await listenChoices.allInnerTexts();
  check(firstChoices.every((n) => Number(n) >= 60 && Number(n) <= 99) && new Set(firstChoices).size === 4, "Choices must be four distinct numbers inside the range: " + firstChoices);
  await checkDesktopEdges("Listening question");
  await checkContrast("Listening question");
  const spokenBefore = await spokenCount();
  await page.waitForTimeout(400);
  check(await spokenCount() === spokenBefore, "The first question must wait for a tap");
  await minimum.fill("61");
  check(await page.getByText("CORRECT ANSWER", { exact: false }).count() === 0 && await page.getByText("PERFECT", { exact: false }).count() === 0, "Typing a digit in the range must not answer");
  await minimum.fill("60");
  await playButton.click();
  await page.waitForFunction((before) => speechSynthesis.spoken > before, spokenBefore, { timeout: 5000 });
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("1");
  await page.locator("#answer-feedback").waitFor();
  const listenReveal = await page.locator("#answer-feedback").innerText();
  check(firstChoices.some((n) => listenReveal.includes(n)) && !/\\$\\{|undefined|\\[object/.test(listenReveal), "Listening must reveal the answer: " + listenReveal);
  check(await listenChoices.evaluateAll((buttons) => buttons.every((b) => b.disabled)), "Choices must lock after answering");
  await checkDesktopEdges("Listening answered");
  const spokenBeforeNext = await spokenCount();
  await page.getByRole("button", { name: "Next question" }).click();
  await page.waitForFunction((before) => speechSynthesis.spoken > before, spokenBeforeNext, { timeout: 5000 });
  check(await page.locator("#answer-feedback").count() === 0, "Next must open a fresh listening question");
  check(await playButton.evaluate((node) => node === document.activeElement), "Next must focus the play button");
  // No French voice on the device: the recording 404s and speech must not read French with another language.
  await page.evaluate(() => { speechSynthesis.voices = [{ lang: "en-US", name: "Samantha" }]; });
  await playButton.click();
  await page.getByText("Can’t play this number on this device.", { exact: false }).waitFor({ timeout: 5000 });
  check(await listenChoices.evaluateAll((buttons) => buttons.every((b) => b.disabled)), "Choices must lock while audio is unavailable");
  check(await page.getByText("Using your device’s French voice.", { exact: true }).count() === 0, "A device-voice notice must not sit next to the can't-play message");
  await page.evaluate(() => { speechSynthesis.voices = []; });
  await page.getByRole("button", { name: "Skip question" }).click();
  await page.getByText("Listen, then choose the number", { exact: true }).waitFor({ timeout: 5000 });
  await page.setViewportSize({ width: 390, height: 844 });
  check(await trigger.getAttribute("aria-label") === "Choose exercise: Listening → Number", "Selector does not show the listening exercise");
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Listening overflows on mobile");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await minimum.fill("5"); await maximum.fill("5");
  await page.getByRole("button", { name: "Apply Changes" }).click();
  await sidebar.getByRole("button", { name: /Number → Spelling/ }).click();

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
  await page.getByRole("button", { name: "Next question" }).click();
  await sidebar.getByRole("button", { name: /Spelling → Number/ }).click();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Long French prompt overflow at " + width);
  }
  await numberAnswer.fill("999999999999999"); await numberAnswer.press("Enter");
  await page.getByText("PERFECT", { exact: false }).waitFor();
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Long number reveal overflow");
  await checkDesktopEdges("Long number answer");
  await checkAnsweredGeometry("Long number answer");
  await page.getByRole("button", { name: "Next question" }).click();
  await sidebar.getByRole("button", { name: /Number → Spelling/ }).click();
  await page.setViewportSize({ width: 390, height: 600 });
  await trigger.click();
  await dialog.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
  const sheet = await dialog.boundingBox();
  check(sheet.y >= 0 && sheet.y + sheet.height <= 601, "Sheet exceeds short viewport");
  await page.keyboard.press("Escape");
  // Exercise actual controls with a silent/hanging device engine, never physical audio.
  await dialog.waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.reload();
  await minimum.fill("5"); await maximum.fill("5");
  await page.getByRole("button", { name: "Apply Changes" }).click();
  const errorNotice = page.getByText("Audio couldn’t play. Tap the audio button to try again.", { exact: true });
  for (const name of ["Lookup", "Number → Spelling", "Spelling → Number", "Listening → Number"]) {
    await sidebar.getByRole("button", { name, exact: true }).click();
    if (name === "Lookup") await lookup.fill("123");
    else if (name !== "Listening → Number") {
      const input = name === "Number → Spelling" ? answer : numberAnswer;
      await input.fill(name === "Number → Spelling" ? "wrong" : "0");await input.press("Enter");
      await page.locator("#answer-feedback").waitFor();
    }
    const playName = name === "Lookup" ? "Play lookup pronunciation" : name === "Listening → Number" ? "Play the number" : "Play answer pronunciation";
    await page.evaluate(() => { speechSynthesis.behavior = "hold"; });
    const before = await spokenCount();
    await page.getByRole("button", { name: playName, exact: true }).first().click();
    const stop = page.getByRole("button", { name: "Stop playback", exact: true }).first();
    await stop.waitFor();check(await stop.isEnabled(), "Stop must remain enabled in " + name);
    await page.waitForFunction((count) => speechSynthesis.spoken > count, before);
    const cancels = await page.evaluate(() => speechSynthesis.cancelled);
    // Retain an old callback to prove an engine calling after cancellation is harmless.
    await page.evaluate(() => { window.lateSpeechError = speechSynthesis.utterance.onerror; });
    if (name === "Number → Spelling") { await stop.focus(); await page.keyboard.press("Enter"); }
    else await stop.click();
    await page.getByRole("button", { name: playName, exact: true }).first().waitFor();
    check(await page.evaluate(() => speechSynthesis.cancelled) > cancels, "Stop must cancel the engine");
    await page.evaluate(() => window.lateSpeechError({ error: "synthesis-failed" }));
    check(await errorNotice.count() === 0, "Cancelling must not show an error");
    await speechToast.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: playName, exact: true }).first().click();
    await page.waitForFunction(() => Boolean(speechSynthesis.utterance?.onerror));
    await page.evaluate(() => speechSynthesis.utterance.onerror({ error: "synthesis-failed" }));
    await errorNotice.waitFor();
    check(await page.getByRole("button", { name: "Stop playback", exact: true }).count() === 0, "Failure must clear playback controls");
    check(await speechToast.count() === 0, "Failure must replace the success notice");
    if (name === "Lookup") check(await lookup.inputValue() === "123", "Failure lost lookup text");
    if (name === "Listening → Number") check(await page.getByRole("button", { name: "Skip question" }).isEnabled(), "Failed listening must allow Skip");
    await page.evaluate(() => { speechSynthesis.behavior = "normal"; });
    const retryName = name === "Listening → Number" ? "Retry the number" : playName;
    await page.getByRole("button", { name: retryName, exact: true }).first().click();
    await speechToast.waitFor();await errorNotice.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: playName, exact: true }).first().waitFor();
  }
  // A device that accepts speak but never emits any event must time out visibly on mobile.
  await sidebar.getByRole("button", { name: "Lookup", exact: true }).click();
  await page.setViewportSize({ width: 430, height: 932 });
  await page.evaluate(() => { speechSynthesis.behavior = "silent"; });
  await page.getByRole("button", { name: "Play lookup pronunciation" }).click();
  await page.getByRole("button", { name: "Stop playback" }).waitFor();
  await errorNotice.waitFor({ timeout: 12000 });
  check(await page.getByRole("button", { name: "Play lookup pronunciation" }).isEnabled(), "Silent device timeout must unlock retry");
  const errorBox = await errorNotice.locator("..").boundingBox();
  check(errorBox.x >= 0 && errorBox.x + errorBox.width <= 430, "Mobile playback error exceeds viewport");
  await page.evaluate(() => { speechSynthesis.behavior = "normal"; });
  await page.getByRole("button", { name: "Play lookup pronunciation" }).click();
  await speechToast.waitFor();await errorNotice.waitFor({ state: "hidden" });
  // Device identification only: the site cannot read the physical Silent Mode switch.
  const originalUA = await page.evaluate(() => navigator.userAgent);
  const soundHint = page.getByText("No sound? Turn off Silent Mode and check your volume.", { exact: true });
  check(await soundHint.count() === 0, "Non-Apple devices must not show a Silent Mode instruction");
  await page.evaluate(() => Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1" }));
  await page.getByRole("button", { name: "Play lookup pronunciation" }).waitFor();
  await page.getByRole("button", { name: "Play lookup pronunciation" }).click();
  await soundHint.waitFor();
  const hintText = await soundHint.locator("..").innerText();
  check(!/detected|is muted|undefined|\\[object|\\$\\{/.test(hintText), "A sound hint must not claim to detect mute state or contain unresolved text");
  const hintBox = await soundHint.locator("../..").boundingBox();
  check(hintBox.x >= 0 && hintBox.x + hintBox.width <= 430, "iPhone sound hint exceeds the viewport");
  await page.getByRole("button", { name: "Dismiss audio notice" }).click();
  await soundHint.waitFor({ state: "hidden" });
  await page.evaluate((value) => Object.defineProperty(navigator, "userAgent", { configurable: true, value }), originalUA);
  // Safe-area values are simulated; they do not claim an actual iPhone measurement.
  for (const inset of [0, 34]) {
    const safeArea = await page.addStyleTag({ content: ":root { --safe-area-bottom: " + inset + "px; }" });
    await trigger.click();await dialog.waitFor();
    await dialog.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
    const gap = await dialog.evaluate((node) => {
      const buttons = node.querySelectorAll('nav button');
      const lookup = buttons[buttons.length - 1];
      return node.getBoundingClientRect().bottom - lookup.getBoundingClientRect().bottom;
    });
    check(Math.abs(gap - (Math.max(16, inset) + 4)) < 1, "Sheet must add 4px beyond its safe-area floor: " + gap);
    await page.keyboard.press("Escape");await dialog.waitFor({ state: "hidden" });
    await safeArea.evaluate((node) => node.remove());
  }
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
