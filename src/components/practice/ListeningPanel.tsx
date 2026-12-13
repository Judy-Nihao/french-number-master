import { useEffect } from "react";
import { Square, Volume2, VolumeX } from "lucide-react";
import { cn } from "../../lib/utils";
import { Button } from "../ui/Button";
import { AnswerFeedback } from "./AnswerFeedback";
import type { PracticeController } from "../../hooks/useNumberPractice";

type ListeningPanelProps = Pick<
  PracticeController,
  | "currentNumber"
  | "choices"
  | "userInput"
  | "feedback"
  | "unavailable"
  | "isPlaying"
  | "playAudio"
  | "handleChoose"
  | "listenPlayRef"
>;

const isTypingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

export const ListeningPanel = ({
  currentNumber,
  choices,
  userInput,
  feedback,
  unavailable,
  isPlaying,
  playAudio,
  handleChoose,
  listenPlayRef,
}: ListeningPanelProps) => {
  const answered = feedback !== null;
  const chosen = userInput === "" ? null : Number(userInput);
  // Long numbers (up to 15 digits) shrink so two columns still fit on a phone.
  const longest = Math.max(...choices.map((n) => String(n).length));

  // Keys 1–4 pick a choice, except while typing in the range fields.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (answered || unavailable || event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
      const choice = choices[Number(event.key) - 1];
      if (choice === undefined) return;
      event.preventDefault();
      handleChoose(choice);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [answered, unavailable, choices, handleChoose]);

  const hint = unavailable
    ? "Can’t play this number on this device. Try again or skip to the next one."
    : answered
      ? "Tap to hear it again"
      : "Listen, then choose the number";

  return (
    <div id="listen-panel" role="region" aria-label="Listening practice" tabIndex={0}>
      <div className="exercise-question relative z-10 flex flex-col items-center gap-4 p-6">
        <div className="flex flex-col items-center gap-2.5 pt-2 pb-1">
          <Button
            ref={listenPlayRef}
            variant="play"
            onClick={playAudio}
            aria-label={isPlaying ? "Stop playback" : unavailable ? "Retry the number" : "Play the number"}
            aria-describedby="listen-hint"
            aria-busy={isPlaying}
          >
            {isPlaying ? (
              <Square size={32} aria-hidden="true" fill="currentColor" />
            ) : unavailable ? (
              <VolumeX size={40} strokeWidth={1.85} aria-hidden="true" />
            ) : (
              <Volume2 size={40} strokeWidth={1.85} aria-hidden="true" />
            )}
          </Button>
          <p id="listen-hint" role="status" className="text-center text-sm font-medium text-app-dark/75">
            {hint}
          </p>
        </div>

        <div role="group" aria-label="Choose the number you heard" className="grid w-full grid-cols-2 gap-3">
          {choices.map((choice, index) => {
            const isAnswer = choice === currentNumber;
            return (
              <Button
                key={choice}
                variant="choice"
                onClick={() => handleChoose(choice)}
                disabled={answered || unavailable}
                aria-keyshortcuts={String(index + 1)}
                aria-describedby={answered ? "answer-feedback" : undefined}
                className={cn(
                  longest > 6 ? "text-base" : "text-xl",
                  answered && isAnswer && "border-surface border-app-success bg-app-answer text-app-success",
                  answered && !isAnswer && choice === chosen && "border-surface border-app-red bg-app-error-light text-app-red",
                  answered && !isAnswer && choice !== chosen && "opacity-60",
                  unavailable && "opacity-50",
                )}
              >
                {choice}
              </Button>
            );
          })}
        </div>
      </div>

      {answered && currentNumber !== null && (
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
