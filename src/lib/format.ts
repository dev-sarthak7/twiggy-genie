const RUPEES = new Intl.NumberFormat('en-IN');

export const formatRupees = (amount: number): string => `₹${RUPEES.format(amount)}`;

/** tree_nut becomes "tree nut". */
export const humanise = (tag: string): string => tag.replaceAll('_', ' ');

export const plural = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;
