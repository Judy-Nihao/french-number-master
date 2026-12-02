import { ArrowLeftRight, Headphones, Pencil, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PracticeMode } from "../types";

type NavigationEntry = {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
} & (
  | { available: true; mode: PracticeMode }
  | { available: false; mode?: never }
);

// Navigation can grow without treating unfinished exercises as playable modes.
export const PRACTICE_NAVIGATION: readonly NavigationEntry[] = [
  { id: "write-french", label: "Write French", description: "Number → French", icon: Pencil, available: true, mode: "test" },
  { id: "write-number", label: "Write Number", description: "French → Number", icon: ArrowLeftRight, available: false },
  { id: "listen-choose", label: "Listen & Choose", description: "Audio → Number", icon: Headphones, available: false },
  { id: "lookup", label: "Lookup", description: "", icon: Search, available: true, mode: "lookup" },
];

export const getPracticeLabel = (mode: PracticeMode) =>
  PRACTICE_NAVIGATION.find((entry) => entry.available && entry.mode === mode)!.label;
