import type { Allergen } from './allergens';

export const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type VegType = (typeof VEG_TYPES)[number];

export interface DishTraits {
  vegType: VegType;
  jainFriendly: boolean;
  allergens: readonly Allergen[];
}

export interface DietaryProfile {
  diet: Diet;
  allergens: readonly Allergen[];
}

export type Conflict =
  { kind: 'allergen'; allergens: Allergen[] } | { kind: 'diet'; diet: Exclude<Diet, 'nonveg'> };

function fitsDiet(dish: DishTraits, diet: Diet): boolean {
  switch (diet) {
    case 'nonveg':
      return true;
    case 'eggetarian':
      return dish.vegType !== 'nonveg';
    case 'veg':
      return dish.vegType === 'veg';
    case 'jain':
      return dish.vegType === 'veg' && dish.jainFriendly;
  }
}

/** The single source of truth for "may this user eat this dish?". An empty list means yes. */
export function findConflicts(dish: DishTraits, profile: DietaryProfile): Conflict[] {
  const conflicts: Conflict[] = [];
  const allergens = dish.allergens.filter((allergen) => profile.allergens.includes(allergen));
  if (allergens.length > 0) conflicts.push({ kind: 'allergen', allergens });
  if (profile.diet !== 'nonveg' && !fitsDiet(dish, profile.diet)) {
    conflicts.push({ kind: 'diet', diet: profile.diet });
  }
  return conflicts;
}

export function describeConflict(conflict: Conflict): string {
  return conflict.kind === 'allergen'
    ? `contains ${conflict.allergens.join(', ')}`
    : `does not fit a ${conflict.diet} diet`;
}
