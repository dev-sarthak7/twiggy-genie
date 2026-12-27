export const THEMES = ['light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];

/** For new accounts, and for pages where nobody is signed in. */
export const DEFAULT_THEME: Theme = 'light';
