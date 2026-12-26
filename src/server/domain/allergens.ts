export const ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;

export type Allergen = (typeof ALLERGENS)[number];

/** Everyday words mapped to dataset tags. "nuts" is ambiguous, so it covers both kinds. */
const SYNONYMS: Record<string, readonly Allergen[]> = {
  milk: ['dairy'],
  lactose: ['dairy'],
  wheat: ['gluten'],
  groundnut: ['peanut'],
  prawn: ['shellfish'],
  shrimp: ['shellfish'],
  crab: ['shellfish'],
  soya: ['soy'],
  nut: ['peanut', 'tree_nut'],
  cashew: ['tree_nut'],
  almond: ['tree_nut'],
};

function lookup(word: string): readonly Allergen[] | undefined {
  const exact = ALLERGENS.find((allergen) => allergen === word);
  return exact ? [exact] : SYNONYMS[word];
}

/**
 * Converts one user-supplied allergen to dataset tags, or null if we cannot track it.
 * Callers must reject null: silently dropping an allergen would be unsafe.
 */
export function parseAllergen(input: string): readonly Allergen[] | null {
  const word = input
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  return lookup(word) ?? lookup(word.replace(/s$/, '')) ?? null;
}
