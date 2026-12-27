const RUPEES = new Intl.NumberFormat('en-IN');

export const formatRupees = (amount: number): string => `₹${RUPEES.format(amount)}`;

/** tree_nut becomes "tree nut". */
export const humanise = (tag: string): string => tag.replaceAll('_', ' ');

export const plural = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

// Every city Twiggy delivers in shares one time zone. Naming it keeps the server, which runs in
// UTC, and the browser in agreement.
const IN_INDIA = { timeZone: 'Asia/Kolkata' } as const;
const DATE_TIME = new Intl.DateTimeFormat('en-IN', {
  ...IN_INDIA,
  dateStyle: 'medium',
  timeStyle: 'short',
});
const TIME = new Intl.DateTimeFormat('en-IN', { ...IN_INDIA, timeStyle: 'short' });

export const formatDateTime = (iso: string): string => DATE_TIME.format(new Date(iso));
export const formatTime = (iso: string): string => TIME.format(new Date(iso));

/** The name is optional, so an order may be addressed to the place alone. */
export const formatRecipient = (name: string | null, address: string): string =>
  name ? `${name}, ${address}` : address;
