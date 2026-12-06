// Forgiving comparison without changing the French spelling shown in the answer.
const normalizeSpelling = (value: string) =>
  value
    .toLowerCase()
    // Split accented letters into a base letter and a mark, then drop the marks: zéro → zero.
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    // Treat hyphens like spaces: dix-neuf → dix neuf.
    .replace(/-/g, " ")
    // Keep one space between words and remove spaces at the ends.
    .replace(/\s+/g, " ")
    .trim();

export const isSpellingAnswerCorrect = (input: string, word: string) =>
  input.trim() !== "" && normalizeSpelling(input) === normalizeSpelling(word);

// Plain digits only: no sign, decimals, exponents or thousands separators.
// Compare as strings so values near the 15-digit limit never lose float precision.
export const isNumberAnswerCorrect = (input: string, number: number) => {
  const digits = input.trim();
  if (!/^\d+$/.test(digits)) return false;
  return digits.replace(/^0+(?=\d)/, "") === String(number);
};
