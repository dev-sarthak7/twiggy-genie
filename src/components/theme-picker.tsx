'use client';

import { useRouter } from 'next/navigation';
import { THEME_COOKIE, THEMES, type Theme } from '@/lib/theme';
import { Choice } from './choice';

const ONE_YEAR_IN_SECONDS = 365 * 24 * 60 * 60;

/** Kept in a cookie, not in the profile, so the server knows it before anyone has signed in. */
export function ThemePicker({ current }: { current: Theme }) {
  const router = useRouter();

  function choose(theme: Theme) {
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is still missing in some browsers.
    document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${ONE_YEAR_IN_SECONDS}; samesite=lax`;
    // Change the colours at once. The refresh then updates what the server rendered.
    document.documentElement.dataset.theme = theme;
    router.refresh();
  }

  return (
    <fieldset>
      <legend className="sr-only">Appearance</legend>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(THEMES) as Theme[]).map((theme) => (
          <Choice
            key={theme}
            type="radio"
            name="theme"
            value={theme}
            label={THEMES[theme]}
            checked={theme === current}
            onChange={() => choose(theme)}
          />
        ))}
      </div>
    </fieldset>
  );
}
