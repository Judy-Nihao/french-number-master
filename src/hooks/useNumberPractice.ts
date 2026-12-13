import { useFrenchSpeech } from "./useFrenchSpeech";
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useRef,
} from "react";
import { useReducedMotion } from "motion/react";
import confetti from "canvas-confetti";
import { getFrenchRepresentation } from "../utils/frenchConverter";
import { isNumberAnswerCorrect, isSpellingAnswerCorrect } from "../utils/answerCheck";
import { buildListeningChoices } from "../utils/listeningChoices";
import type {
  ExerciseMode,
  FeedbackState,
  PracticeMode,
  FrenchRepresentation,
} from "../types";

// Each exercise keeps its own question, draft and result, so switching never reveals an answer.
type ExerciseSession = {
  number: number | null;
  input: string;
  feedback: FeedbackState;
  // Listening only: the numbers offered, and whether neither recording nor French voice could play.
  choices: number[];
  unavailable: boolean;
};
const EXERCISES: readonly ExerciseMode[] = ["test", "number", "listen"];
const emptySession: ExerciseSession = { number: null, input: "", feedback: null, choices: [], unavailable: false };
const emptyPools = (): Record<ExerciseMode, number[]> => ({ test: [], number: [], listen: [] });

export const useNumberPractice = () => {
  const [keyboardHint, setKeyboardHint] = useState(false);
  // Composition alone is not an error: Latin accents may also use an IME.
  const hasNonLatinText = (value: string) =>
    /[^\p{Script=Latin}\p{M}\p{N}\p{P}\p{Z}\s]/u.test(value);
  const handleCompositionUpdate = (event: React.CompositionEvent) => {
    if (hasNonLatinText(event.data)) setKeyboardHint(true);
  };
  const dismissKeyboardHint = () => setKeyboardHint(false);

  const [minRange, setMinRange] = useState(0);
  const [maxRange, setMaxRange] = useState(20);
  const [tempMin, setTempMin] = useState<number | string>(0);
  const [tempMax, setTempMax] = useState<number | string>(20);
  const [sessions, setSessions] = useState<Record<ExerciseMode, ExerciseSession>>({
    test: emptySession,
    number: emptySession,
    listen: emptySession,
  });
  const [speechNotice, setSpeechNotice] = useState(0);
  const [speechError, setSpeechError] = useState(false);
  const speechNoticeSequence = useRef(0);
  const showAudioNotice = (failed: boolean) => {
    setSpeechError(failed);
    setSpeechNotice(++speechNoticeSequence.current);
  };
  const { isPlaying, speak, cancel, preload } = useFrenchSpeech({
    onFallback: () => showAudioNotice(false),
    onError: () => showAudioNotice(true),
  });
  const [lookupValue, setLookupValue] = useState<string>("");
  const [lookupResult, setLookupResult] = useState<FrenchRepresentation | null>(
    null,
  );
  const [mode, setMode] = useState<PracticeMode>("test");
  const exercise: ExerciseMode | null = mode === "lookup" ? null : mode;
  const session = exercise ? sessions[exercise] : emptySession;
  const { number: currentNumber, input: userInput, feedback, choices, unavailable } = session;
  const updateSession = useCallback(
    (target: ExerciseMode, patch: Partial<ExerciseSession>) =>
      setSessions((all) => ({ ...all, [target]: { ...all[target], ...patch } })),
    [],
  );
  // Next in Listening starts the new question's audio inside the click; keep that one playing.
  const autoplayRef = useRef<number | null>(null);
  useEffect(() => {
    if (autoplayRef.current !== null && autoplayRef.current === currentNumber) {
      autoplayRef.current = null;
      return;
    }
    cancel();
    setSpeechNotice(0);
    setSpeechError(false);
  }, [currentNumber, lookupValue, mode, cancel]);
  useEffect(() => {
    if (mode !== "lookup") {
      // The question is already known: use the entire answering time to load its audio.
      preload(currentNumber);
      return;
    }
    // Drop stale lookup audio immediately, but wait for a pause in typing before loading.
    preload(null);
    if (!lookupResult?.ipa) return;
    const timer = setTimeout(() => preload(Number(lookupValue)), 350);
    return () => clearTimeout(timer);
  }, [currentNumber, lookupValue, lookupResult, mode, preload]);
  const reducedMotion = useReducedMotion();
  const poolRef = useRef<Record<ExerciseMode, number[]>>(emptyPools());
  const lastNumberRef = useRef<Record<ExerciseMode, number | null>>({ test: null, number: null, listen: null });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const numberInputRef = useRef<HTMLInputElement>(null);
  const listenPlayRef = useRef<HTMLButtonElement>(null);
  const focusNextQuestionRef = useRef(false);

  const drawNumber = useCallback(
    (target: ExerciseMode) => {
      const rangeSize = maxRange - minRange + 1;
      if (rangeSize <= 0) return null;
      const last = lastNumberRef.current[target];

      // Use shuffle bag only for small ranges to avoid memory issues
      const USE_POOL_LIMIT = 5000;

      let nextNumber: number;
      if (rangeSize <= USE_POOL_LIMIT) {
        if (poolRef.current[target].length === 0) {
          const range = Array.from({ length: rangeSize }, (_, i) => i + minRange);
          for (let i = range.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [range[i], range[j]] = [range[j], range[i]];
          }
          if (range.length > 1 && range[range.length - 1] === last) {
            const first = range.pop()!;
            const second = range.pop()!;
            range.push(first);
            range.push(second);
          }
          poolRef.current[target] = range;
        }
        nextNumber = poolRef.current[target].pop()!;
      } else {
        // For huge ranges, just pick random
        do {
          nextNumber = Math.floor(Math.random() * rangeSize) + minRange;
        } while (nextNumber === last && rangeSize > 1);
      }
      lastNumberRef.current[target] = nextNumber;
      return nextNumber;
    },
    [minRange, maxRange],
  );

  const generateRandomNumber = useCallback(
    (target: ExerciseMode) => {
      cancel();
      const nextNumber = drawNumber(target);
      if (nextNumber === null) return null;
      setKeyboardHint(false);
      updateSession(target, {
        number: nextNumber,
        input: "",
        feedback: null,
        choices: target === "listen" ? buildListeningChoices(nextNumber, minRange, maxRange) : [],
        unavailable: false,
      });
      return nextNumber;
    },
    [drawNumber, cancel, updateSession, minRange, maxRange],
  );

  // A new range restarts every exercise so no stale question survives outside it.
  useEffect(() => {
    EXERCISES.forEach(generateRandomNumber);
  }, [generateRandomNumber]);

  useLayoutEffect(() => {
    if (!focusNextQuestionRef.current) return;
    focusNextQuestionRef.current = false;
    // Restore focus only after an explicit Next action, once the field is enabled again.
    const target = mode === "listen" ? listenPlayRef : mode === "number" ? numberInputRef : inputRef;
    target.current?.focus({ preventScroll: true });
  }, [currentNumber, feedback, mode]);

  // Listening must hear real French: no recording and no French voice means "can't play".
  const stopAudio = () => {
    cancel();
    setSpeechNotice(0);
    setSpeechError(false);
  };
  const clearAudioNotice = () => {
    setSpeechNotice(0);
    setSpeechError(false);
  };
  const speakListening = (number: number) => {
    clearAudioNotice();
    updateSession("listen", { unavailable: false });
    speak(number, getFrenchRepresentation(number).word, {
      rate: 0.9,
      resume: true,
      requireFrenchVoice: true,
      onUnavailable: () => {
        updateSession("listen", { unavailable: true });
        // A lingering "using your device's voice" notice would contradict "can't play".
        setSpeechNotice(0);
      },
    });
  };

  const handleNextQuestion = () => {
    if (!exercise) return;
    focusNextQuestionRef.current = true;
    const next = generateRandomNumber(exercise);
    // The click is a user gesture, so the new question may start playing right away.
    if (exercise === "listen" && next !== null) {
      autoplayRef.current = next;
      speakListening(next);
    }
  };

  // Every typed field shares one gate: accept allowed text and clear the keyboard hint,
  // or keep the old value and show the hint when another script (e.g. Chinese IME) slipped in.
  const acceptInput = (value: string, allowed: RegExp, apply: (value: string) => void) => {
    if (allowed.test(value)) {
      setKeyboardHint(false);
      apply(value);
    } else if (hasNonLatinText(value)) {
      setKeyboardHint(true);
    }
  };
  const DIGITS = /^\d*$/;

  const handleLookup = (e: React.ChangeEvent<HTMLInputElement>) =>
    acceptInput(e.target.value, DIGITS, (val) => {
      setLookupValue(val);
      if (val === "") return setLookupResult(null);
      const num = parseInt(val);
      setLookupResult(
        num <= 999999999999999
          ? getFrenchRepresentation(num)
          : { word: "Trop grand / Too large", ipa: "" },
      );
    });

  const playLookupAudio = () => {
    if (isPlaying) return stopAudio();
    clearAudioNotice();
    if (lookupResult?.ipa) speak(Number(lookupValue), lookupResult.word);
  };

  const handleRangeInput =
    (setter: React.Dispatch<React.SetStateAction<number | string>>) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      acceptInput(e.target.value, DIGITS, setter);

  const handleAnswerInput = (
    e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>,
  ) => {
    if (!exercise) return;
    // Spelling: French letters, spaces, hyphens and accents only, which blocks Chinese input.
    // Number: plain digits only; signs, decimals and separators are never valid answers.
    const allowed =
      exercise === "number" ? DIGITS : /^[a-zA-Z0-9\s\-éàèêëîïôûùçÉÀÈÊËÎÏÔÛÙÇ]*$/;
    acceptInput(e.target.value, allowed, (input) => updateSession(exercise, { input }));
  };

  const handleUpdateRange = () => {
    const valMin = typeof tempMin === "string" ? parseInt(tempMin) : tempMin;
    const valMax = typeof tempMax === "string" ? parseInt(tempMax) : tempMax;

    const newMin = Math.max(
      0,
      Math.min(isNaN(valMin) ? 0 : valMin, 999999999999999),
    );
    const newMax = Math.max(
      0,
      Math.min(isNaN(valMax) ? 100 : valMax, 999999999999999),
    );

    if (newMin <= newMax) {
      setMinRange(newMin);
      setMaxRange(newMax);
      setTempMin(newMin);
      setTempMax(newMax);
    } else {
      // Swap if min > max
      setMinRange(newMax);
      setMaxRange(newMin);
      setTempMin(newMax);
      setTempMax(newMin);
    }
    // 重置 pool 以適應新範圍
    poolRef.current = emptyPools();
  };

  const recordResult = (target: ExerciseMode, correct: boolean) => {
    if (correct) {
      updateSession(target, { feedback: "correct" });
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        // Use the library's vivid multicolor palette for celebration, independently of the UI theme.
        disableForReducedMotion: true,
      });
    } else {
      updateSession(target, { feedback: "incorrect" });
    }
  };

  const handleCheck = () => {
    if (!exercise || exercise === "listen" || currentNumber === null || !userInput.trim()) return;
    recordResult(
      exercise,
      exercise === "number"
        ? isNumberAnswerCorrect(userInput, currentNumber)
        : isSpellingAnswerCorrect(userInput, getFrenchRepresentation(currentNumber).word),
    );
  };

  // Listening: the chosen number is the answer; it locks once chosen or when audio is unavailable.
  const handleChoose = (choice: number) => {
    if (exercise !== "listen" || currentNumber === null || feedback !== null || unavailable) return;
    updateSession("listen", { input: String(choice) });
    recordResult("listen", choice === currentNumber);
  };

  const playAudio = () => {
    if (isPlaying) return stopAudio();
    clearAudioNotice();
    if (currentNumber === null) return;
    if (mode === "listen") return speakListening(currentNumber);
    speak(currentNumber, getFrenchRepresentation(currentNumber).word, {
      rate: 0.9,
      resume: true,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (feedback !== null) {
        handleNextQuestion();
      } else {
        handleCheck();
      }
    }
  };

  return {
    hasPendingRange:
      tempMin === "" ||
      tempMax === "" ||
      Number(tempMin) !== minRange ||
      Number(tempMax) !== maxRange,
    keyboardHint,
    handleCompositionUpdate,
    dismissKeyboardHint,
    minRange,
    maxRange,
    tempMin,
    tempMax,
    currentNumber,
    userInput,
    feedback,
    isPlaying,
    speechNotice,
    speechError,
    lookupValue,
    lookupResult,
    mode,
    setMode,
    reducedMotion,
    inputRef,
    numberInputRef,
    listenPlayRef,
    choices,
    unavailable,
    handleChoose,
    handleNextQuestion,
    handleLookup,
    playLookupAudio,
    handleRangeInput,
    setTempMin,
    setTempMax,
    handleAnswerInput,
    handleUpdateRange,
    handleCheck,
    playAudio,
    handleKeyDown,
  };
};

export type PracticeController = ReturnType<typeof useNumberPractice>;
