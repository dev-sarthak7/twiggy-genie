import { expect, it } from 'vitest';
import { readTheme } from '@/lib/theme';

it('matches the device unless light or dark was chosen', () => {
  expect(readTheme('dark')).toBe('dark');
  expect(readTheme('light')).toBe('light');
  expect(readTheme('system')).toBe('system');
  expect(readTheme(undefined)).toBe('system');
  expect(readTheme('purple')).toBe('system');
});
