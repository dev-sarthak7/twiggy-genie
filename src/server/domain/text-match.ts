/** Lower-cased words with a simple plural strip, so "Biryanis" matches "Biryani". */
export function toWords(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return words.map((word) => (word.length > 3 ? word.replace(/s$/, '') : word));
}

/** True when every query word starts some word in the text. */
export function matchesAllWords(query: string, text: string): boolean {
  const queryWords = toWords(query);
  const textWords = toWords(text);
  return (
    queryWords.length > 0 &&
    queryWords.every((queryWord) => textWords.some((word) => word.startsWith(queryWord)))
  );
}

function bigrams(text: string): Set<string> {
  const compact = toWords(text).join(' ');
  return new Set(Array.from({ length: compact.length - 1 }, (_, i) => compact.slice(i, i + 2)));
}

/** Sorensen-Dice similarity between 0 and 1. */
export function similarity(a: string, b: string): number {
  const left = bigrams(a);
  const right = bigrams(b);
  if (left.size + right.size === 0) return 0;
  const shared = [...left].filter((pair) => right.has(pair)).length;
  return (2 * shared) / (left.size + right.size);
}
