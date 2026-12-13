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
  let failures = 0;
  let cancellations = 0;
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
      cancel: () => { cancellations += 1; }, getVoices: () => voices,
      speak: (utterance: unknown) => { spoken.push(utterance); },
    } },
    setTimeout: (callback: () => void, delay: number) => {
      timers.set(++timerId, { callback, delay });
      return timerId;
    },
    clearTimeout: (id: number) => { timers.delete(id); },
  });
  const speech = module.exports.useFrenchSpeech({ onFallback: () => { fallbackNotices += 1; }, onError: () => { failures += 1; } });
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
    failures: () => failures,
    cancellations: () => cancellations,
    pendingTimers: () => timers.size,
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
  h.spoken[0].onstart();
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

test("a load timeout notifies once only after device speech starts", () => {
  const h = createHarness();
  h.speech.speak(14, "quatorze");
  const staleError = h.audios[0].onerror;
  h.runTimers(3000);
  staleError();
  assert.equal(h.fallbackNotices(), 0);
  h.runTimers(50);
  assert.equal(h.spoken.length, 1);
  assert.equal(h.fallbackNotices(), 0);
  h.spoken[0].onstart();
  h.spoken[0].onstart();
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
  // All modes now report missing French voices rather than quietly reading another language.
  const other = createHarness({ voices: [{ lang: "en-US", name: "Samantha" }] });
  fallBackToSpeech(other);
  assert.equal(other.spoken.length, 0);
  assert.equal(other.failures(), 1);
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

test("device speech that never starts times out, clears busy state and can be retried", () => {
  const h = createHarness();
  fallBackToSpeech(h);
  assert.equal(h.isPlaying(), true);
  h.runTimers(5000);
  assert.equal(h.isPlaying(), false, "an engine that never calls back must not trap the user");
  assert.equal(h.failures(), 1);
  assert.equal(h.pendingTimers(), 0);
  h.speech.speak(14, "quatorze");
  assert.equal(h.isPlaying(), true, "a fresh tap must be accepted");
});

test("device fallback notice waits for the engine to report start", () => {
  const h = createHarness();
  fallBackToSpeech(h);
  assert.equal(h.fallbackNotices(), 0, "sending speak is not proof of playback");
  h.spoken[0].onstart();
  assert.equal(h.fallbackNotices(), 1);
});

test("silent cancellation detaches callbacks, clears timers and allows cached replay", () => {
  const h = createHarness();
  h.speech.speak(14, "quatorze");
  const audio = h.audios[0];
  const lateEnd = audio.onended, lateError = audio.onerror, latePlaying = audio.onplaying;
  h.speech.cancel();
  assert.equal(h.isPlaying(), false);
  assert.equal(h.pendingTimers(), 0);
  h.speech.speak(14, "quatorze");
  lateEnd(); lateError(); latePlaying();
  assert.equal(h.isPlaying(), true, "old events must not stop the new request");
  assert.equal(audio.plays, 2);
  assert.equal(h.audios.length, 1, "cancellation preserves a healthy recording for replay");
  assert.equal(h.failures(), 0);
  audio.onended();
  assert.equal(h.pendingTimers(), 0);
});

test("device playback that starts but never ends is bounded and reported once", () => {
  const h = createHarness();
  fallBackToSpeech(h);
  const lateStart = h.spoken[0].onstart, lateEnd = h.spoken[0].onend, lateError = h.spoken[0].onerror;
  h.spoken[0].onstart();
  h.runTimers(5000);
  assert.equal(h.isPlaying(), true, "starting clears the start deadline");
  h.runTimers(60000);
  assert.equal(h.isPlaying(), false);
  assert.equal(h.failures(), 1);
  assert.equal(h.pendingTimers(), 0);
  lateStart(); lateEnd(); lateError({ error: "synthesis-failed" });
  assert.equal(h.failures(), 1);
  assert.equal(h.fallbackNotices(), 1);
});

test("manual retry after device timeout speaks directly and ignores the old utterance", () => {
  const h = createHarness();
  fallBackToSpeech(h);
  const lateEnd = h.spoken[0].onend, lateError = h.spoken[0].onerror;
  h.runTimers(5000);
  h.speech.speak(14, "quatorze");
  assert.equal(h.spoken.length, 2, "the next tap invokes speech without a delayed callback");
  assert.equal(h.audios.length, 1, "device retry must not start another recording load");
  lateEnd(); lateError({ error: "synthesis-failed" });
  assert.equal(h.isPlaying(), true);
  h.spoken[1].onstart();h.spoken[1].onend();
  assert.equal(h.isPlaying(), false);
  assert.equal(h.failures(), 1);
  assert.equal(h.pendingTimers(), 0);
});

test("cancelling a queued or started device utterance is silent and stale events cannot restart it", () => {
  for (const started of [false, true]) {
    const h = createHarness();fallBackToSpeech(h);
    const u = h.spoken[0], lateStart = u.onstart, lateError = u.onerror;
    if (started) u.onstart();
    h.speech.cancel();lateStart();lateError({ error: "synthesis-failed" });
    h.runTimers(5000);h.runTimers(60000);
    assert.equal(h.isPlaying(), false);
    assert.equal(h.failures(), 0);
    assert.equal(h.pendingTimers(), 0);
    assert.ok(h.cancellations() > 0);
  }
});

test("recording stall falls back once, then a silent device engine releases the controls", () => {
  const h = createHarness();h.speech.speak(14, "quatorze");
  const a = h.audios[0];a.onplaying();
  a.ontimeupdate(); // No advancing currentTime must not be treated as progress.
  h.runTimers(10000);h.runTimers(50);
  assert.equal(h.spoken.length, 1);
  h.runTimers(5000);h.runTimers(60000);
  assert.equal(h.isPlaying(), false);
  assert.equal(h.failures(), 1);
  assert.equal(h.pendingTimers(), 0);
});

test("the recording completion cap clears a still-running source and allows a fresh attempt", () => {
  const h = createHarness();h.speech.speak(14, "quatorze");
  h.audios[0].onplaying();
  h.audios[0].currentTime = 1;h.audios[0].ontimeupdate();
  h.runTimers(60000);
  assert.equal(h.isPlaying(), false);assert.equal(h.failures(), 1);
  assert.equal(h.pendingTimers(), 0);assert.equal(h.audios[0].src, "");
  h.speech.speak(14, "quatorze");assert.equal(h.audios.length, 2);
});

test("normal completion of the longest supported French number clears all guards", () => {
  const h = createHarness();const word = getFrenchRepresentation(999999999999999).word;
  h.speech.speak(999999999999999, word, { rate: 0.9 });
  h.audios[0].onerror();h.runTimers(50);
  assert.equal(h.spoken[0].text, word);assert.equal(h.spoken[0].rate, 0.9);
  h.spoken[0].onstart();h.spoken[0].onend();h.runTimers(60000);
  assert.equal(h.failures(), 0);assert.equal(h.pendingTimers(), 0);
});

test("duplicate play attempts and unmount cannot leave device work behind", () => {
  const h = createHarness();fallBackToSpeech(h);
  h.speech.speak(15, "quinze");assert.equal(h.spoken.length, 1);
  h.unmount();h.runTimers(5000);h.runTimers(60000);
  assert.equal(h.isPlaying(), false);assert.equal(h.pendingTimers(), 0);
  assert.equal(h.failures(), 0);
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
  let speechCallbacks: any;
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
      if (name === "./useFrenchSpeech") return { useFrenchSpeech: (callbacks: any) => { speechCallbacks = callbacks; return speech; } };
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
    setPlaying: (playing: boolean) => { speech.isPlaying = playing; },
    failSpeech: () => speechCallbacks.onError(),
    startSpeech: () => speechCallbacks.onFallback(),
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


test("all four modes can stop playback and recover notices without losing input", () => {
  for (const mode of ["test", "number", "listen", "lookup"]) {
    const h = createPracticeHarness();let c = h.render();c.setMode(mode);c = h.render();
    if (mode === "lookup") c.handleLookup({ target: { value: "123" } });
    else if (mode !== "listen") c.handleAnswerInput({ target: { value: mode === "test" ? "bonjour" : "123" } });
    c = h.render();const draft = mode === "lookup" ? c.lookupValue : c.userInput;
    h.failSpeech();c = h.render();assert.equal(c.speechError, true);const first = c.speechNotice;
    h.setPlaying(true);c = h.render();const cancels = h.cancels();
    if (mode === "lookup") c.playLookupAudio();else c.playAudio();
    c = h.render();assert.ok(h.cancels() > cancels);assert.equal(c.speechNotice, 0);
    assert.equal(mode === "lookup" ? c.lookupValue : c.userInput, draft);
    h.setPlaying(false);c = h.render();
    if (mode === "lookup") c.playLookupAudio();else c.playAudio();
    h.failSpeech();c = h.render();assert.ok(c.speechNotice > first, "repeated errors must retrigger dismissed notices");
    h.startSpeech();c = h.render();assert.equal(c.speechError, false);
  }
});


test("late lookup preloading of the same number must not cancel device playback", () => {
  const h = createHarness();fallBackToSpeech(h);
  h.spoken[0].onstart();const cancels = h.cancellations();
  h.speech.preload(14);
  assert.equal(h.isPlaying(), true, "a pending lookup debounce must not interrupt the clicked audio");
  assert.equal(h.cancellations(), cancels);
  assert.equal(h.audios.length, 1);
  h.spoken[0].onend();assert.equal(h.pendingTimers(), 0);
});
