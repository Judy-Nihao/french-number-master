import type { ComponentPropsWithoutRef } from "react";
import { cn } from "../../lib/utils";

type CardVariant = "tool" | "exercise" | "range" | "lookupResult";
type CardProps = ComponentPropsWithoutRef<"div"> & {
  variant?: CardVariant;
};

const variants: Record<CardVariant, string> = {
  tool: "flex flex-col gap-4 bg-app-shell rounded-card border-control border-app-border/60 concentric-shell-padding shadow-elevation-control",
  exercise:
    "exercise-surface shrink-0 rounded-card-inner shadow-elevation-subtle overflow-hidden relative",
  range:
    "bg-transparent py-4",
  lookupResult: "bg-transparent rounded-none pt-6 border-t border-app-dark/20",
};

export const Card = ({
  variant = "exercise",
  className,
  ...props
}: CardProps) => (
  <div
    className={cn(
      "bg-app-card",
      variants[variant],
      className,
    )}
    {...props}
  />
);
