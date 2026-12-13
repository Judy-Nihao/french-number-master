import { Check, ChevronUp, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  PRACTICE_NAVIGATION,
  getPracticeLabel,
} from "../constants/practiceNavigation";
import { cn } from "../lib/utils";
import type { PracticeMode } from "../types";
import { Button } from "./ui/Button";
import { panelSurface } from "./ui/Card";

type NavigationProps = {
  mode: PracticeMode;
  onChange: (mode: PracticeMode) => void;
};

const ExerciseList = ({
  mode,
  onChange,
  mobile = false,
}: NavigationProps & { mobile?: boolean }) => (
  // Desktop: equal space above and below the rows; the top 16px also lines the first row up with the range fields.
  <div className={cn("flex flex-col gap-4", !mobile && "py-4")}>
    {/* Desktop shows Lookup as its own card; the mobile sheet keeps it at the end of the list. */}
    {PRACTICE_NAVIGATION.filter((entry) => mobile || entry.id !== "lookup").map((entry) => {
      const selected = entry.available && entry.mode === mode;
      const Icon = entry.icon;
      return (
        <div
          key={entry.id}
          className={entry.id === "lookup" ? "mt-4" : undefined}
        >
          <button
            type="button"
            disabled={!entry.available}
            aria-current={selected ? "page" : undefined}
            aria-controls="practice-content"
            onClick={() => {
              if (entry.available) onChange(entry.mode);
            }}
            className={cn(
              "flex min-h-14 w-full items-center gap-3 rounded-field px-3 py-3 text-left transition-colors focus-visible:control-focus",
              entry.available
                ? "cursor-pointer enabled:hover:bg-app-control-hover enabled:active:bg-app-control-active"
                : "cursor-not-allowed bg-app-bg text-app-dark/60",
              entry.id === "lookup" &&
                "border-control border-app-border bg-app-card",
              selected && "bg-app-answer text-app-dark enabled:hover:bg-app-answer enabled:active:bg-app-answer",
              // The 208px desktop list leaves 144px per label: enough for "Listening → Number" (136px).
              !mobile && "px-2",
            )}
          >
            {mobile && <Icon size={22} aria-hidden="true" className="shrink-0" />}
            {/* Desktop rows are text only, so centring keeps the space on both sides equal. */}
            <span className={cn("min-w-0 flex-1 text-sm font-semibold", !mobile && "text-center whitespace-nowrap")}>
              {entry.label}
            </span>
            {!entry.available && mobile && (
              <span className="shrink-0 text-xs">
                Coming soon
              </span>
            )}
            {selected && mobile && (
              <Check size={20} aria-hidden="true" className="shrink-0" />
            )}
          </button>
        </div>
      );
    })}
  </div>
);

// Same surface and 24px shell as the desktop practice card.
const desktopPanel = cn(panelSurface, "comfortable-shell");

export const DesktopExerciseNavigation = (props: NavigationProps) => {
  const lookupSelected = props.mode === "lookup";
  return (
    <nav
      aria-label="Exercise navigation"
      // Both cards keep their own height; a taller practice card only widens the gap between them.
      className="hidden w-52 shrink-0 self-stretch flex-col justify-between gap-6 lg:row-start-2 lg:flex"
    >
      <div className={desktopPanel}>
        <ExerciseList {...props} />
      </div>
      {/* The Lookup card is itself the button, so it has no nested control to match. */}
      <button
        type="button"
        aria-current={lookupSelected ? "page" : undefined}
        aria-controls="practice-content"
        onClick={() => props.onChange("lookup")}
        className={cn(
          desktopPanel,
          "w-full cursor-pointer text-center text-sm font-semibold text-app-dark transition-colors focus-visible:control-focus",
          lookupSelected
            ? "bg-app-answer"
            : "hover:bg-app-control-hover active:bg-app-control-active",
        )}
      >
        {/* Same 56px row box as the list; centred like the list labels above. */}
        <span className="flex min-h-14 items-center justify-center px-3">{getPracticeLabel("lookup")}</span>
      </button>
    </nav>
  );
};

export const MobileExerciseNavigation = ({
  mode,
  onChange,
}: NavigationProps) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  // Keep the native modal and focus trap active until the exit animation finishes.
  const close = () => {
    if (dialogRef.current?.open) setIsClosing(true);
  };

  useEffect(() => {
    // Read CSS visibility instead of duplicating Tailwind's desktop breakpoint in JS.
    const onResize = () => {
      if (
        dialogRef.current?.open &&
        !triggerRef.current?.getClientRects().length
      ) {
        dialogRef.current.close();
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const open = () => {
    setIsClosing(false);
    dialogRef.current?.showModal();
    setIsOpen(true);
    dialogRef.current
      ?.querySelector<HTMLButtonElement>('[aria-current="page"]')
      ?.focus({ preventScroll: true });
  };

  const choose = (next: PracticeMode) => {
    onChange(next);
    close();
  };

  return (
    <>
      {/* The safe-area inset keeps the fixed selector clear of the home indicator. */}
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Choose exercise: ${getPracticeLabel(mode)}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls="exercise-menu"
        onClick={open}
        className="safe-navigation-bottom fixed inset-x-4 z-30 mx-auto flex h-14 max-w-lg cursor-pointer items-center gap-4 rounded-card border-control border-app-border bg-app-shell px-5 text-app-dark shadow-none transition-colors hover:bg-app-control-hover active:bg-app-control-active focus-visible:control-focus lg:hidden"
      >
        <Menu size={24} aria-hidden="true" />
        <span className="flex-1 text-left text-base font-semibold">
          {getPracticeLabel(mode)}
        </span>
        <ChevronUp size={24} aria-hidden="true" />
      </button>
      {createPortal(
        <dialog
          ref={dialogRef}
          id="exercise-menu"
          data-closing={isClosing}
          aria-labelledby="exercise-menu-title"
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onAnimationEnd={(event) => {
            // Ignore animations from the backdrop or child controls.
            if (
              event.target === event.currentTarget &&
              event.animationName === "exercise-sheet-exit"
            ) {
              event.currentTarget.close();
            }
          }}
          onClose={() => {
            setIsOpen(false);
            setIsClosing(false);
            if (triggerRef.current?.getClientRects().length)
              triggerRef.current.focus({ preventScroll: true });
            else
              document
                .querySelector<HTMLButtonElement>(
                  'nav[aria-label="Exercise navigation"] [aria-current="page"]',
                )
                ?.focus({ preventScroll: true });
          }}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (
              event.clientY < rect.top ||
              event.clientY > rect.bottom ||
              event.clientX < rect.left ||
              event.clientX > rect.right
            )
              close();
          }}
          className="exercise-menu safe-sheet-bottom fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-dvh w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-card border-0 bg-app-shell px-4 pt-3 text-app-dark shadow-elevation-panel backdrop:bg-app-dark/30 lg:hidden"
        >
          <div
            aria-hidden="true"
            className="mx-auto mb-3 h-1 w-11 rounded-pill bg-app-border"
          />
          <div className="mb-4 flex items-center justify-between gap-2 px-1">
            <h2 id="exercise-menu-title" className="text-xl font-bold">
              Choose an exercise
            </h2>
            <Button
              variant="icon"
              onClick={close}
              aria-label="Close exercise menu"
              className="border-0 bg-transparent shadow-none"
            >
              <X size={22} aria-hidden="true" />
            </Button>
          </div>
          <nav aria-label="Exercise menu">
            <ExerciseList mode={mode} onChange={choose} mobile />
          </nav>
        </dialog>,
        document.body,
      )}
    </>
  );
};
