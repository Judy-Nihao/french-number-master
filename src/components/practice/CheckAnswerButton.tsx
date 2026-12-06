import { CornerDownLeft } from "lucide-react";
import { Button } from "../ui/Button";

// Shared by every typed exercise so the Enter hint and disabled state stay identical.
export const CheckAnswerButton = ({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled: boolean;
}) => (
  <Button
    variant="primary"
    onClick={onClick}
    disabled={disabled}
    aria-describedby="check-answer-shortcut"
    aria-keyshortcuts="Enter"
    className="group/shortcut relative flex items-center justify-center gap-2"
  >
    Check Answer
    <CornerDownLeft size={16} aria-hidden="true" className="shrink-0 opacity-60" />
    <span
      id="check-answer-shortcut"
      role="tooltip"
      className="pointer-events-none absolute bottom-[calc(100%+0.5rem)] hidden whitespace-nowrap rounded-field border-control border-app-border bg-app-card px-3 py-2 text-xs font-medium text-app-dark opacity-0 transition-opacity md:block group-hover/shortcut:opacity-100 group-focus-visible/shortcut:opacity-100"
    >
      Press Enter to check
    </span>
  </Button>
);
