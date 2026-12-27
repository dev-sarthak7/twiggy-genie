import type { OrderOutput } from '@/server/contracts';

/** For example "1 × Masala Dosa, 2 × Filter Coffee". */
export const summariseItems = (items: OrderOutput['items']): string =>
  items.map(({ quantity, name }) => `${quantity} × ${name}`).join(', ');

/**
 * What "Order again" says to Genie. Going through the chat means today's prices, opening hours and
 * the user's current allergies are all checked, and nothing is placed without a new yes.
 */
export const reorderMessage = ({ restaurant, items }: OrderOutput): string =>
  `Order this again from ${restaurant.name}: ${summariseItems(items)}`;
