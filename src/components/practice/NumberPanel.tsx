import { motion } from "motion/react";
import { cn } from "../../lib/utils";
import { getFrenchRepresentation } from "../../utils/frenchConverter";
import { NumberInput } from "../ui/Input";
import { AnswerFeedback } from "./AnswerFeedback";
import { CheckAnswerButton } from "./CheckAnswerButton";
import type { PracticeController } from "../../hooks/useNumberPractice";

// Long French numbers wrap; shorter text earns a larger size. Bands use built-in steps.
const getWordSizeClass = (word: string) => {
  if (word.length <= 14) return "text-4xl md:text-5xl";
  if (word.length <= 32) return "text-3xl md:text-4xl";
  if (word.length <= 64) return "text-2xl";
  return "text-xl";
};

type NumberPanelProps = Pick<
  PracticeController,
  | "currentNumber"
  | "numberInputRef"
  | "userInput"
  | "handleAnswerInput"
  | "handleKeyDown"
  | "feedback"
  | "handleCheck"
  | "playAudio"
  | "handleCompositionUpdate"
  | "dismissKeyboardHint"
  | "isPlaying"
  | "reducedMotion"
>;

export const NumberPanel = ({
  currentNumber,
  numberInputRef,
  userInput,
  handleAnswerInput,
  handleKeyDown,
  feedback,
  handleCheck,
  playAudio,
  isPlaying,
  reducedMotion,
  handleCompositionUpdate,
  dismissKeyboardHint,
}: NumberPanelProps) => {
  const word =
    currentNumber === null ? "" : getFrenchRepresentation(currentNumber).word;
  return (
    <div id="number-panel" role="region" aria-label="Write Number practice" tabIndex={0}>
      <div className="exercise-question p-6 flex flex-col gap-4 items-center relative z-10">
        {/* Only the French is shown before checking; the drawn number never reaches the DOM. */}
        <motion.p
          key={currentNumber}
          lang="fr"
          initial={reducedMotion ? false : { scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{
            duration: reducedMotion ? 0 : 0.24,
            ease: [0.22, 1, 0.36, 1],
          }}
          className={cn(
            "w-full py-1 text-center font-sans font-semibold leading-tight tracking-tight text-balance wrap-break-word text-app-dark",
            getWordSizeClass(word),
          )}
        >
          {word}
        </motion.p>

        <div className="w-full flex flex-col gap-4">
          <NumberInput
            variant="answer"
            ref={numberInputRef}
            state={feedback ?? "default"}
            aria-label="Number answer"
            aria-invalid={feedback === "incorrect"}
            aria-describedby={feedback !== null ? "answer-feedback" : undefined}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="Type the number..."
            value={userInput}
            onChange={handleAnswerInput}
            onKeyDown={handleKeyDown}
            onCompositionUpdate={handleCompositionUpdate}
            onBlur={dismissKeyboardHint}
            disabled={feedback !== null}
            className="tabular-nums"
          />
          {feedback === null && (
            <CheckAnswerButton onClick={handleCheck} disabled={!userInput} />
          )}
        </div>
      </div>

      {feedback !== null && currentNumber !== null && (
        <AnswerFeedback
          answer="number"
          currentNumber={currentNumber}
          feedback={feedback}
          isPlaying={isPlaying}
          playAudio={playAudio}
        />
      )}
    </div>
  );
};
