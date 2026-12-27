import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { addToCartInput, profileUpdateInput, searchInput, signupInput } from '@/server/contracts';
import { type Db, withVerifiedTls } from '@/server/db/client';
import { dishes, orders, restaurants } from '@/server/db/schema';
import { ALLERGENS } from '@/server/domain/allergens';
import { DIETS } from '@/server/domain/diet';
import {
  authenticate,
  type CurrentUser,
  issueToken,
  logIn,
  rotateMcpToken,
  signUp,
} from '@/server/services/auth';
import { addToCart, viewCart } from '@/server/services/cart';
import { getMenu, searchRestaurants } from '@/server/services/catalogue';
import { placeOrder, previewOrder } from '@/server/services/checkout';
import { cancelOrder, getOrder, listOrders, watchOrder } from '@/server/services/orders';
import { updateProfile } from '@/server/services/profile';
import { codeOf, createTestDb, createUser, failureOf } from './support';

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());

const add = (user: CurrentUser, args: Parameters<typeof addToCartInput.parse>[0]) =>
  addToCart(db, user, addToCartInput.parse(args));
const search = (user: CurrentUser, args: object) =>
  searchRestaurants(db, user, searchInput.parse(args));

/** Finds an open dish in the given city by exact name. */
async function dishNamed(name: string, city: 'Bengaluru' | 'Mumbai' = 'Bengaluru') {
  const rows = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(dishes.name, name));
  const match = rows.find((row) => row.restaurant.city === city && row.restaurant.isOpen);
  if (!match) throw new Error(`No open ${name} in ${city}`);
  return match.dish;
}

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

describe('withVerifiedTls', () => {
  it.each([
    ['postgres://db/app?sslmode=require', 'postgres://db/app?sslmode=verify-full'],
    ['postgres://db/app?a=b&sslmode=require&c=d', 'postgres://db/app?a=b&sslmode=verify-full&c=d'],
    // A local database without TLS keeps working.
    ['postgres://localhost/app', 'postgres://localhost/app'],
    ['postgres://localhost/app?sslmode=disable', 'postgres://localhost/app?sslmode=disable'],
  ])('turns %j into %j', (url, expected) => expect(withVerifiedTls(url)).toBe(expected));
});

