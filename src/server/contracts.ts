/**
 * Wire contract shared by the REST API and the MCP server. Descriptions here are read by
 * language models as tool documentation, so they state rules as well as types.
 */
import { z } from 'zod';
import { ALLERGENS, type Allergen, parseAllergen } from './domain/allergens';
import { CITIES, parseCity } from './domain/cities';
import { DIETS, VEG_TYPES } from './domain/diet';
import { MAX_DISH_QUANTITY } from './domain/limits';
import { ORDER_STAGES } from './domain/order-lifecycle';
import { THEMES } from './domain/theme';

const rupees = z.number().int().nonnegative();

// ---------------------------------------------------------------- shared field parsers

const dietField = z.preprocess((value) => {
  if (typeof value !== 'string') return value;
  const word = value.toLowerCase().replace(/[^a-z]/g, '');
  return word === 'vegetarian' ? 'veg' : word === 'nonvegetarian' ? 'nonveg' : word;
}, z.enum(DIETS));

const allergensField = z.array(z.string()).transform((words, ctx): Allergen[] => {
  const tags = new Set<Allergen>();
  for (const word of words) {
    const parsed = parseAllergen(word);
    if (!parsed) {
      ctx.addIssue({
        code: 'custom',
        message: `"${word}" is not an allergen we track. Supported: ${ALLERGENS.join(', ')}`,
      });
      continue;
    }
    for (const tag of parsed) tags.add(tag);
  }
  return [...tags];
});

const cityField = z.string().transform((value, ctx) => {
  const city = parseCity(value);
  if (city) return city;
  ctx.addIssue({ code: 'custom', message: `Twiggy delivers in ${CITIES.join(', ')}` });
  return z.NEVER;
});

// ---------------------------------------------------------------- account inputs

export const evalTokenInput = z.object({
  diet: dietField.default('nonveg'),
  allergens: allergensField.default([]),
  city: cityField.default('Bengaluru'),
  budget: rupees.positive().nullish(),
});

const profileFields = z.object({
  name: z.string().trim().min(1).max(80).nullish(),
  diet: dietField,
  allergens: allergensField,
  city: cityField,
  address_line: z.string().trim().min(5).max(200),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  default_budget: rupees.positive().nullable(),
});

const credentials = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(10).max(200),
});

export const signupInput = credentials.extend({ profile: profileFields });
export const loginInput = credentials;
export const profileUpdateInput = profileFields.partial().extend({
  theme: z.enum(THEMES).optional(),
});

export const chatId = z.uuid();
export const chatInput = z.object({
  chat_id: chatId,
  text: z.string().trim().min(1).max(1000),
});

/** One row of the user's list of past chats. */
export interface ChatSummary {
  id: string;
  title: string;
  updated_at: string;
}

export type ProfileInput = z.infer<typeof profileFields>;

// ---------------------------------------------------------------- tool inputs

export const searchInput = z.object({
  query: z
    .string()
    .max(100)
    .optional()
    .describe('Dish or cuisine words, e.g. "paneer biryani". Leave out adjectives and prices.'),
  restaurant_name: z
    .string()
    .max(100)
    .optional()
    .describe('Use when the user names a restaurant. Unknown names return did_you_mean.'),
  cuisine: z
    .string()
    .max(50)
    .optional()
    .describe(
      'One of: Biryani, Chinese, Desserts, Healthy, North Indian, Seafood, South Indian, Street Food.',
    ),
  veg_only: z.boolean().optional().describe('Restrict to vegetarian dishes for this search.'),
  exclude_allergens: z
    .array(z.enum(ALLERGENS))
    .optional()
    .describe('Extra allergens to avoid, on top of those in the profile.'),
  max_price: rupees.optional().describe('Highest price of a single dish, in rupees.'),
  min_rating: z.number().min(0).max(5).optional().describe('Lowest restaurant rating.'),
  max_eta_minutes: z.number().int().positive().optional().describe('Prep plus travel time.'),
  min_spice: z.number().int().min(0).max(5).optional().describe('"Spicy" means 3 or more.'),
  max_spice: z.number().int().min(0).max(5).optional().describe('"Mild" means 1 or less.'),
  sort_by: z.enum(['rating', 'price', 'eta']).default('rating'),
  limit: z.number().int().min(1).max(20).default(5).describe('How many restaurants to return.'),
});

export const menuInput = z.object({
  restaurant_id: z.string().describe('For example R001.'),
});

