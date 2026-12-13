// "test" is Number → Spelling, "number" is Spelling → Number, "listen" is Listening → Number.
export type ExerciseMode = "test" | "number" | "listen";
export type PracticeMode = ExerciseMode | "lookup";
export type FeedbackState = "correct" | "incorrect" | null;
export type FrenchRepresentation = { word: string; ipa: string };
