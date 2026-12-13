import type { ComponentPropsWithRef } from "react";
import { cn } from "../../lib/utils";

type ButtonVariant = "primary" | "next" | "update" | "icon" | "play" | "choice";
export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
};

// Shared by every light, outlined control: one border, surface and hover/press feedback.
const outlined =
  "border-control border-app-border bg-app-card text-app-dark enabled:hover:bg-app-control-hover enabled:active:bg-app-control-active";

const variants: Record<ButtonVariant, string> = {
  primary:
    "w-full py-4 font-bold text-base bg-app-dark text-app-card enabled:hover:bg-app-dark/90 enabled:active:scale-95 transition-[background-color,transform] disabled:opacity-50",
  next: `${outlined} w-full min-h-14 px-6 text-sm font-semibold enabled:active:scale-[0.98] transition-[background-color,transform] duration-150 enabled:active:duration-75 motion-reduce:transition-none motion-reduce:transform-none flex items-center justify-center gap-2 group`,
  icon: `${outlined} flex h-control w-control shrink-0 items-center justify-center rounded-pill p-0 transition-colors disabled:opacity-50`,
  // Listening: the one large action that plays the question.
  play: "flex size-22 shrink-0 items-center justify-center rounded-pill bg-app-dark text-app-card shadow-elevation-subtle transition-[background-color,transform] enabled:hover:bg-app-dark/90 enabled:active:scale-95 disabled:border-control disabled:border-app-border disabled:bg-app-bg disabled:text-app-dark/60 disabled:shadow-none",
  // Listening answer option: an outlined control on the white panel tone.
  choice: `${outlined} min-h-14 bg-app-shell px-3 font-semibold tabular-nums wrap-anywhere transition-colors`,
  update:
    `${outlined} w-full md:w-auto min-h-control shrink-0 px-8 md:px-5 py-3 md:py-2.5 text-sm font-semibold shadow-none transition-colors`,
};

export const Button = ({
  variant = "primary",
  className,
  type = "button",
  ...props
}: ButtonProps) => (
  <button
    type={type}
    className={cn(
      "rounded-field cursor-pointer focus-visible:control-focus disabled:cursor-not-allowed",
      variants[variant],
      className,
    )}
    {...props}
  />
);
