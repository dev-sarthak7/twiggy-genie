import { describe, expect, it } from 'vitest';
import { formatDateTime } from '@/lib/format';
import { isPlainYes } from '@/lib/plain-yes';
import { reorderMessage } from '@/lib/reorder';
import { parseReply } from '@/lib/reply-text';
import type { OrderOutput } from '@/server/contracts';

describe('parseReply', () => {
  it('separates paragraphs from lists and drops bold markers', () => {
    expect(parseReply('I found **two**:\n- Masala Dosa, ₹120\n- Idli, ₹60\n\nWhich one?')).toEqual([
      { kind: 'text', text: 'I found two:' },
      { kind: 'list', items: ['Masala Dosa, ₹120', 'Idli, ₹60'] },
      { kind: 'text', text: 'Which one?' },
    ]);
  });

  it('keeps a list whole when its items are spaced out', () => {
    expect(parseReply('* One\n\n* Two')).toEqual([{ kind: 'list', items: ['One', 'Two'] }]);
  });

  it('keeps line breaks inside a paragraph', () => {
    expect(parseReply('Line one\nLine two')).toEqual([
      { kind: 'text', text: 'Line one\nLine two' },
    ]);
  });

  it('does not mistake prices, ranges or minus signs for list items', () => {
    expect(parseReply('-20% today\n₹300 - ₹400')).toEqual([
      { kind: 'text', text: '-20% today\n₹300 - ₹400' },
    ]);
  });
});

describe('reorderMessage', () => {
  const orderOf = (name: string) =>
    ({
      restaurant: { restaurant_id: 'r1', name },
      items: [
        { dish_id: 'd1', name: 'Masala Dosa', quantity: 2, unit_price: 120, line_total: 240 },
        { dish_id: 'd2', name: 'Filter Coffee', quantity: 1, unit_price: 40, line_total: 40 },
      ],
    }) as OrderOutput;

  it('names the restaurant, the dishes and the quantities', () => {
    expect(reorderMessage(orderOf('Dosa Corner'))).toBe(
      'Order this again from Dosa Corner: 2 × Masala Dosa, 1 × Filter Coffee',
    );
  });

  it('is never taken as consent to place an order, whatever the restaurant is called', () => {
    expect(isPlainYes(reorderMessage(orderOf('Yes Please Kitchen')))).toBe(false);
  });
});

it('shows order times in Indian time, wherever the code runs', () => {
  expect(formatDateTime('2026-12-26T20:00:00.000Z')).toMatch(/^27 Dec 2026, 1:30/);
});
