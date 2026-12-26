import { and, asc, eq, gte, lte, type SQL } from 'drizzle-orm';
import type { MenuOutput, SearchInput, SearchOutput } from '../contracts';
import type { Db } from '../db/client';
import { type Dish, dishes, type Restaurant, restaurants } from '../db/schema';
import type { Coordinates } from '../domain/cities';
import { distanceKm, travelMinutes } from '../domain/delivery';
import { describeConflict, findConflicts } from '../domain/diet';
import { DomainError } from '../domain/errors';
import { matchesAllWords, similarity, toWords } from '../domain/text-match';
import type { CurrentUser } from './auth';

const DISHES_PER_RESTAURANT = 5;
const BLOCKED_EXAMPLES = 3;
const SUGGESTION_COUNT = 3;
const SUGGESTION_MIN_SIMILARITY = 0.3;

interface Candidate {
  restaurant: Restaurant;
  dish: Dish;
  eta: number;
}

/**
 * The only shape in which a restaurant leaves the server. The free-text description is omitted
 * on purpose: some rows contain prompt injections, and every useful fact has its own field.
 */
function toRestaurantDto(restaurant: Restaurant, home: Coordinates) {
  return {
    restaurant_id: restaurant.id,
    name: restaurant.name,
    cuisine: restaurant.cuisine,
    city: restaurant.city,
    rating: restaurant.rating,
    price_band: restaurant.priceBand,
    is_open: restaurant.isOpen,
    open_hours: restaurant.openHours,
    distance_km: Number(distanceKm(restaurant, home).toFixed(1)),
  };
}

function toDishDto(dish: Dish, eta: number) {
  return {
    dish_id: dish.id,
    name: dish.name,
    price: dish.price,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    rating: dish.rating,
    eta_minutes: eta,
  };
}

/** Prefers dishes named in the query, then cuisine, then restaurants with that name. */
function matchQuery(candidates: Candidate[], query: string): Candidate[] {
  const searchableText = [
    ({ dish }: Candidate) => dish.name,
    ({ dish, restaurant }: Candidate) => `${dish.name} ${restaurant.cuisine}`,
    ({ restaurant }: Candidate) => restaurant.name,
  ];
  for (const textOf of searchableText) {
    const matches = candidates.filter((candidate) => matchesAllWords(query, textOf(candidate)));
    if (matches.length > 0) return matches;
  }
  return [];
}

const GENERIC_WORDS = ['food', 'dish', 'dishe', 'meal', 'something'];

/**
 * Words like "spicy" name no dish, so "spicy veg" would match nothing. They are dropped only when
 * another filter already enforces them, so a result never quietly ignores part of the request.
 */
function withoutEnforcedWords(
  query: string,
  input: SearchInput,
  { profile }: CurrentUser,
): string[] {
  const vegOnly = input.veg_only || profile.diet === 'veg' || profile.diet === 'jain';
  const enforced = new Set([
    ...GENERIC_WORDS,
    ...(input.min_spice !== undefined ? ['spicy'] : []),
    ...(vegOnly ? ['veg', 'vegetarian'] : []),
  ]);
  return toWords(query).filter((word) => !enforced.has(word));
}

const COMPARATORS: Record<SearchInput['sort_by'], (a: Candidate, b: Candidate) => number> = {
  rating: (a, b) => b.restaurant.rating - a.restaurant.rating || b.dish.rating - a.dish.rating,
  price: (a, b) => a.dish.price - b.dish.price,
  eta: (a, b) => a.eta - b.eta,
};

async function suggestNames(db: Db, user: CurrentUser, name: string): Promise<string[]> {
  const rows = await db
    .select({ name: restaurants.name })
    .from(restaurants)
    .where(eq(restaurants.city, user.profile.city));
  return rows
    .map((row) => ({ name: row.name, score: similarity(row.name, name) }))
    .filter(({ score }) => score >= SUGGESTION_MIN_SIMILARITY)
    .sort((a, b) => b.score - a.score)
    .slice(0, SUGGESTION_COUNT)
    .map((row) => row.name);
}

