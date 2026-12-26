import { describe, expect, it } from 'vitest';
import { parseAllergen } from '@/server/domain/allergens';
import { CITY_CENTRES } from '@/server/domain/cities';
import { travelMinutes } from '@/server/domain/delivery';
import { type DishTraits, findConflicts } from '@/server/domain/diet';
import {
  currentStatus,
  isCancellable,
  type OrderTiming,
  timelineSoFar,
} from '@/server/domain/order-lifecycle';
import { matchesAllWords } from '@/server/domain/text-match';

const dish = (traits: Partial<DishTraits>): DishTraits => ({
  vegType: 'veg',
  jainFriendly: false,
  allergens: [],
  ...traits,
});

describe('dietary rules', () => {
  it.each([
    ['veg', { vegType: 'egg' }, false],
    ['veg', { vegType: 'veg' }, true],
    ['eggetarian', { vegType: 'egg' }, true],
    ['eggetarian', { vegType: 'nonveg' }, false],
    ['jain', { vegType: 'veg' }, false],
    ['jain', { vegType: 'veg', jainFriendly: true }, true],
    ['jain', { vegType: 'nonveg', jainFriendly: true }, false],
    ['nonveg', { vegType: 'nonveg' }, true],
  ] as const)('%s with %o is allowed: %s', (diet, traits, allowed) => {
    expect(findConflicts(dish(traits), { diet, allergens: [] }).length === 0).toBe(allowed);
  });

  it('reports allergen and diet conflicts together', () => {
    const conflicts = findConflicts(dish({ vegType: 'nonveg', allergens: ['peanut', 'soy'] }), {
      diet: 'veg',
      allergens: ['peanut'],
    });
    expect(conflicts).toEqual([
      { kind: 'allergen', allergens: ['peanut'] },
      { kind: 'diet', diet: 'veg' },
    ]);
  });
});

describe('allergen parsing', () => {
  it.each([
    ['Peanuts', ['peanut']],
    ['tree nuts', ['tree_nut']],
    ['nuts', ['peanut', 'tree_nut']],
    ['prawns', ['shellfish']],
  ])('maps %s', (input, expected) => expect(parseAllergen(input)).toEqual(expected));

  it('returns null for allergens the dataset cannot track', () => {
    expect(parseAllergen('sesame')).toBeNull();
  });
});

describe('delivery time', () => {
  it('grows with distance and is zero at the door', () => {
    const home = CITY_CENTRES.Pune;
    expect(travelMinutes(home, home)).toBe(0);
    // 0.09 degrees of latitude is 10 km; x1.3 at 25 km/h is about 31.2 minutes.
    expect(travelMinutes({ ...home, lat: home.lat + 0.09 }, home)).toBe(32);
  });
});

describe('order simulator', () => {
  const placedAt = new Date('2026-12-26T12:00:00Z');
  const order: OrderTiming = {
    placedAt,
    prepMinutes: 20,
    travelMinutes: 10,
    simulationSpeed: 2,
    cancelledAt: null,
  };
  const minutesIn = (realMinutes: number) => new Date(placedAt.getTime() + realMinutes * 60_000);

  it.each([
    [0, 'PLACED'],
    [1, 'ACCEPTED'],
    [4, 'PREPARING'],
    [10, 'OUT_FOR_DELIVERY'],
    [15, 'DELIVERED'],
    [999, 'DELIVERED'],
  ])('is at the right stage after %i real minutes: %s', (minutes, status) => {
    expect(currentStatus(order, minutesIn(minutes))).toBe(status);
  });

  it('freezes at cancellation', () => {
    const cancelled = { ...order, cancelledAt: minutesIn(2) };
    expect(timelineSoFar(cancelled, minutesIn(500)).map((entry) => entry.status)).toEqual([
      'PLACED',
      'ACCEPTED',
      'CANCELLED',
    ]);
  });

  it('allows cancellation only before preparation', () => {
    expect(isCancellable('ACCEPTED')).toBe(true);
    expect(isCancellable('PREPARING')).toBe(false);
    expect(isCancellable('CANCELLED')).toBe(false);
  });
});

describe('text matching', () => {
  it('ignores plurals and word order, and needs every word', () => {
    expect(matchesAllWords('biryanis paneer', 'Paneer Biryani (Large)')).toBe(true);
    expect(matchesAllWords('chicken biryani', 'Paneer Biryani')).toBe(false);
    expect(matchesAllWords('egg', 'Veg Thali')).toBe(false);
  });
});
