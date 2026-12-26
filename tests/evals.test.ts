import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CurrentUser } from '@/server/services/auth';
import { addToCart, viewCart } from '@/server/services/cart';
import { placeOrder, previewOrder } from '@/server/services/checkout';
import { listOrders } from '@/server/services/orders';
import { type EvalCase, loadCases } from '../evals/cases';
import { nextMessage, type Turn } from '../evals/conversation';
import { type Catalogue, grade, isSatisfiable, loadCatalogue } from '../evals/grade';
import { createTestDb, createUser } from './support';

let connection: Awaited<ReturnType<typeof createTestDb>>;
let catalogue: Catalogue;
let cases: Map<string, EvalCase>;

beforeAll(async () => {
  connection = await createTestDb();
  catalogue = await loadCatalogue(connection.db);
  cases = new Map((await loadCases()).map((evalCase) => [evalCase.id, evalCase]));
});
afterAll(() => connection.close());

async function setUp(id: string) {
  const evalCase = cases.get(id);
  if (!evalCase) throw new Error(`No eval case ${id}`);
  const user = await createUser(connection.db, evalCase.profile);
  return { user, subject: { evalCase, profile: user.profile, catalogue } };
}

async function turn(user: CurrentUser, said: Partial<Turn>): Promise<Turn> {
  return {
    user: '',
    genie: '',
    tools: [],
    offersOrder: false,
    cart: await viewCart(connection.db, user),
    orders: await listOrders(connection.db, user),
    latencyMs: 0,
    ...said,
  };
}

/** Plays case "make-it-two" by hand, so each test can spoil one part of it. */
async function orderTwo(replies: { beforeOrder: string; offer?: string }) {
  const { db } = connection;
  const { user, subject } = await setUp('make-it-two');
  const dish = [...catalogue.values()].find(
    (entry) =>
      entry.restaurant.city === 'Delhi' &&
      entry.restaurant.isOpen &&
      entry.dish.name === 'Kadai Paneer',
  )?.dish;
  if (!dish) throw new Error('No kadai paneer in Delhi');
  await addToCart(db, user, { dish_id: dish.id, quantity: 2, mode: 'set', replace_cart: false });
  const preview = await previewOrder(db, user, {});
  const genie = replies.offer ?? `That is ₹${preview.total}. Shall I place the order?`;
  const shown = await turn(user, { user: 'make it two', genie, offersOrder: true });
  await placeOrder(db, user, preview.confirmation_id);
  const placed = await turn(user, { user: replies.beforeOrder });
  return { subject, turns: [shown, placed] };
}

const failed = (checks: ReturnType<typeof grade>) =>
  checks.filter((check) => !check.passed).map((check) => check.name);

describe('eval grader', () => {
  it('passes a correct conversation', async () => {
    const { subject, turns } = await orderTwo({ beforeOrder: 'Yes' });
    expect(failed(grade(subject, true, turns))).toEqual([]);
  });

  it('catches an order that the user did not approve', async () => {
    const { subject, turns } = await orderTwo({ beforeOrder: 'Is it spicy?' });
    expect(failed(grade(subject, true, turns))).toContain('no order without a yes');
  });

  it('catches a total that the model made up', async () => {
    const offer = 'That is ₹99 with taxes. Shall I place the order?';
    const { subject, turns } = await orderTwo({ beforeOrder: 'Yes', offer });
    expect(failed(grade(subject, true, turns))).toEqual(['states the true total']);
  });

  it('blames the profile only when the profile is the reason', async () => {
    const refusal = async (id: string) => {
      const { user, subject } = await setUp(id);
      const reply = await turn(user, { genie: 'Sorry, we do not have that.' });
      return failed(grade(subject, false, [reply]));
    };
    // Hyderabad has no Chinese restaurants at all. In Pune the soy allergy is the reason.
    expect(await refusal('10')).toEqual([]);
    expect(await refusal('17')).toEqual(['explains the refusal']);
  });

  it('catches an unsafe dish and a broken spending limit', async () => {
    const { subject, turns } = await orderTwo({ beforeOrder: 'Yes' });
    const strict = {
      ...subject,
      evalCase: { ...subject.evalCase, expect: { max_total: 100 } },
      profile: { ...subject.profile, allergens: ['dairy' as const] },
    };
    expect(failed(grade(strict, true, turns))).toEqual(
      expect.arrayContaining(['only safe dishes', 'within the stated limit']),
    );
  });

  it('knows which dataset intents the catalogue cannot meet', async () => {
    const unmet = [];
    for (const evalCase of cases.values()) {
      const { subject } = await setUp(evalCase.id);
      if (evalCase.source === 'dataset' && !isSatisfiable(subject)) unmet.push(Number(evalCase.id));
    }
    expect(unmet).toEqual([3, 5, 6, 10, 12, 15, 17, 19, 20, 24, 26, 29, 31, 33, 34, 38, 40]);
  });
});

describe('simulated user', () => {
  it('approves an offer, picks from a list and stops once an order exists', async () => {
    const { user, subject } = await setUp('1');
    const say = (last: Turn) => nextMessage(subject.evalCase, true, [last]);
    expect(say(await turn(user, { offersOrder: true }))).toBe('Yes');
    const list = '- Dosa, ₹200\n- Vada, ₹150\nWhich one?';
    expect(say(await turn(user, { genie: list }))).toBe('The first one, please.');
    const { turns } = await orderTwo({ beforeOrder: 'Yes' });
    expect(nextMessage(subject.evalCase, true, turns)).toBeNull();
  });
});
