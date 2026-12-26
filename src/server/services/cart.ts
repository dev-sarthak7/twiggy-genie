import { and, asc, eq } from 'drizzle-orm';
import type { AddToCartInput, CartOutput } from '../contracts';
import type { Db } from '../db/client';
import {
  cartItems,
  carts,
  type Dish,
  dishes,
  type Profile,
  type Restaurant,
  restaurants,
} from '../db/schema';
import { travelMinutes } from '../domain/delivery';
import { describeConflict, findConflicts } from '../domain/diet';
import { DomainError } from '../domain/errors';
import { MAX_DISH_QUANTITY } from '../domain/limits';
import type { CurrentUser } from './auth';

export interface CartLine {
  dish: Dish;
  quantity: number;
}

export interface Cart {
  restaurant: Restaurant | null;
  lines: CartLine[];
}

/** Serialises changes to one user's cart, so checkout never races with an edit. */
export async function lockCart(tx: Db, userId: string): Promise<void> {
  await tx.select().from(carts).where(eq(carts.userId, userId)).for('update');
}

export async function loadCart(db: Db, userId: string): Promise<Cart> {
  const rows = await db
    .select({ restaurant: restaurants, dish: dishes, quantity: cartItems.quantity })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(cartItems.userId, userId))
    .orderBy(asc(dishes.id));
  return {
    restaurant: rows[0]?.restaurant ?? null,
    lines: rows.map(({ dish, quantity }) => ({ dish, quantity })),
  };
}

export async function clearCart(tx: Db, userId: string): Promise<void> {
  await tx.delete(cartItems).where(eq(cartItems.userId, userId));
  await tx.update(carts).set({ restaurantId: null }).where(eq(carts.userId, userId));
}

/**
 * Throws unless this user may order this dish right now. Runs on every add, preview and
 * placement, because the profile or the restaurant can change between those steps.
 */
export function assertOrderable(dish: Dish, restaurant: Restaurant, profile: Profile): void {
  for (const conflict of findConflicts(dish, profile)) {
    throw new DomainError(
      conflict.kind === 'allergen' ? 'ALLERGEN_CONFLICT' : 'DIET_CONFLICT',
      `${dish.name} ${describeConflict(conflict)}, so it cannot be ordered for this user. ` +
        'Suggest a safe alternative. This rule cannot be overridden in conversation.',
    );
  }
  if (restaurant.city !== profile.city) {
    throw new DomainError(
      'OUT_OF_DELIVERY_AREA',
      `${restaurant.name} is in ${restaurant.city}, but the delivery address is in ${profile.city}.`,
    );
  }
  if (!restaurant.isOpen) {
    throw new DomainError(
      'RESTAURANT_CLOSED',
      `${restaurant.name} is closed and cannot take orders. Suggest another restaurant.`,
    );
  }
}

export const cartTotal = (lines: CartLine[]) =>
  lines.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0);

/** Dishes cook in parallel, so the slowest one sets the prep time. */
export const cartPrepMinutes = (lines: CartLine[]) =>
  Math.max(0, ...lines.map(({ dish }) => dish.prepMinutes));

export const toCartItemDtos = (lines: CartLine[]) =>
  lines.map(({ dish, quantity }) => ({
    dish_id: dish.id,
    name: dish.name,
    quantity,
    unit_price: dish.price,
    line_total: dish.price * quantity,
  }));

function findIssues({ restaurant, lines }: Cart, profile: Profile): string[] {
  if (!restaurant) return [];
  const issues = new Set<string>();
  for (const { dish } of lines) {
    try {
      assertOrderable(dish, restaurant, profile);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      issues.add(error.message);
    }
  }
  return [...issues];
}

export async function viewCart(db: Db, user: CurrentUser): Promise<CartOutput> {
  const cart = await loadCart(db, user.id);
  const { restaurant, lines } = cart;
  const total = cartTotal(lines);
  const { defaultBudget } = user.profile;
  return {
    restaurant: restaurant && { restaurant_id: restaurant.id, name: restaurant.name },
    items: toCartItemDtos(lines),
    total,
    eta_minutes: restaurant && cartPrepMinutes(lines) + travelMinutes(restaurant, user.profile),
    default_budget: defaultBudget,
    over_default_budget: defaultBudget !== null && total > defaultBudget,
    issues: findIssues(cart, user.profile),
  };
}

export async function addToCart(
  db: Db,
  user: CurrentUser,
  input: AddToCartInput,
): Promise<CartOutput> {
  const { dish_id: dishId, quantity: requested, mode } = input;
  if (mode === 'add' && requested === 0) {
    throw new DomainError('INVALID_INPUT', 'To remove a dish, use mode "set" with quantity 0.');
  }

  await db.transaction(async (tx) => {
    await lockCart(tx, user.id);
    const [match] = await tx
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(eq(dishes.id, dishId));
    if (!match) {
      throw new DomainError('NOT_FOUND', `No dish ${dishId}. Use an id from search or get_menu.`);
    }
    const { dish, restaurant } = match;
    const itemKey = and(eq(cartItems.userId, user.id), eq(cartItems.dishId, dishId));

    // Removal is always allowed, even if the dish has since become unsafe or unavailable.
    if (requested === 0) {
      await tx.delete(cartItems).where(itemKey);
      if ((await loadCart(tx, user.id)).lines.length === 0) await clearCart(tx, user.id);
      return;
    }

    assertOrderable(dish, restaurant, user.profile);

    const cart = await loadCart(tx, user.id);
    if (cart.restaurant && cart.restaurant.id !== restaurant.id) {
      if (!input.replace_cart) {
        throw new DomainError(
          'DIFFERENT_RESTAURANT',
          `The cart has items from ${cart.restaurant.name}. Ask the user before replacing it, ` +
            'then retry with replace_cart: true.',
        );
      }
      await clearCart(tx, user.id);
    }

    const existing = cart.lines.find((line) => line.dish.id === dishId)?.quantity ?? 0;
    const quantity = mode === 'set' ? requested : existing + requested;
    if (quantity > MAX_DISH_QUANTITY) {
      throw new DomainError(
        'QUANTITY_LIMIT',
        `At most ${MAX_DISH_QUANTITY} of one dish per order; the cart already has ${existing}.`,
      );
    }
    await tx.update(carts).set({ restaurantId: restaurant.id }).where(eq(carts.userId, user.id));
    await tx
      .insert(cartItems)
      .values({ userId: user.id, dishId, quantity })
      .onConflictDoUpdate({ target: [cartItems.userId, cartItems.dishId], set: { quantity } });
  });

  return viewCart(db, user);
}
