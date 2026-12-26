import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bestGuess, withMenuSpelling } from '@/lib/dish-words';

const namesIn = (file: string): string[] =>
  JSON.parse(readFileSync(`data/${file}`, 'utf8')).map(({ name }: { name: string }) => name);

describe('withMenuSpelling', () => {
  it.each([
    ['Italy sambhar', 'idli sambar'],
    ['order two idly and one medu water', 'order two idli and one medu vada'],
    ['masala dosha', 'masala dosa'],
    ['power bhaji and wada pao', 'pav bhaji and vada pav'],
    ['bell puri or pani poori', 'bhel puri or pani puri'],
    ['cholay bhatura', 'chole bhature'],
    ['chicken biriyani under 300', 'chicken biryani under 300'],
    ['kichadi', 'khichdi'],
    ['hacker noodles', 'hakka noodles'],
    ['chilly panneer', 'chilli paneer'],
    ['sprouts chat', 'sprouts chaat'],
    ['kati roll', 'kathi roll'],
  ])('turns %j into %j', (heard, onMenu) => expect(withMenuSpelling(heard)).toBe(onMenu));

  it.each([
    'yes, place the order',
    'no, cancel it',
    'haan bhi, aur ek naan',
    'some water and a power bank',
    'can I chat with the restaurant',
    'it is chilly today, something hot',
    'Italian food for 4 under 1200',
    'इडली सांभर',
  ])('leaves %j alone', (text) => expect(withMenuSpelling(text)).toBe(text));

  it('never respells a name that is already on the menu', () => {
    const names = [...namesIn('dishes.json'), ...namesIn('restaurants.json')].map((name) =>
      name.toLowerCase(),
    );
    expect(names.filter((name) => withMenuSpelling(name) !== name)).toEqual([]);
  });
});

describe('bestGuess', () => {
  it('prefers the guess that names dishes', () => {
    expect(bestGuess(['the belly please', 'dabeli please'])).toBe('dabeli please');
  });

  it('keeps the first guess when no other names more dishes', () => {
    expect(bestGuess(['paneer under 300', 'paneer under 3000'])).toBe('paneer under 300');
    expect(bestGuess([])).toBe('');
  });

  it('never picks a later guess that would approve an order', () => {
    expect(bestGuess(['no those are', 'yes dosa'])).toBe('no those are');
  });
});
