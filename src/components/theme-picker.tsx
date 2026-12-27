'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { callApi, messageOf } from '@/lib/api-client';
import { THEMES, type Theme } from '@/server/domain/theme';
import { Choice } from './choice';
import { FormError } from './form-error';

const LABELS: Record<Theme, string> = { light: 'Light', dark: 'Dark', system: 'Match my device' };

/** Saved in the profile, so the choice follows the user to every device they sign in on. */
export function ThemePicker({ current }: { current: Theme }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function choose(theme: Theme) {
    // Change the colours at once. The refresh then updates what the server rendered.
    document.documentElement.dataset.theme = theme;
    setError(null);
    try {
      await callApi('/api/me', 'PATCH', { theme });
      router.refresh();
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  return (
    <fieldset>
      <legend className="sr-only">Appearance</legend>
      <div className="flex flex-wrap gap-2">
        {THEMES.map((theme) => (
          <Choice
            key={theme}
            type="radio"
            name="theme"
            value={theme}
            label={LABELS[theme]}
            checked={theme === current}
            onChange={() => void choose(theme)}
          />
        ))}
      </div>
      <FormError message={error} />
    </fieldset>
  );
}
