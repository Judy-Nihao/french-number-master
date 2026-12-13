import { FloatingNotice } from "./components/practice/FloatingNotice";
import { SpeechFallbackToast } from "./components/practice/SpeechFallbackToast";
import { ArrowRight } from "lucide-react";
import { Button } from "./components/ui/Button";
import { AnimatedHeight } from "./components/ui/AnimatedHeight";
import { Card } from "./components/ui/Card";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { DesktopExerciseNavigation, MobileExerciseNavigation } from "./components/ExerciseNavigation";
import { RangeSettings } from "./components/practice/RangeSettings";
import { SpellingPanel } from "./components/practice/SpellingPanel";
import { LookupPanel } from "./components/practice/LookupPanel";
import { NumberPanel } from "./components/practice/NumberPanel";
import { ListeningPanel } from "./components/practice/ListeningPanel";
import { useNumberPractice } from "./hooks/useNumberPractice";
import { useKeyboardViewport } from "./hooks/useKeyboardViewport";

const App = () => {
  const practice = useNumberPractice();
  const { mode, setMode, reducedMotion } = practice;
  const { pageRef, alignmentRef } = useKeyboardViewport(mode);
  return (
    <MotionConfig reducedMotion="user">
      <SpeechFallbackToast noticeId={practice.speechNotice} failed={practice.speechError} />
      <FloatingNotice
        message="Switch to a Latin alphabet keyboard."
        visible={practice.keyboardHint}
      />
      <div
        ref={pageRef}
        className="safe-navigation-space min-h-[calc(100vh+var(--keyboard-inset,0px))] bg-app-bg flex flex-col items-center pt-6 px-4 md:pt-12 md:px-6 lg:pb-12 overflow-x-clip"
      >
        {/* Unequal auto columns add the sidebar without stretching the original tool card. */}
        <div className="relative grid w-full max-w-lg grid-cols-1 gap-4 lg:my-auto lg:w-auto lg:max-w-none lg:grid-cols-[auto_auto] lg:gap-x-6">
          {/* Header */}
          <header className="@container relative flex justify-center px-3 md:px-6 lg:col-start-2 lg:px-0">
            <h1 className="flex w-fit max-w-full items-baseline gap-2 whitespace-nowrap text-[clamp(0.875rem,5cqi,1.25rem)] leading-tight font-normal tracking-normal text-app-dark">
              <span className="font-mono font-medium">French Number Master</span>
              <span aria-hidden="true" className="font-kaomoji">{"(ﾉ´ з `)ノ"}</span>
            </h1>
          </header>

          <DesktopExerciseNavigation mode={mode} onChange={setMode} />
          <Card variant="tool" role="group" aria-label="Number practice" className="w-full max-w-lg self-start lg:self-stretch lg:col-start-2 lg:row-start-2 lg:w-lg lg:comfortable-shell">
            {/* Range settings */}
            <RangeSettings {...practice} />

            <div ref={alignmentRef} id="practice-content">
              {/* Main Exercise Card */}
              {/* Both practice exercises share the practice glow; Lookup keeps its own. */}
              <Card data-mode={mode === "lookup" ? "lookup" : "spelling"}>
                <AnimatedHeight>
                  <AnimatePresence mode="popLayout" initial={false}>
                    {/* popLayout removes the exiting panel from measurement while the incoming panel sets the target height. */}
                    <motion.div
                      key={mode}
                      initial={{
                        opacity: 0.35,
                        x: reducedMotion ? 0 : mode === "lookup" ? 6 : -6,
                      }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{
                        opacity: 0,
                        x: reducedMotion ? 0 : mode === "lookup" ? 6 : -6,
                      }}
                      transition={{
                        duration: reducedMotion ? 0 : 0.18,
                        ease: "easeOut",
                      }}
                    >
                      {mode === "test" ? (
                        <SpellingPanel {...practice} />
                      ) : mode === "number" ? (
                        <NumberPanel {...practice} />
                      ) : mode === "listen" ? (
                        <ListeningPanel {...practice} />
                      ) : (
                        <LookupPanel {...practice} />
                      )}
                    </motion.div>
                  </AnimatePresence>
                </AnimatedHeight>
              </Card>
              <AnimatedHeight className="overflow-visible">
                {/* Listening offers Skip when nothing can play, so the learner is never stuck. */}
                {mode !== "lookup" && (practice.feedback !== null || practice.unavailable) && (
                  <div className="flex justify-center pt-4">
                    <Button
                      variant="next"
                      onClick={practice.handleNextQuestion}
                      aria-label={practice.feedback === null ? "Skip question" : "Next question"}
                    >
                      {practice.feedback === null ? "Skip" : "Next"}
                      <ArrowRight
                        size={16}
                        aria-hidden="true"
                        className="transition-transform duration-150 group-hover:translate-x-1 group-active:translate-x-1.5 motion-reduce:transform-none motion-reduce:transition-none"
                      />
                    </Button>
                  </div>
                )}
              </AnimatedHeight>
            </div>
          </Card>
        </div>
        <MobileExerciseNavigation mode={mode} onChange={setMode} />
      </div>
    </MotionConfig>
  );
};

export default App;