export const addToCartInput = z.object({
  dish_id: z.string().describe('For example D0001.'),
  quantity: z
    .number()
    .int()
    .min(0)
    .max(MAX_DISH_QUANTITY)
    .default(1)
    .describe('With mode "set", 0 removes the dish.'),
  mode: z
    .enum(['add', 'set'])
    .default('add')
    .describe('"add" increases the quantity. "set" replaces it: use for "make it two" or removal.'),
  replace_cart: z
    .boolean()
    .default(false)
    .describe(
      'A cart holds one restaurant. Set true only if the user agreed to discard the current cart.',
    ),
});

export const previewInput = z.object({
  max_total: rupees
    .positive()
    .optional()
    .describe(
      'A spending limit the user stated in the conversation, in rupees. Always pass it when there is ' +
        'one. Leave it out otherwise: the default budget is checked separately.',
    ),
});

export const placeOrderInput = z.object({
  confirmation_id: z
    .string()
    .describe('From preview_order, used only after the user has seen the preview and said yes.'),
});

export const trackOrderInput = z.object({
  order_id: z.string().optional().describe('Defaults to the most recent order.'),
});

export const cancelOrderInput = z.object({ order_id: z.string() });

// ---------------------------------------------------------------- outputs

const dishOutput = z.object({
  dish_id: z.string(),
  name: z.string(),
  price: rupees,
  veg_type: z.enum(VEG_TYPES),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.enum(ALLERGENS)),
  rating: z.number(),
  eta_minutes: z.number(),
});

const restaurantOutput = z.object({
  restaurant_id: z.string(),
  name: z.string(),
  cuisine: z.string(),
  city: z.enum(CITIES),
  rating: z.number(),
  price_band: z.number(),
  is_open: z.boolean(),
  open_hours: z.string(),
  distance_km: z.number(),
});

export const searchOutput = z.object({
  restaurants: z.array(restaurantOutput.extend({ matching_dishes: z.array(dishOutput) })),
  total_matching_restaurants: z.number(),
  blocked_by_profile: z
    .object({ count: z.number(), examples: z.array(z.string()) })
    .describe('Dishes that matched but are unsafe for this user. Explain these; never offer them.'),
  closed_matches: z.array(z.string()).describe('Matching restaurants that are closed.'),
  did_you_mean: z.array(z.string()).describe('Similar names when restaurant_name is unknown.'),
});

export const menuOutput = z.object({
  restaurant: restaurantOutput,
  dishes: z.array(
    dishOutput.extend({
      orderable: z.boolean(),
      blocked_reasons: z.array(z.string()),
    }),
  ),
});

const cartItemOutput = z.object({
  dish_id: z.string(),
  name: z.string(),
  quantity: z.number(),
  unit_price: rupees,
  line_total: rupees,
});

const restaurantRef = z.object({ restaurant_id: z.string(), name: z.string() });

export const cartOutput = z.object({
  restaurant: restaurantRef.nullable(),
  items: z.array(cartItemOutput),
  total: rupees.describe('Final amount in rupees. Twiggy adds no fees.'),
  eta_minutes: z.number().nullable(),
  default_budget: rupees.nullable(),
  over_default_budget: z.boolean(),
  issues: z.array(z.string()).describe('Reasons this cart cannot be ordered as it stands.'),
});

export const STEP_UP_REASONS = ['OVER_DEFAULT_BUDGET', 'HIGH_VALUE_ORDER'] as const;
export type StepUpReason = (typeof STEP_UP_REASONS)[number];

export const previewOutput = z.object({
  confirmation_id: z.string(),
  expires_at: z.string(),
  restaurant: restaurantRef,
  items: z.array(cartItemOutput),
  total: rupees,
  eta_minutes: z.number(),
  delivery_address: z.string(),
  step_up_reasons: z
    .array(z.enum(STEP_UP_REASONS))
    .describe('If not empty, the user must confirm twice. Tell them why.'),
  next_step: z.string(),
});

const orderStatus = z.enum([...ORDER_STAGES, 'CANCELLED']);

export const orderOutput = z.object({
  order_id: z.string(),
  status: orderStatus,
  restaurant: restaurantRef,
  items: z.array(cartItemOutput),
  total: rupees,
  delivery_address: z.string(),
  minutes_remaining: z.number(),
  cancellable: z.boolean(),
  timeline: z.array(z.object({ status: orderStatus, at: z.string() })),
});

export type SearchInput = z.infer<typeof searchInput>;
export type AddToCartInput = z.infer<typeof addToCartInput>;
export type PreviewInput = z.infer<typeof previewInput>;
export type SearchOutput = z.infer<typeof searchOutput>;
export type MenuOutput = z.infer<typeof menuOutput>;
export type CartOutput = z.infer<typeof cartOutput>;
export type PreviewOutput = z.infer<typeof previewOutput>;
export type OrderOutput = z.infer<typeof orderOutput>;
