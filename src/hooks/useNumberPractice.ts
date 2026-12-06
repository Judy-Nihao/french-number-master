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
};
const EXERCISES: readonly ExerciseMode[] = ["test", "number"];
const emptySession: ExerciseSession = { number: null, input: "", feedback: null };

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
  });
  const [speechNotice, setSpeechNotice] = useState(0);
  const { isPlaying, speak, cancel, preload } = useFrenchSpeech({
    onFallback: () => setSpeechNotice((notice) => notice + 1),
  });
  const [lookupValue, setLookupValue] = useState<string>("");
  const [lookupResult, setLookupResult] = useState<FrenchRepresentation | null>(
    null,
  );
  const [mode, setMode] = useState<PracticeMode>("test");
  const exercise: ExerciseMode | null = mode === "lookup" ? null : mode;
  const session = exercise ? sessions[exercise] : emptySession;
  const { number: currentNumber, input: userInput, feedback } = session;
  const updateSession = useCallback(
    (target: ExerciseMode, patch: Partial<ExerciseSession>) =>
      setSessions((all) => ({ ...all, [target]: { ...all[target], ...patch } })),
    [],
  );
  useEffect(() => {
    cancel();
    setSpeechNotice(0);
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
  const poolRef = useRef<Record<ExerciseMode, number[]>>({ test: [], number: [] });
  const lastNumberRef = useRef<Record<ExerciseMode, number | null>>({ test: null, number: null });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const numberInputRef = useRef<HTMLInputElement>(null);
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
      if (nextNumber === null) return;
      setKeyboardHint(false);
      updateSession(target, { number: nextNumber, input: "", feedback: null });
    },
    [drawNumber, cancel, updateSession],
  );

  // A new range restarts every exercise so no stale question survives outside it.
  useEffect(() => {
    EXERCISES.forEach(generateRandomNumber);
  }, [generateRandomNumber]);

  useLayoutEffect(() => {
    if (!focusNextQuestionRef.current) return;
    focusNextQuestionRef.current = false;
    // Restore focus only after an explicit Next action, once the field is enabled again.
    (mode === "number" ? numberInputRef : inputRef).current?.focus({
      preventScroll: true,
    });
  }, [currentNumber, feedback, mode]);

  const handleNextQuestion = () => {
    if (!exercise) return;
    focusNextQuestionRef.current = true;
    generateRandomNumber(exercise);
  };

  const handleLookup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === "" || /^\d+$/.test(val)) {
      setKeyboardHint(false);
      setLookupValue(val);
      if (val !== "") {
        const num = parseInt(val);
        if (num <= 999999999999999) {
          setLookupResult(getFrenchRepresentation(num));
        } else {
          setLookupResult({ word: "Trop grand / Too large", ipa: "" });
        }
      } else {
        setLookupResult(null);
      }
    } else if (hasNonLatinText(val)) {
      setKeyboardHint(true);
    }
  };

  const playLookupAudio = () => {
    if (lookupResult?.ipa) speak(Number(lookupValue), lookupResult.word);
  };

  const handleRangeInput =
    (setter: React.Dispatch<React.SetStateAction<number | string>>) =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = e.target.value;
      if (val === "" || /^\d+$/.test(val)) {
        setKeyboardHint(false);
        setter(val);
      } else if (hasNonLatinText(val)) {
        setKeyboardHint(true);
      }
    };

  const handleAnswerInput = (
    e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>,
  ) => {
    if (!exercise) return;
    const val = e.target.value;
    // Spelling: French letters, spaces, hyphens and accents only, which blocks Chinese input.
    // Number: plain digits only; signs, decimals and separators are never valid answers.
    const allowed =
      exercise === "number"
        ? /^\d*$/
        : /^[a-zA-Z0-9\s\-éàèêëîïôûùçÉÀÈÊËÎÏÔÛÙÇ]*$/;
    if (allowed.test(val)) {
      setKeyboardHint(false);
      updateSession(exercise, { input: val });
    } else if (hasNonLatinText(val)) {
      setKeyboardHint(true);
    }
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
    poolRef.current = { test: [], number: [] };
  };

  const handleCheck = () => {
    if (!exercise || currentNumber === null || !userInput.trim()) return;
    const correct =
      exercise === "number"
        ? isNumberAnswerCorrect(userInput, currentNumber)
        : isSpellingAnswerCorrect(userInput, getFrenchRepresentation(currentNumber).word);

    if (correct) {
      updateSession(exercise, { feedback: "correct" });
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        // Use the library's vivid multicolor palette for celebration, independently of the UI theme.
        disableForReducedMotion: true,
      });
    } else {
      updateSession(exercise, { feedback: "incorrect" });
    }
  };

  const playAudio = () => {
    if (currentNumber !== null) {
      speak(currentNumber, getFrenchRepresentation(currentNumber).word, {
        rate: 0.9,
        resume: true,
      });
    }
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
    lookupValue,
    lookupResult,
    mode,
    setMode,
    reducedMotion,
    inputRef,
    numberInputRef,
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
