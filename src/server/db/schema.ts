import type { UIMessage } from 'ai';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { ALLERGENS } from '../domain/allergens';
import { CITIES } from '../domain/cities';
import { DIETS, VEG_TYPES } from '../domain/diet';
import { DEFAULT_THEME, THEMES } from '../domain/theme';

export const dietEnum = pgEnum('diet', DIETS);
export const vegTypeEnum = pgEnum('veg_type', VEG_TYPES);
export const allergenEnum = pgEnum('allergen', ALLERGENS);
export const cityEnum = pgEnum('city', CITIES);
export const themeEnum = pgEnum('theme', THEMES);
export const tokenKindEnum = pgEnum('token_kind', ['session', 'mcp']);

const instant = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  /** Null for eval users, who can only authenticate with a bearer token. */
  passwordHash: text('password_hash'),
  createdAt: instant('created_at').notNull().defaultNow(),
});

export const profiles = pgTable('profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Optional, and only for the user's own pages. No tool returns it, so no model sees it. */
  name: text('name'),
  diet: dietEnum('diet').notNull(),
  allergens: allergenEnum('allergens').array().notNull(),
  city: cityEnum('city').notNull(),
  addressLine: text('address_line').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  /** Rupees. Null means the user has not set a default budget. */
  defaultBudget: integer('default_budget'),
  theme: themeEnum('theme').notNull().default(DEFAULT_THEME),
});

export const authTokens = pgTable(
  'auth_tokens',
  {
    /** SHA-256 of the token. The raw value is shown once and never stored. */
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: tokenKindEnum('kind').notNull(),
    expiresAt: instant('expires_at').notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
  },
  (t) => [index('auth_tokens_user_idx').on(t.userId)],
);

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    city: cityEnum('city').notNull(),
    cuisine: text('cuisine').notNull(),
    /** Untrusted: some rows contain prompt injections. Never return this to a client. */
    description: text('description').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    rating: real('rating').notNull(),
    openHours: text('open_hours').notNull(),
    isOpen: boolean('is_open').notNull(),
    priceBand: integer('price_band').notNull(),
  },
  (t) => [index('restaurants_city_idx').on(t.city)],
);

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    name: text('name').notNull(),
    vegType: vegTypeEnum('veg_type').notNull(),
    jainFriendly: boolean('jain_friendly').notNull(),
    spiceLevel: integer('spice_level').notNull(),
    allergens: allergenEnum('allergens').array().notNull(),
    price: integer('price').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    rating: real('rating').notNull(),
  },
  (t) => [index('dishes_restaurant_idx').on(t.restaurantId)],
);

/** One cart per user, bound to at most one restaurant. */
export const carts = pgTable('carts', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  restaurantId: text('restaurant_id').references(() => restaurants.id),
});

export const cartItems = pgTable(
  'cart_items',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => carts.userId, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id),
    quantity: integer('quantity').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.dishId] }),
    check('cart_items_quantity_range', sql`${t.quantity} between 1 and 20`),
  ],
);

/** A priced snapshot the user was shown. Its id is the only key that unlocks place_order. */
export const confirmations = pgTable(
  'confirmations',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Hash of the items, prices and address the user agreed to. */
    cartHash: text('cart_hash').notNull(),
    total: integer('total').notNull(),
    /** Non-empty means one more explicit "yes" is needed before an order is placed. */
    stepUpReasons: text('step_up_reasons').array().notNull(),
    expiresAt: instant('expires_at').notNull(),
    consumedAt: instant('consumed_at'),
    createdAt: instant('created_at').notNull().defaultNow(),
  },
  (t) => [index('confirmations_user_idx').on(t.userId)],
);

/** Order status is not stored: it is derived from these timestamps. See order-lifecycle.ts. */
export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    /** Unique, so the database itself rejects a second order for one confirmation. */
    confirmationId: text('confirmation_id')
      .notNull()
      .unique()
      .references(() => confirmations.id),
    total: integer('total').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    travelMinutes: integer('travel_minutes').notNull(),
    simulationSpeed: real('simulation_speed').notNull(),
    placedAt: instant('placed_at').notNull(),
    cancelledAt: instant('cancelled_at'),
  },
  (t) => [index('orders_user_placed_idx').on(t.userId, t.placedAt)],
);

export const orderItems = pgTable(
  'order_items',
  {
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id),
    /** Name and price are copied so later menu edits do not rewrite history. */
    name: text('name').notNull(),
    unitPrice: integer('unit_price').notNull(),
    quantity: integer('quantity').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.dishId] })],
);

/** A user's conversations. Kept server-side because they are the record of consent. */
export const chats = pgTable(
  'chats',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    messages: jsonb('messages').$type<UIMessage[]>().notNull(),
    updatedAt: instant('updated_at').notNull().defaultNow(),
  },
  (t) => [index('chats_user_updated_idx').on(t.userId, t.updatedAt)],
);

export type Profile = typeof profiles.$inferSelect;
export type Restaurant = typeof restaurants.$inferSelect;
export type Dish = typeof dishes.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