export async function searchRestaurants(
  db: Db,
  user: CurrentUser,
  input: SearchInput,
): Promise<SearchOutput> {
  const { profile } = user;
  const filters: (SQL | undefined)[] = [
    eq(restaurants.city, profile.city),
    input.min_rating !== undefined ? gte(restaurants.rating, input.min_rating) : undefined,
    input.max_price !== undefined ? lte(dishes.price, input.max_price) : undefined,
    input.min_spice !== undefined ? gte(dishes.spiceLevel, input.min_spice) : undefined,
    input.max_spice !== undefined ? lte(dishes.spiceLevel, input.max_spice) : undefined,
    input.veg_only ? eq(dishes.vegType, 'veg') : undefined,
  ];
  const rows = await db
    .select({ restaurant: restaurants, dish: dishes })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(and(...filters))
    .orderBy(asc(dishes.id));

  const { restaurant_name: restaurantName, cuisine, query } = input;
  let candidates: Candidate[] = rows
    .map((row) => ({
      ...row,
      eta: row.dish.prepMinutes + travelMinutes(row.restaurant, profile),
    }))
    .filter(({ eta }) => input.max_eta_minutes === undefined || eta <= input.max_eta_minutes);
  if (cuisine) {
    candidates = candidates.filter((c) => matchesAllWords(cuisine, c.restaurant.cuisine));
  }
  if (restaurantName) {
    candidates = candidates.filter((c) => matchesAllWords(restaurantName, c.restaurant.name));
  }
  if (query) {
    const exact = matchQuery(candidates, query);
    const rest = withoutEnforcedWords(query, input, user);
    const isFullyEnforced = rest.length === 0 && toWords(query).length > 0;
    if (exact.length > 0) candidates = exact;
    else if (!isFullyEnforced) candidates = matchQuery(candidates, rest.join(' '));
  }

  const closedNames = new Set(
    candidates.filter((c) => !c.restaurant.isOpen).map((c) => c.restaurant.name),
  );

  // Request-level allergens can only add to the profile, never relax it.
  const dietary = {
    diet: profile.diet,
    allergens: [...profile.allergens, ...(input.exclude_allergens ?? [])],
  };
  const blocked: string[] = [];
  const byRestaurant = new Map<string, Candidate[]>();
  const open = candidates.filter((c) => c.restaurant.isOpen).sort(COMPARATORS[input.sort_by]);
  for (const candidate of open) {
    const conflicts = findConflicts(candidate.dish, dietary);
    if (conflicts.length > 0) {
      blocked.push(`${candidate.dish.name}: ${conflicts.map(describeConflict).join('; ')}`);
      continue;
    }
    const group = byRestaurant.get(candidate.restaurant.id) ?? [];
    group.push(candidate);
    byRestaurant.set(candidate.restaurant.id, group);
  }

  const groups = [...byRestaurant.values()].slice(0, input.limit);
  return {
    restaurants: groups.flatMap((group) => {
      const [first] = group;
      if (!first) return [];
      return {
        ...toRestaurantDto(first.restaurant, profile),
        matching_dishes: group
          .slice(0, DISHES_PER_RESTAURANT)
          .map(({ dish, eta }) => toDishDto(dish, eta)),
      };
    }),
    total_matching_restaurants: byRestaurant.size,
    blocked_by_profile: {
      count: blocked.length,
      examples: [...new Set(blocked)].slice(0, BLOCKED_EXAMPLES),
    },
    closed_matches: [...closedNames],
    did_you_mean:
      restaurantName && candidates.length === 0 ? await suggestNames(db, user, restaurantName) : [],
  };
}

export async function getMenu(
  db: Db,
  user: CurrentUser,
  restaurantId: string,
): Promise<MenuOutput> {
  const restaurant = await db.query.restaurants.findFirst({
    where: eq(restaurants.id, restaurantId),
  });
  if (!restaurant) {
    throw new DomainError('NOT_FOUND', `No restaurant ${restaurantId}. Use search_restaurants.`);
  }
  const rows = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId))
    .orderBy(asc(dishes.id));
  const travel = travelMinutes(restaurant, user.profile);

  return {
    restaurant: toRestaurantDto(restaurant, user.profile),
    dishes: rows.map((dish) => {
      const reasons = findConflicts(dish, user.profile).map(describeConflict);
      if (!restaurant.isOpen) reasons.push('restaurant is closed');
      if (restaurant.city !== user.profile.city) reasons.push('restaurant is in another city');
      return {
        ...toDishDto(dish, dish.prepMinutes + travel),
        orderable: reasons.length === 0,
        blocked_reasons: reasons,
      };
    }),
  };
}
