import { Square, Volume2 } from "lucide-react";
import type { ComponentPropsWithoutRef } from "react";
import { Button } from "../ui/Button";
import { cn } from "../../lib/utils";

type PronunciationButtonProps = ComponentPropsWithoutRef<"button"> & {
  isPlaying: boolean;
};

export const PronunciationButton = ({
  isPlaying,
  disabled,
  className,
  ...props
}: PronunciationButtonProps) => (
  <Button
    variant="icon"
    disabled={disabled}
    className={cn("h-12 w-12 shadow-elevation-subtle", className)}
    {...props}
    aria-label={isPlaying ? "Stop playback" : props["aria-label"]}
    title={isPlaying ? "Stop playback" : props.title}
  >
    {isPlaying ? (
      <Square size={24} aria-hidden="true" fill="currentColor" />
    ) : (
      <Volume2 size={26} strokeWidth={1.85} aria-hidden="true" />
    )}
  </Button>
);
