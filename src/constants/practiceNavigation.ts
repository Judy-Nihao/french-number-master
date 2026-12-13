import { ArrowLeftRight, Headphones, Pencil, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PracticeMode } from "../types";

type NavigationEntry = {
  id: string;
  label: string;
  icon: LucideIcon;
} & (
  | { available: true; mode: PracticeMode }
  | { available: false; mode?: never }
);

// Navigation can grow without treating unfinished exercises as playable modes.
export const PRACTICE_NAVIGATION: readonly NavigationEntry[] = [
  { id: "write-french", label: "Number → Spelling", icon: Pencil, available: true, mode: "test" },
  { id: "write-number", label: "Spelling → Number", icon: ArrowLeftRight, available: true, mode: "number" },
  { id: "listen-choose", label: "Listening → Number", icon: Headphones, available: true, mode: "listen" },
  { id: "lookup", label: "Lookup", icon: Search, available: true, mode: "lookup" },
];

export const getPracticeLabel = (mode: PracticeMode) =>
  PRACTICE_NAVIGATION.find((entry) => entry.available && entry.mode === mode)!.label;
