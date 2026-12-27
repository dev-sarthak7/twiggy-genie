export const THEMES = { system: 'Match my device', light: 'Light', dark: 'Dark' } as const;
export type Theme = keyof typeof THEMES;

export const THEME_COOKIE = 'twiggy_theme';

/** The saved choice. Anything missing or unknown means "match my device". */
export const readTheme = (value: string | undefined): Theme =>
  value === 'light' || value === 'dark' ? value : 'system';
