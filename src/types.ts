// "test" is the original Number → Spelling exercise; "number" is Spelling → Number.
export type ExerciseMode = "test" | "number";
export type PracticeMode = ExerciseMode | "lookup";
export type FeedbackState = "correct" | "incorrect" | null;
export type FrenchRepresentation = { word: string; ipa: string };
