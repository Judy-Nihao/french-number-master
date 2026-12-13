import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { getFrenchRepresentation } from "../src/utils/frenchConverter";
import * as answerCheck from "../src/utils/answerCheck";
import * as listeningChoices from "../src/utils/listeningChoices";

// Exercise the real hook's media lifecycle without network, audio hardware, or paid APIs.
// These tests use one render; React refs/state and effect cleanup are boundary doubles.
type Voice = { lang: string; name: string };
const createHarness = ({ voices = [] as Voice[], noSynth = false } = {}) => {
  const audios: any[] = [];
  const spoken: any[] = [];
  const cleanups: (() => void)[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>();
  let timerId = 0;
  let playing = false;
  let fallbackNotices = 0;
  const audioConstructor = new Proxy(Object, {
    construct: (_target, args) => {
      const audio = {
        src: args[0] ?? "", preload: "metadata", currentTime: 0,
        error: null, playbackRate: 1, preservesPitch: false,
        onended: null, onerror: null, onplaying: null,
        loads: 0, plays: 0, pauses: 0, rejection: null,
        load: () => { audio.loads += 1; },
        play: () => {
          audio.plays += 1;
          return audio.rejection ? Promise.reject(audio.rejection) : Promise.resolve();
        },
        pause: () => { audio.pauses += 1; },
        removeAttribute: () => { audio.src = ""; },
      };
      audios.push(audio);
      return audio;
    },
  });
  const module = { exports: {} as any };
  const code = ts.transpileModule(
    readFileSync(new URL("../src/hooks/useFrenchSpeech.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  runInNewContext(code, {
    exports: module.exports,
    require: () => ({
      useRef: (current: unknown) => ({ current }),
      useCallback: (callback: unknown) => callback,
      useState: () => [false, (value: boolean) => { playing = value; }],
      useEffect: (effect: () => (() => void)) => { cleanups.push(effect()); },
    }),
    Audio: audioConstructor,
    DOMException,
    SpeechSynthesisUtterance: new Proxy(Object, {
      construct: (_target, [text]) => ({ text }),
    }),
    window: noSynth ? {} : { speechSynthesis: {
      cancel: () => {}, getVoices: () => voices,
      speak: (utterance: unknown) => { spoken.push(utterance); },
    } },
    setTimeout: (callback: () => void, delay: number) => {
      timers.set(++timerId, { callback, delay });
      return timerId;
    },
    clearTimeout: (id: number) => { timers.delete(id); },
  });
  const speech = module.exports.useFrenchSpeech({ onFallback: () => { fallbackNotices += 1; } });
  const runTimers = (delay: number) => {
    for (const [id, timer] of [...timers]) {
      if (timer.delay !== delay) continue;
      timers.delete(id);
      timer.callback();
    }
  };
  return {
    speech, audios, spoken, runTimers,
    isPlaying: () => playing,
    fallbackNotices: () => fallbackNotices,
    unmount: () => { cleanups.forEach((cleanup) => cleanup?.()); },
  };
};

test("preload requests the current recording silently, and playback/replay reuse it", () => {
  const h = createHarness();
  h.speech.preload(14);
  assert.equal(h.audios.length, 1);
  const audio = h.audios[0];
  assert.ok(audio.src.endsWith("/14.mp3"));
  assert.equal(audio.preload, "auto");
  assert.equal(audio.loads, 1);
  assert.equal(audio.plays, 0);
  assert.equal(h.fallbackNotices(), 0);
  assert.equal(h.isPlaying(), false);
  h.speech.preload(14);
  h.speech.speak(14, "quatorze", { rate: 0.9 });
  assert.equal(h.audios.length, 1);
  assert.equal(audio.plays, 1);
  assert.equal(audio.playbackRate, 0.9);
  audio.currentTime = 1;
  audio.onended();
  assert.equal(h.isPlaying(), false);
  h.speech.speak(14, "quatorze");
  assert.equal(h.audios.length, 1);
  assert.equal(audio.loads, 1);
  assert.equal(audio.currentTime, 0);
  assert.equal(audio.plays, 2);
  assert.equal(h.fallbackNotices(), 0);
});

test("changing the target releases the previous recording; unmount releases the last one", () => {
  const h = createHarness();
  h.speech.preload(14);
  h.speech.speak(14, "quatorze");
  const staleError = h.audios[0].onerror;
  h.speech.preload(15);
  assert.equal(h.audios[0].src, "");
  assert.ok(h.audios[0].pauses > 0);
  assert.ok(h.audios[1].src.endsWith("/15.mp3"));
  staleError();
  h.runTimers(50);
  assert.equal(h.spoken.length, 0);
  h.unmount();
  assert.equal(h.audios[1].src, "");
});

test("failed preload retries on click, then falls back once on media failure", async () => {
  const h = createHarness();
  h.speech.preload(14);
  h.audios[0].error = { code: 2 };
  h.speech.speak(14, "quatorze");
  assert.equal(h.audios.length, 2);
  const audio = h.audios[1];
  audio.onerror();
  h.runTimers(3000);
  h.runTimers(50);
  assert.equal(h.spoken.length, 1);
  assert.equal(h.spoken[0].text, "quatorze");
  assert.equal(h.spoken[0].lang, "fr-FR");
  assert.equal(h.fallbackNotices(), 1);
  assert.ok(audio.pauses > 0);
  h.spoken[0].onend();
  assert.equal(h.isPlaying(), false);
});

test("a stalled load falls back, and cancel prevents delayed speech", () => {
  const h = createHarness();
  h.speech.speak(14, "quatorze");
  h.runTimers(3000);
  h.speech.cancel();
  h.runTimers(50);
  assert.equal(h.spoken.length, 0);
  assert.equal(h.isPlaying(), false);
  assert.equal(h.fallbackNotices(), 0);
});

test("a load timeout notifies once when device speech is requested", () => {
  const h = createHarness();
  h.speech.speak(14, "quatorze");
  const staleError = h.audios[0].onerror;
  h.runTimers(3000);
  staleError();
  assert.equal(h.fallbackNotices(), 0);
  h.runTimers(50);
  assert.equal(h.spoken.length, 1);
  assert.equal(h.fallbackNotices(), 1);
});

test("successful playback clears the load timeout", () => {
  const h = createHarness();
  h.speech.speak(14, "quatorze");
  h.audios[0].onplaying();
  h.runTimers(3000);
  h.runTimers(50);
  assert.equal(h.spoken.length, 0);
  assert.equal(h.fallbackNotices(), 0);
});

test("browser playback blocking allows another tap without speech fallback", async () => {
  const h = createHarness();
  h.speech.preload(14);
  h.audios[0].rejection = new DOMException("Gesture required", "NotAllowedError");
  h.speech.speak(14, "quatorze");
  await Promise.resolve();
  assert.equal(h.isPlaying(), false);
  h.runTimers(3000);
  h.runTimers(50);
  assert.equal(h.spoken.length, 0);
});

// Device speech: a fixed preference order, and Listening must know when nothing can play.
const fallBackToSpeech = (h: ReturnType<typeof createHarness>, options = {}) => {
  h.speech.speak(14, "quatorze", options);
  h.audios.at(-1).onerror();
  h.runTimers(50);
};

test("device speech prefers Google, then Natural, then Female, then any French voice", () => {
  const amelie = { lang: "fr-FR", name: "Amélie" };
  const female = { lang: "fr-FR", name: "French Female" };
  const natural = { lang: "fr-FR", name: "Microsoft Denise Online (Natural)" };
  const google = { lang: "fr-FR", name: "Google français" };
  const pick = (voices: Voice[]) => { const h = createHarness({ voices }); fallBackToSpeech(h); return h.spoken[0].voice; };
  assert.equal(pick([amelie, female, natural, google]), google);
  assert.equal(pick([amelie, female, natural]), natural);
  assert.equal(pick([amelie, female]), female);
  assert.equal(pick([{ lang: "en-US", name: "Google US English" }, amelie]), amelie);
});

test("requiring a French voice reports unavailable instead of reading with another language", () => {
  let unavailable = 0;
  const h = createHarness({ voices: [{ lang: "en-US", name: "Samantha" }] });
  fallBackToSpeech(h, { requireFrenchVoice: true, onUnavailable: () => { unavailable += 1; } });
  assert.equal(h.spoken.length, 0);
  assert.equal(unavailable, 1);
  assert.equal(h.fallbackNotices(), 0);
  assert.equal(h.isPlaying(), false);
  // Other exercises keep the old behaviour: the browser still reads it.
  const other = createHarness({ voices: [{ lang: "en-US", name: "Samantha" }] });
  fallBackToSpeech(other);
  assert.equal(other.spoken.length, 1);
});

test("an empty voice list (not loaded yet) still lets the browser read in fr-FR", () => {
  let unavailable = 0;
  const h = createHarness();
  fallBackToSpeech(h, { requireFrenchVoice: true, onUnavailable: () => { unavailable += 1; } });
  assert.equal(h.spoken.length, 1);
  assert.equal(h.spoken[0].lang, "fr-FR");
  assert.equal(unavailable, 0);
});

test("no speech engine or a speech error reports unavailable; a cancelled utterance does not", () => {
  let unavailable = 0;
  const onUnavailable = () => { unavailable += 1; };
  fallBackToSpeech(createHarness({ noSynth: true }), { requireFrenchVoice: true, onUnavailable });
  assert.equal(unavailable, 1);
  const h = createHarness({ voices: [{ lang: "fr-FR", name: "Amélie" }] });
  fallBackToSpeech(h, { requireFrenchVoice: true, onUnavailable });
  h.spoken[0].onerror({ error: "synthesis-failed" });
  assert.equal(unavailable, 2);
  const cancelled = createHarness({ voices: [{ lang: "fr-FR", name: "Amélie" }] });
  fallBackToSpeech(cancelled, { requireFrenchVoice: true, onUnavailable });
  cancelled.spoken[0].onerror({ error: "interrupted" });
  assert.equal(unavailable, 2);
});

// A small render/effect runner tests the controller's actual preload triggers.
const createPracticeHarness = () => {
  const slots: any[] = [];
  const effects: (() => void)[] = [];
  const timers = new Map<number, () => void>();
  const preloaded: (number | null)[] = [];
  let cursor = 0;
  let dirty = false;
  let timerId = 0;
  const sameDeps = (a: unknown[], b: unknown[]) =>
    a?.length === b?.length && a.every((value, index) => Object.is(value, b[index]));
  const useEffect = (effect: () => (() => void) | void, deps: unknown[]) => {
    const index = cursor++;
    const previous = slots[index];
    if (previous && sameDeps(previous.deps, deps)) return;
    effects.push(() => {
      previous?.cleanup?.();
      slots[index] = { deps, cleanup: effect() };
    });
  };
  const react = {
    useState: (initial: unknown) => {
      const index = cursor++;
      slots[index] ??= { value: initial };
      // Match React: functional updates receive the latest committed value.
      return [slots[index].value, (update: unknown) => {
        const value = typeof update === "function" ? update(slots[index].value) : update;
        if (Object.is(slots[index].value, value)) return;
        slots[index].value = value;
        dirty = true;
      }];
    },
    useRef: (current: unknown) => {
      const index = cursor++;
      return slots[index] ??= { current };
    },
    useCallback: (callback: unknown, deps: unknown[]) => {
      const index = cursor++;
      if (!slots[index] || !sameDeps(slots[index].deps, deps)) {
        slots[index] = { callback, deps };
      }
      return slots[index].callback;
    },
    useEffect,
    useLayoutEffect: useEffect,
  };
  const spoken: { number: number; options: any }[] = [];
  let cancels = 0;
  const speech = {
    isPlaying: false,
    cancel: () => { cancels += 1; },
    speak: (number: number, _word: string, options: any) => { spoken.push({ number, options }); },
    preload: (number: number | null) => { preloaded.push(number); },
  };
  const module = { exports: {} as any };
  const code = ts.transpileModule(
    readFileSync(new URL("../src/hooks/useNumberPractice.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } },
  ).outputText;
  runInNewContext(code, {
    exports: module.exports,
    require: (name: string) => {
      if (name === "react") return react;
      if (name === "./useFrenchSpeech") return { useFrenchSpeech: () => speech };
      if (name === "motion/react") return { useReducedMotion: () => true };
      if (name === "canvas-confetti") return () => {};
      if (name === "../utils/frenchConverter") return { getFrenchRepresentation };
      if (name === "../utils/answerCheck") return answerCheck;
      if (name === "../utils/listeningChoices") return listeningChoices;
      throw new Error(`Unexpected module: ${name}`);
    },
    setTimeout: (callback: () => void) => { timers.set(++timerId, callback); return timerId; },
    clearTimeout: (id: number) => { timers.delete(id); },
  });
  let controller: any;
  const render = () => {
    let attempts = 0;
    do {
      assert.ok(attempts++ < 20, "controller effects must settle");
      dirty = false;
      cursor = 0;
      controller = module.exports.useNumberPractice();
      effects.splice(0).forEach((effect) => effect());
    } while (dirty);
    return controller;
  };
  return {
    render, preloaded, spoken, cancels: () => cancels,
    flushTimers: () => {
      for (const [id, callback] of [...timers]) {
        timers.delete(id);
        callback();
      }
    },
  };
};

test("practice preloads on question display, without waiting for or repeating on answer input", () => {
  const h = createPracticeHarness();
  let controller = h.render();
  assert.equal(h.preloaded.at(-1), controller.currentNumber);
  const count = h.preloaded.length;
  controller.handleAnswerInput({ target: { value: "qu" } });
  controller = h.render();
  assert.equal(h.preloaded.length, count);
  const previous = controller.currentNumber;
  controller.handleNextQuestion();
  controller = h.render();
  assert.notEqual(controller.currentNumber, previous);
  assert.equal(h.preloaded.at(-1), controller.currentNumber);
});

test("lookup preloads only the final valid value after typing pauses; mode switch cancels it", () => {
  const h = createPracticeHarness();
  let controller = h.render();
  controller.setMode("lookup");
  controller = h.render();
  h.preloaded.length = 0;
  controller.handleLookup({ target: { value: "1" } });
  controller = h.render();
  controller.handleLookup({ target: { value: "14" } });
  controller = h.render();
  assert.ok(h.preloaded.every((number) => number === null));
  h.flushTimers();
  assert.deepEqual(h.preloaded.filter((number) => number !== null), [14]);
  controller.handleLookup({ target: { value: "15" } });
  controller = h.render();
  controller.setMode("test");
  h.render();
  const countAfterModeSwitch = h.preloaded.length;
  h.flushTimers();
  assert.equal(h.preloaded.length, countAfterModeSwitch);
});

test("Spelling → Number preloads its own question and keeps a separate draft", () => {
  const h = createPracticeHarness();
  let controller = h.render();
  controller.handleAnswerInput({ target: { value: "qu" } });
  controller = h.render();
  const spellingNumber = controller.currentNumber;
  controller.setMode("number");
  controller = h.render();
  assert.equal(controller.userInput, "");
  assert.equal(h.preloaded.at(-1), controller.currentNumber);
  controller.handleAnswerInput({ target: { value: "-1" } });
  controller = h.render();
  assert.equal(controller.userInput, "", "signs are not digits");
  controller.handleAnswerInput({ target: { value: "0" + controller.currentNumber } });
  controller = h.render();
  controller.handleCheck();
  controller = h.render();
  assert.equal(controller.feedback, "correct");
  controller.setMode("test");
  controller = h.render();
  assert.equal(controller.userInput, "qu");
  assert.equal(controller.feedback, null);
  assert.equal(controller.currentNumber, spellingNumber);
});

test("Listening: Next plays the new question and the question change does not cancel it", () => {
  const h = createPracticeHarness();
  let controller = h.render();
  controller.setMode("listen");
  controller = h.render();
  assert.ok(controller.choices.length === 4 && controller.choices.includes(controller.currentNumber));
  assert.equal(h.spoken.length, 0, "the first question waits for a tap");
  controller.handleChoose(controller.choices.find((n: number) => n !== controller.currentNumber));
  controller = h.render();
  assert.equal(controller.feedback, "incorrect");
  controller.handleChoose(controller.currentNumber);
  controller = h.render();
  assert.equal(controller.feedback, "incorrect", "choices lock after the first answer");
  const previous = controller.currentNumber;
  controller.handleNextQuestion();
  const cancelsAfterClick = h.cancels();
  controller = h.render();
  assert.notEqual(controller.currentNumber, previous);
  assert.equal(h.spoken.at(-1)?.number, controller.currentNumber);
  assert.equal(h.spoken.at(-1)?.options.requireFrenchVoice, true);
  assert.equal(h.cancels(), cancelsAfterClick, "the new audio is not cancelled by the question change");
});

test("Listening: unavailable audio locks the choices until Skip", () => {
  const h = createPracticeHarness();
  let controller = h.render();
  controller.setMode("listen");
  controller = h.render();
  controller.playAudio();
  h.spoken.at(-1)?.options.onUnavailable();
  controller = h.render();
  assert.equal(controller.unavailable, true);
  controller.handleChoose(controller.currentNumber);
  controller = h.render();
  assert.equal(controller.feedback, null, "no answer while audio is unavailable");
  controller.handleNextQuestion();
  controller = h.render();
  assert.equal(controller.unavailable, false);
});
