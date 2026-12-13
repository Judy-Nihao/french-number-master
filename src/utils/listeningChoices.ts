const MAX_CHOICES = 4;

const shuffle = <T,>(items: T[], random: () => number) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

// Numbers that French listeners commonly mix up with the answer, judged on its last two digits:
// soixante-et-onze / quatre-vingt-onze (60–90 family), vingt / quatre-vingts, deux / douze.
const confusablesOf = (answer: number) => {
  const rest = answer % 100;
  const base = answer - rest;
  const unit = rest % 10;
  const out: number[] = [];
  if (rest >= 60) for (const tens of [60, 70, 80, 90]) out.push(base + tens + unit);
  if (rest === 20) out.push(base + 80);
  if (rest === 80) out.push(base + 20);
  if (rest >= 2 && rest <= 6) out.push(answer + 10);
  if (rest >= 12 && rest <= 16) out.push(answer - 10);
  return out;
};

/**
 * Up to four distinct choices inside [min, max], always including the answer, in random order.
 * Fill order: confusable numbers, then neighbours, then any number in the range.
 */
export const buildListeningChoices = (
  answer: number,
  min: number,
  max: number,
  random: () => number = Math.random,
) => {
  const size = max - min + 1;
  if (size <= MAX_CHOICES) {
    return shuffle(Array.from({ length: size }, (_, i) => min + i), random);
  }
  const picked = new Set([answer]);
  const offer = (candidates: number[]) => {
    for (const n of candidates) {
      if (picked.size === MAX_CHOICES) return;
      if (n >= min && n <= max) picked.add(n);
    }
  };
  offer(shuffle(confusablesOf(answer), random));
  offer(shuffle(Array.from({ length: 20 }, (_, i) => answer + (i < 10 ? i + 1 : 9 - i)), random));
  while (picked.size < MAX_CHOICES) picked.add(min + Math.floor(random() * size));
  return shuffle([...picked], random);
};
