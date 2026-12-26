import { formatRupees, humanise, plural } from './format';
import type { ToolCall } from './tool-outcome';

interface TraceLine {
  /** What Genie did, for example `Searched for "paneer biryani", up to ₹300`. */
  action: string;
  /** What came of it. Empty while the call is running. */
  result: string;
}

type Fields = Record<string, unknown>;

const listOf = (value: unknown): Fields[] => (Array.isArray(value) ? value : []);
const nameIn = (value: unknown): string => String((value as Fields | undefined)?.name ?? '');

function describeSearch(input: Fields): string {
  const subject = input.query ?? input.restaurant_name ?? input.cuisine;
  const filters = [
    input.query && input.cuisine && `${input.cuisine}`,
    input.veg_only && 'veg only',
    input.max_price !== undefined && `up to ${formatRupees(Number(input.max_price))}`,
    input.min_spice !== undefined && `spice ${input.min_spice} or more`,
    input.max_spice !== undefined && `spice ${input.max_spice} or less`,
    input.min_rating !== undefined && `rated ${input.min_rating} or more`,
    input.max_eta_minutes !== undefined && `within ${input.max_eta_minutes} min`,
    ...(Array.isArray(input.exclude_allergens)
      ? input.exclude_allergens.map((allergen) => `no ${humanise(String(allergen))}`)
      : []),
  ].filter(Boolean);
  return [subject ? `Searched for “${subject}”` : 'Searched nearby restaurants', ...filters].join(
    ', ',
  );
}

function describeCartChange({ input, outcome }: ToolCall): string {
  const items = outcome.status === 'ok' ? listOf(outcome.data.items) : [];
  const dish = nameIn(items.find((item) => item.dish_id === input.dish_id)) || 'a dish';
  if (input.quantity === 0) return 'Removed a dish from the cart';
  return input.mode === 'set'
    ? `Set ${dish} to ${input.quantity ?? 1}`
    : `Added ${input.quantity ?? 1} × ${dish}`;
}

const ACTIONS: Record<string, (call: ToolCall) => string> = {
  search_restaurants: ({ input }) => describeSearch(input),
  get_menu: ({ outcome }) =>
    outcome.status === 'ok' ? `Read the menu at ${nameIn(outcome.data.restaurant)}` : 'Read a menu',
  add_to_cart: describeCartChange,
  view_cart: () => 'Checked the cart',
  preview_order: () => 'Priced the order',
  place_order: () => 'Placed the order',
  track_order: () => 'Checked the order',
  cancel_order: () => 'Cancelled the order',
};

const ATTEMPTS: Record<string, string> = {
  add_to_cart: 'Tried to change the cart',
  preview_order: 'Tried to price the order',
  place_order: 'Tried to place the order',
  cancel_order: 'Tried to cancel the order',
};

const RESULTS: Record<string, (data: Fields) => string> = {
  search_restaurants: (data) => {
    const withheld = Number((data.blocked_by_profile as Fields | undefined)?.count ?? 0);
    const found = plural(Number(data.total_matching_restaurants ?? 0), 'restaurant');
    return withheld > 0 ? `${found}, ${withheld} unsafe dishes left out` : found;
  },
  get_menu: (data) => `${listOf(data.dishes).length} dishes`,
  add_to_cart: (data) => `cart is ${formatRupees(Number(data.total))}`,
  view_cart: (data) => formatRupees(Number(data.total)),
  preview_order: (data) => formatRupees(Number(data.total)),
};

/** Server messages open with the reason and continue with advice meant for the model. */
const FAILURES: Record<string, string> = {
  USER_CONSENT_REQUIRED: 'stopped, because you have not confirmed it yet',
  RECONFIRMATION_REQUIRED: 'needs a second yes from you',
  OVER_MAX_TOTAL: 'over the limit you set',
  UNKNOWN: 'something went wrong',
  INVALID_INPUT: 'the request was not valid',
};
const firstSentence = (message: string) => message.split(/\.\s/)[0]?.replace(/\.$/, '') ?? message;

export function describeToolCall(call: ToolCall): TraceLine {
  const { name, outcome } = call;
  const action = ACTIONS[name]?.(call) ?? humanise(name);
  if (outcome.status === 'running') return { action, result: '' };
  if (outcome.status === 'failed') {
    return {
      action: ATTEMPTS[name] ?? action,
      result: FAILURES[outcome.code] ?? firstSentence(outcome.message),
    };
  }
  return { action, result: RESULTS[name]?.(outcome.data) ?? '' };
}