describe('accounts', () => {
  const account = signupInput.parse({
    email: 'Asha@Example.com',
    password: 'correct horse battery',
    profile: {
      diet: 'vegetarian',
      allergens: ['Peanuts'],
      city: 'bangalore',
      address_line: '12 MG Road',
      default_budget: 500,
    },
  });

  it('signs up, logs in and rejects bad credentials', async () => {
    const userId = await signUp(db, account);
    expect(await logIn(db, { email: 'asha@example.com', password: account.password })).toBe(userId);
    const wrong = await failureOf(logIn(db, { email: account.email, password: 'wrong password' }));
    const unknown = await failureOf(logIn(db, { email: 'x@example.com', password: 'whatever12' }));
    expect(wrong.message).toBe(unknown.message);
    expect(await codeOf(signUp(db, account))).toBe('EMAIL_TAKEN');
  });

  it('keeps the name optional, and changes it only when asked', async () => {
    const { profile, ...credentials } = account;
    const named = await signUp(db, {
      ...credentials,
      email: 'named@example.com',
      profile: { ...profile, name: 'Asha Rao' },
    });
    const token = await issueToken(db, named, 'session');
    const user = await authenticate(db, token, ['session']);
    expect(user.profile.name).toBe('Asha Rao');
    expect((await createUser(db)).profile.name).toBeNull();

    expect((await updateProfile(db, user, { diet: 'jain' })).name).toBe('Asha Rao');
    expect((await updateProfile(db, user, { name: null })).name).toBeNull();
    expect(profileUpdateInput.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('starts in light mode and remembers the theme of each user', async () => {
    const [asha, ravi] = [await createUser(db), await createUser(db)];
    expect(asha.profile.theme).toBe('light');

    const profile = await updateProfile(db, asha, { theme: 'dark' });
    const token = await issueToken(db, asha.id, 'session');
    const nextSession = await authenticate(db, token, ['session']);
    expect(nextSession.profile.theme).toBe('dark');
    expect((await updateProfile(db, { ...asha, profile }, { diet: 'jain' })).theme).toBe('dark');

    const other = await issueToken(db, ravi.id, 'session');
    expect((await authenticate(db, other, ['session'])).profile.theme).toBe('light');
    expect(profileUpdateInput.safeParse({ theme: 'purple' }).success).toBe(false);
  });

  it('keeps session and MCP tokens separate, and rotation revokes the old one', async () => {
    const user = await createUser(db);
    const session = await issueToken(db, user.id, 'session');
    expect(await codeOf(authenticate(db, session, ['mcp']))).toBe('UNAUTHENTICATED');

    const first = await rotateMcpToken(db, user.id);
    const second = await rotateMcpToken(db, user.id);
    expect(await codeOf(authenticate(db, first, ['mcp']))).toBe('UNAUTHENTICATED');
    expect((await authenticate(db, second, ['mcp'])).id).toBe(user.id);
  });
});

const ALLOWED_VEG_TYPES = {
  veg: ['veg'],
  jain: ['veg'],
  eggetarian: ['veg', 'egg'],
  nonveg: ['veg', 'egg', 'nonveg'],
};

describe('search', () => {
  it('never returns an unsafe dish, for every diet and allergen', async () => {
    for (const diet of DIETS) {
      for (const allergen of ALLERGENS) {
        const user = await createUser(db, { diet, allergens: [allergen] });
        const result = await search(user, { limit: 20 });
        for (const dish of result.restaurants.flatMap((r) => r.matching_dishes)) {
          // Checked against raw dish data, not findConflicts, so a bug there cannot hide here.
          const label = `${dish.name} for ${diet}/${allergen}`;
          expect(dish.allergens, label).not.toContain(allergen);
          expect(ALLOWED_VEG_TYPES[diet], label).toContain(dish.veg_type);
          if (diet === 'jain') expect(dish.jain_friendly, label).toBe(true);
        }
      }
    }
  });

  it('understands words that a filter already covers, and only those', async () => {
    const user = await createUser(db, { diet: 'veg' });
    const spicy = await search(user, { query: 'spicy veg food', min_spice: 3 });
    const found = spicy.restaurants.flatMap((r) => r.matching_dishes);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((dish) => dish.spice_level >= 3)).toBe(true);

    // Without the spice filter, dropping "spicy" would pass off mild dishes as a match.
    expect((await search(user, { query: 'spicy paneer' })).restaurants).toEqual([]);
    expect((await search(user, { query: 'spicy unicorn', min_spice: 3 })).restaurants).toEqual([]);
    // Dish names are in Roman letters, so this matches nothing rather than everything.
    expect((await search(user, { query: 'पनीर' })).restaurants).toEqual([]);
  });

  it('applies price, spice and ETA filters together', async () => {
    const user = await createUser(db, { diet: 'veg', allergens: ['peanut'] });
    const result = await search(user, { max_price: 300, min_spice: 3, max_eta_minutes: 30 });
    const found = result.restaurants.flatMap((r) => r.matching_dishes);
    expect(found.length).toBeGreaterThan(0);
    for (const dish of found) {
      expect(dish.price).toBeLessThanOrEqual(300);
      expect(dish.spice_level).toBeGreaterThanOrEqual(3);
      expect(dish.eta_minutes).toBeLessThanOrEqual(30);
    }
  });

  it('explains matches it withheld because of an allergen', async () => {
    const user = await createUser(db, { allergens: ['shellfish'], city: 'Chennai' });
    const result = await search(user, { query: 'prawn curry' });
    expect(result.restaurants).toEqual([]);
    expect(result.blocked_by_profile.count).toBeGreaterThan(0);
    expect(result.blocked_by_profile.examples[0]).toContain('contains shellfish');
  });

  it('suggests similar names for a restaurant that does not exist', async () => {
    const result = await search(await createUser(db), { restaurant_name: 'Spice House 7' });
    expect(result.restaurants).toEqual([]);
    expect(result.did_you_mean.length).toBeGreaterThan(0);
  });

  it('lists closed restaurants separately', async () => {
    const result = await search(await createUser(db), { restaurant_name: 'Spice Junction 13' });
    expect(result.restaurants).toEqual([]);
    expect(result.closed_matches).toEqual(['Spice Junction 13']);
  });
});

describe('cart guardrails', () => {
  it('refuses hidden allergens: paneer biryani contains tree nuts', async () => {
    const user = await createUser(db, { allergens: ['tree_nut'], city: 'Mumbai' });
    const dish = await dishNamed('Paneer Biryani', 'Mumbai');
    expect(await codeOf(add(user, { dish_id: dish.id }))).toBe('ALLERGEN_CONFLICT');
    expect((await viewCart(db, user)).items).toEqual([]);
  });

  it('refuses dishes that break the diet', async () => {
    const user = await createUser(db, { diet: 'veg' });
    const brownie = await dishNamed('Chocolate Brownie');
    expect(await codeOf(add(user, { dish_id: brownie.id }))).toBe('DIET_CONFLICT');
  });

  it('refuses closed restaurants and other cities', async () => {
    const user = await createUser(db);
    const closedMenu = await getMenu(db, user, 'R013');
    const closedDish = closedMenu.dishes[0]?.dish_id;
    expect(closedMenu.dishes.every((dish) => !dish.orderable)).toBe(true);
    expect(await codeOf(add(user, { dish_id: closedDish }))).toBe('RESTAURANT_CLOSED');

    const visitor = await createUser(db, { city: 'Pune' });
    expect(await codeOf(add(visitor, { dish_id: 'D0001' }))).toBe('OUT_OF_DELIVERY_AREA');
  });

  it('adds, sets and removes quantities, up to the limit', async () => {
    const user = await createUser(db);
    await add(user, { dish_id: 'D0001' });
    expect((await add(user, { dish_id: 'D0001' })).items[0]?.quantity).toBe(2);
    expect((await add(user, { dish_id: 'D0001', quantity: 5, mode: 'set' })).total).toBe(343 * 5);
    expect(await codeOf(add(user, { dish_id: 'D0001', quantity: 16 }))).toBe('QUANTITY_LIMIT');
    const emptied = await add(user, { dish_id: 'D0001', quantity: 0, mode: 'set' });
    expect(emptied).toMatchObject({ items: [], restaurant: null, total: 0 });
  });

  it('needs consent before switching restaurant', async () => {
    const user = await createUser(db);
    const other = await dishNamed('Chocolate Brownie');
    await add(user, { dish_id: 'D0001' });
    expect(await codeOf(add(user, { dish_id: other.id }))).toBe('DIFFERENT_RESTAURANT');
    const cart = await add(user, { dish_id: other.id, replace_cart: true });
    expect(cart.items.map((item) => item.dish_id)).toEqual([other.id]);
  });
});

describe('checkout', () => {
  async function userWithCart(quantity = 1, budget?: number) {
    const user = await createUser(db, { budget });
    await add(user, { dish_id: 'D0001', quantity });
    return user;
  }

  it('places a confirmed order and empties the cart', async () => {
    const user = await userWithCart();
    const preview = await previewOrder(db, user, {});
    const order = await placeOrder(db, user, preview.confirmation_id);
    expect(order).toMatchObject({ status: 'PLACED', total: 343, cancellable: true });
    expect((await viewCart(db, user)).items).toEqual([]);
  });

  it('rejects made-up, expired, reused and stolen confirmation ids', async () => {
    const user = await userWithCart();
    expect(await codeOf(placeOrder(db, user, 'cnf_made_up'))).toBe('CONFIRMATION_INVALID');

    const { confirmation_id: id } = await previewOrder(db, user, {});
    expect(await codeOf(placeOrder(db, user, id, minutesFromNow(11)))).toBe('CONFIRMATION_EXPIRED');

    const thief = await userWithCart();
    expect(await codeOf(placeOrder(db, thief, id))).toBe('CONFIRMATION_INVALID');

    await placeOrder(db, user, id);
    await add(user, { dish_id: 'D0001' });
    expect(await codeOf(placeOrder(db, user, id))).toBe('CONFIRMATION_ALREADY_USED');
  });

  it('rejects a confirmation when the cart or address changed afterwards', async () => {
    const user = await userWithCart();
    const first = await previewOrder(db, user, {});
    await add(user, { dish_id: 'D0001' });
    expect(await codeOf(placeOrder(db, user, first.confirmation_id))).toBe('CART_CHANGED');

    const second = await previewOrder(db, user, {});
    const profile = await updateProfile(db, user, { address_line: '221B Baker Street' });
    const moved = placeOrder(db, { ...user, profile }, second.confirmation_id);
    expect(await codeOf(moved)).toBe('CART_CHANGED');
  });

  it('re-checks allergens at checkout, in case the profile changed', async () => {
    const user = await createUser(db);
    const dish = await dishNamed('Kung Pao Chicken');
    await add(user, { dish_id: dish.id });
    const { confirmation_id: id } = await previewOrder(db, user, {});
    const profile = await updateProfile(db, user, { allergens: ['peanut'] });
    const allergic = { ...user, profile };
    expect((await viewCart(db, allergic)).issues).toHaveLength(1);
    expect(await codeOf(previewOrder(db, allergic, {}))).toBe('ALLERGEN_CONFLICT');
    expect(await codeOf(placeOrder(db, allergic, id))).toBe('ALLERGEN_CONFLICT');
  });

  it('creates one order when the same confirmation is used concurrently', async () => {
    const user = await userWithCart();
    const { confirmation_id: id } = await previewOrder(db, user, {});
    const results = await Promise.allSettled([1, 2, 3].map(() => placeOrder(db, user, id)));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await db.select().from(orders).where(eq(orders.userId, user.id))).toHaveLength(1);
  });

  it('refuses a preview above the limit stated in the request', async () => {
    const user = await userWithCart();
    expect(await codeOf(previewOrder(db, user, { max_total: 300 }))).toBe('OVER_MAX_TOTAL');
  });

  it.each([
    ['above ₹2,000', 6, undefined, ['HIGH_VALUE_ORDER']],
    ['above the default budget', 2, 500, ['OVER_DEFAULT_BUDGET']],
    ['above both', 6, 500, ['OVER_DEFAULT_BUDGET', 'HIGH_VALUE_ORDER']],
  ])('asks twice %s', async (_label, quantity, budget, reasons) => {
    const user = await userWithCart(quantity, budget);
    const preview = await previewOrder(db, user, {});
    expect(preview.step_up_reasons).toEqual(reasons);

    const error = await failureOf(placeOrder(db, user, preview.confirmation_id));
    expect(error.code).toBe('RECONFIRMATION_REQUIRED');
    expect(await codeOf(getOrder(db, user))).toBe('NOT_FOUND');

    const order = await placeOrder(db, user, String(error.details.confirmation_id));
    expect(order.status).toBe('PLACED');
  });
});

describe('orders', () => {
  it('cancels before preparation only, and hides other users orders', async () => {
    const user = await createUser(db);
    const placeOne = async () => {
      await add(user, { dish_id: 'D0001' });
      return placeOrder(db, user, (await previewOrder(db, user, {})).confirmation_id);
    };
    const first = await placeOne();
    const stranger = await createUser(db);
    expect(await codeOf(getOrder(db, stranger, first.order_id))).toBe('NOT_FOUND');
    expect(await codeOf(cancelOrder(db, stranger, first.order_id))).toBe('NOT_FOUND');
    expect((await cancelOrder(db, user, first.order_id)).status).toBe('CANCELLED');
    expect(await codeOf(cancelOrder(db, user, first.order_id))).toBe('NOT_CANCELLABLE');

    const second = await placeOne();
    const later = minutesFromNow(5);
    expect((await getOrder(db, user, second.order_id, later)).status).toBe('OUT_FOR_DELIVERY');
    expect(await codeOf(cancelOrder(db, user, second.order_id, later))).toBe('NOT_CANCELLABLE');
  });

  it('lists a user’s own orders, newest first, each with its own items', async () => {
    const user = await createUser(db);
    expect(await listOrders(db, user)).toEqual([]);
    const placeOne = async (quantity: number) => {
      await add(user, { dish_id: 'D0001', quantity });
      return placeOrder(db, user, (await previewOrder(db, user, {})).confirmation_id);
    };
    const first = await placeOne(1);
    const second = await placeOne(2);

    const listed = await listOrders(db, user);
    expect(listed.map((order) => order.order_id)).toEqual([second.order_id, first.order_id]);
    expect(listed.map((order) => order.items.map((item) => item.quantity))).toEqual([[2], [1]]);
    expect(await listOrders(db, await createUser(db))).toEqual([]);
  });

  it('reports each new status to a watcher and stops once delivered', async () => {
    const user = await createUser(db);
    await add(user, { dish_id: 'D0001' });
    const { confirmation_id: id } = await previewOrder(db, user, {});
    const placed = await placeOrder(db, user, id);

    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const seen: string[] = [];
      for await (const order of watchOrder(db, user, placed.order_id, 1)) {
        if (seen.at(-1) !== order.status) seen.push(order.status);
        vi.setSystemTime(Date.now() + 15_000);
      }
      expect(seen).toEqual(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    } finally {
      vi.useRealTimers();
    }
  });
});
