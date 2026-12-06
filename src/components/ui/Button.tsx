import type { ComponentPropsWithRef } from "react";
import { cn } from "../../lib/utils";

type ButtonVariant = "primary" | "next" | "update" | "icon";
export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
};

const variants: Record<ButtonVariant, string> = {
  primary:
    "w-full py-4 font-bold text-base bg-app-dark text-app-card enabled:hover:bg-app-dark/90 enabled:active:scale-95 transition-[background-color,transform] disabled:opacity-50",
  next: "w-full min-h-12 px-6 border-control border-app-border bg-app-card text-app-dark text-sm font-semibold enabled:hover:bg-app-control-hover enabled:active:bg-app-control-active enabled:active:scale-[0.98] transition-[background-color,transform] duration-150 enabled:active:duration-75 motion-reduce:transition-none motion-reduce:transform-none flex items-center justify-center gap-2 group",
  icon: "flex h-control w-control shrink-0 items-center justify-center rounded-pill border-control border-app-border bg-app-card text-app-dark p-0 transition-colors enabled:hover:bg-app-control-hover enabled:active:bg-app-control-active disabled:opacity-50",
  update:
    "w-full md:w-auto min-h-control shrink-0 px-8 md:px-5 py-3 md:py-2.5 border-control border-app-border bg-app-card text-app-dark text-xs font-semibold shadow-none transition-colors enabled:hover:bg-app-control-hover enabled:active:bg-app-control-active",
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
