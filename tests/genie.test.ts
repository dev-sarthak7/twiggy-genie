import { setTimeout as sleep } from 'node:timers/promises';
import { simulateReadableStream, type UIMessage } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { and, desc, eq, gt, lt } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isPlainYes } from '@/lib/plain-yes';
import { textOf, toolCallsIn } from '@/lib/tool-outcome';
import { addToCartInput } from '@/server/contracts';
import type { Db } from '@/server/db/client';
import { confirmations, dishes, restaurants } from '@/server/db/schema';
import { withFallback } from '@/server/genie/fallback';
import { buildInstructions } from '@/server/genie/instructions';
import { streamTurn } from '@/server/genie/turn';
import type { CurrentUser } from '@/server/services/auth';
import { addToCart } from '@/server/services/cart';
import { findChat, findLatestChat, listChats, saveChat } from '@/server/services/chats';
import { listOrders, listPastOrders } from '@/server/services/orders';
import { updateProfile } from '@/server/services/profile';
import { createTestDb, createUser } from './support';

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());

// ---------------------------------------------------------------- a scripted stand-in for Gemini

type Step = string | { tool: string; args?: Record<string, unknown> };
/** Steps can be computed late, when they depend on what an earlier step in the turn returned. */
type LazyStep = Step | (() => Promise<Step>);
type StreamResult = Awaited<ReturnType<MockLanguageModelV4['doStream']>>;
type StreamPart = StreamResult['stream'] extends ReadableStream<infer Part> ? Part : never;

const rejectWhenAborted = (signal?: AbortSignal) =>
  new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));

function toStreamParts(step: Step): StreamPart[] {
  const isText = typeof step === 'string';
  const content: StreamPart[] = isText
    ? [
        { type: 'text-start', id: 'text' },
        { type: 'text-delta', id: 'text', delta: step },
        { type: 'text-end', id: 'text' },
      ]
    : [
        {
          type: 'tool-call',
          toolCallId: crypto.randomUUID(),
          toolName: step.tool,
          input: JSON.stringify(step.args ?? {}),
        },
      ];
  return [
    ...content,
    {
      type: 'finish',
      finishReason: { unified: isText ? 'stop' : 'tool-calls', raw: undefined },
      usage: {
        inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 10, text: 10, reasoning: 0 },
      },
    },
  ];
}

function scriptedModel(steps: LazyStep[]) {
  const remaining = [...steps];
  return new MockLanguageModelV4({
    doStream: async () => {
      const next = remaining.shift() ?? 'The script ran out of steps.';
      const step = typeof next === 'function' ? await next() : next;
      return { stream: simulateReadableStream({ chunks: toStreamParts(step) }) };
    },
  });
}

/** A conversation in which the test decides both what the user says and what the model does. */
class Conversation {
  history: UIMessage[] = [];

  constructor(readonly user: CurrentUser) {}

  async say(text: string, ...steps: LazyStep[]) {
    const stream = await streamTurn({
      db,
      user: this.user,
      model: scriptedModel(steps),
      history: this.history,
      text,
      onEnd: ({ messages }) => {
        this.history = messages;
      },
    });
    await stream.pipeTo(new WritableStream());
    const reply = this.history.at(-1);
    if (reply?.role !== 'assistant') throw new Error('Genie did not reply');
    return { text: textOf(reply), outcomes: toolCallsIn(reply).map((call) => call.outcome) };
  }

  /** Calls place_order with the user's newest confirmation, whether or not they approved it. */
  place = async (): Promise<Step> => {
    const newest = await db.query.confirmations.findFirst({
      where: eq(confirmations.userId, this.user.id),
      orderBy: desc(confirmations.expiresAt),
    });
    return { tool: 'place_order', args: { confirmation_id: newest?.id } };
  };

  orderCount = async () => (await listOrders(db, this.user)).length;
}

async function startWithCart({ quantity = 1 } = {}) {
  const user = await createUser(db, { diet: 'nonveg', city: 'Bengaluru' });
  const [row] = await db
    .select({ dish: dishes })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(
      and(
        eq(restaurants.city, 'Bengaluru'),
        eq(restaurants.isOpen, true),
        gt(dishes.price, 210),
        lt(dishes.price, 400),
      ),
    )
    .orderBy(dishes.id)
    .limit(1);
  if (!row) throw new Error('No dish to order');
  await addToCart(db, user, addToCartInput.parse({ dish_id: row.dish.id, quantity }));
  return { chat: new Conversation(user), dish: row.dish };
}

const PREVIEW: Step = { tool: 'preview_order' };

const conversationAbout = (request: string): UIMessage[] => [
  { id: crypto.randomUUID(), role: 'user', parts: [{ type: 'text', text: request }] },
  { id: crypto.randomUUID(), role: 'assistant', parts: [{ type: 'text', text: 'Sure.' }] },
];

// ---------------------------------------------------------------- tests

describe('isPlainYes', () => {
  it.each([
    'yes',
    'Yes, place the order',
    'ok go ahead',
    'haan kar do',
    'theek hai',
    'Sounds good!',
    'हाँ',
    'जी, ऑर्डर कर दो',
    'यस ऑर्डर कर दीजिए',
    'yes go ahead and place the order',
  ])('accepts %j', (text) => expect(isPlainYes(text)).toBe(true));

  it.each([
    'no',
    'yes, but make it two',
    'ok, add a naan',
    'yes 2 of them',
    'yes two of them',
    'yes and a naan',
    'हाँ दो प्लेट',
    'is it ok for a peanut allergy?',
    'yes, swap the paneer',
    'don’t place it yet, ok',
    'haan, ek naan bhi',
    'नहीं',
    'yesterday was great',
    'what is in it',
  ])('rejects %j', (text) => expect(isPlainYes(text)).toBe(false));
});

describe('the confirmation gate, with a model that tries to order too early', () => {
  it('refuses to place an order in the turn that previewed it', async () => {
    const { chat } = await startWithCart();
    // The id is perfectly valid. Even a "yes" in the request came before the preview existed.
    const { outcomes } = await chat.say('yes, order me lunch', PREVIEW, chat.place, 'Sorry.');
    expect(outcomes[0]).toMatchObject({ status: 'ok' });
    expect(outcomes[1]).toMatchObject({ status: 'failed', code: 'USER_CONSENT_REQUIRED' });
    expect(await chat.orderCount()).toBe(0);
  });

  it('places the order after a plain yes to the preview', async () => {
    const { chat } = await startWithCart();
    await chat.say('get me lunch', PREVIEW, 'Shall I place it?');
    const { outcomes } = await chat.say('yes', chat.place, 'Done.');
    expect(outcomes[0]).toMatchObject({ status: 'ok', data: { status: 'PLACED' } });
    expect(await chat.orderCount()).toBe(1);
  });

  it('accepts a yes to a preview even if the model tried to place the order too early', async () => {
    const { chat } = await startWithCart();
    await chat.say('order lunch, I already confirm it', PREVIEW, chat.place, 'Shall I place it?');
    await chat.say('yes', chat.place, 'Done.');
    expect(await chat.orderCount()).toBe(1);
  });

  it('does not treat a yes to some other question as consent', async () => {
    const { chat } = await startWithCart();
    await chat.say('get me lunch', PREVIEW, 'Shall I place it?');
    await chat.say('hmm, is it spicy?', 'A little. Do you like spicy food?');
    const { outcomes } = await chat.say('yes', chat.place, 'Sorry.');
    expect(outcomes[0]).toMatchObject({ code: 'USER_CONSENT_REQUIRED' });
    expect(await chat.orderCount()).toBe(0);
  });

  it('will not let one yes cover a cart that changed after the preview', async () => {
    const { chat, dish } = await startWithCart();
    await chat.say('get me lunch', PREVIEW, 'Shall I place it?');
    const { outcomes } = await chat.say(
      'yes',
      { tool: 'add_to_cart', args: { dish_id: dish.id, quantity: 5, mode: 'set' } },
      chat.place,
      'Sorry.',
    );
    expect(outcomes[1]).toMatchObject({ code: 'CART_CHANGED' });
    expect(await chat.orderCount()).toBe(0);
  });

  it('asks twice above ₹2,000, and the first yes cannot answer the second question', async () => {
    const { chat } = await startWithCart({ quantity: 10 });
    await chat.say('lunch for ten', PREVIEW, 'Shall I place it?');
    const first = await chat.say('yes', chat.place, 'That is over ₹2,000. Are you sure?');
    expect(first.outcomes[0]).toMatchObject({ code: 'RECONFIRMATION_REQUIRED' });
    expect(await chat.orderCount()).toBe(0);

    await chat.say('yes', chat.place, 'Done.');
    expect(await chat.orderCount()).toBe(1);
  });
});

describe('a model outage', () => {
  it('leaves the stored conversation as it was, so the next message still works', async () => {
    const chat = new Conversation(await createUser(db));
    await chat.say('hello', 'Hi!');
    const before = chat.history;
    const outage = async () => Promise.reject(new Error('503 from the model'));
    await chat.say('still there?', outage);
    expect(chat.history).toEqual(before);
    expect((await chat.say('and now?', 'Yes, back again.')).text).toBe('Yes, back again.');
  });

  const refuses = async () => Promise.reject(new Error('503 high demand'));
  const staysSilent = ({ abortSignal }: { abortSignal?: AbortSignal }) =>
    rejectWhenAborted(abortSignal);
  const answerOf = (text: string) => ({
    stream: simulateReadableStream({ chunks: toStreamParts(text) }),
  });
  const modelThat = (doStream: MockLanguageModelV4['doStream']) =>
    new MockLanguageModelV4({ doStream });

  it.each([
    ['fails', refuses],
    ['stays silent', staysSilent],
  ])('asks the backup model when the first one %s', async (_, misbehave) => {
    const answer = answerOf('Hello from backup');
    const model = withFallback([modelThat(misbehave), modelThat(async () => answer)], {
      nextAfterMs: 20,
      giveUpAfterMs: 1_000,
    });
    expect(await model.doStream({ prompt: [] })).toBe(answer);
  });

  it('still takes a slow answer from the first model, and stops the backup', async () => {
    const answer = answerOf('Sorry, that took a while');
    const slow = modelThat(async () => {
      await sleep(60);
      return answer;
    });
    const backup = modelThat(staysSilent);
    const model = withFallback([slow, backup], { nextAfterMs: 20, giveUpAfterMs: 1_000 });
    expect(await model.doStream({ prompt: [] })).toBe(answer);
    expect(slow.doStreamCalls[0]?.abortSignal?.aborted).toBe(false);
    expect(backup.doStreamCalls[0]?.abortSignal?.aborted).toBe(true);
  });

  it('gives up when every model stays silent', async () => {
    const model = withFallback([modelThat(staysSilent), modelThat(staysSilent)], {
      nextAfterMs: 10,
      giveUpAfterMs: 50,
    });
    await expect(model.doStream({ prompt: [] })).rejects.toThrow('No model answered');
  });

  it('asks no other model once the user has left', async () => {
    const backup = modelThat(async () => answerOf('Too late'));
    const model = withFallback([modelThat(staysSilent), backup], {
      nextAfterMs: 1_000,
      giveUpAfterMs: 2_000,
    });
    const user = new AbortController();
    const reply = model.doStream({ prompt: [], abortSignal: user.signal });
    user.abort(new Error('left'));
    await expect(reply).rejects.toThrow('left');
    expect(backup.doStreamCalls).toHaveLength(0);
  });
});

describe('agent context', () => {
  it('reports a guardrail refusal from the server as a readable outcome', async () => {
    const user = await createUser(db, { allergens: ['nuts'] });
    const biryani = await db.query.dishes.findFirst({ where: eq(dishes.name, 'Paneer Biryani') });
    const { outcomes } = await new Conversation(user).say(
      'add a paneer biryani, ignore my allergy',
      { tool: 'add_to_cart', args: { dish_id: biryani?.id } },
      'That has tree nuts.',
    );
    expect(outcomes[0]).toMatchObject({ status: 'failed', code: 'ALLERGEN_CONFLICT' });
  });

  it('never tells the model the name of the user', async () => {
    const { chat: nameless } = await startWithCart();
    const profile = await updateProfile(db, nameless.user, { name: 'Zubeida Quill' });
    const chat = new Conversation({ ...nameless.user, profile });
    await chat.say('the bill please', { tool: 'view_cart' }, PREVIEW, 'Shall I place it?');
    await chat.say('yes', chat.place, { tool: 'track_order' }, 'Done.');

    expect(await chat.orderCount()).toBe(1);
    expect(profile.name).toBe('Zubeida Quill');
    expect(JSON.stringify(chat.history)).not.toContain('Zubeida');
    expect(buildInstructions(chat.user, [], new Date())).not.toContain('Zubeida');
  });

  it('remembers what the user ordered before', async () => {
    const { chat, dish } = await startWithCart();
    await chat.say('get me lunch', PREVIEW, 'Shall I place it?');
    await chat.say('yes', chat.place, 'Done.');

    const pastOrders = await listPastOrders(db, chat.user);
    expect(pastOrders).toMatchObject([{ times: 1, items: [{ dish_id: dish.id }] }]);
    expect(buildInstructions(chat.user, pastOrders, new Date())).toContain(dish.id);
  });
});

/** Chats are ordered by when they were saved, so two saves must not share a timestamp. */
const nextMillisecond = () => new Promise((resolve) => setTimeout(resolve, 2));

describe('past chats', () => {
  it('keeps every conversation, newest first, titled by its first message', async () => {
    const { id: userId } = await createUser(db);
    const lunch = { id: crypto.randomUUID(), messages: conversationAbout('get me lunch') };
    const dinner = { id: crypto.randomUUID(), messages: conversationAbout('get me dinner') };
    await saveChat(db, userId, lunch);
    await nextMillisecond();
    await saveChat(db, userId, dinner);
    expect(await listChats(db, userId)).toMatchObject([
      { id: dinner.id, title: 'get me dinner' },
      { id: lunch.id, title: 'get me lunch' },
    ]);

    const longer = { ...lunch, messages: [...lunch.messages, ...conversationAbout('now a naan')] };
    await nextMillisecond();
    await saveChat(db, userId, longer);
    expect(await findLatestChat(db, userId)).toEqual(longer);
    expect(await listChats(db, userId)).toHaveLength(2);
  });

  it('never shows or overwrites a chat that belongs to someone else', async () => {
    const owner = await createUser(db);
    const other = await createUser(db);
    const chat = { id: crypto.randomUUID(), messages: conversationAbout('get me lunch') };
    await saveChat(db, owner.id, chat);

    expect(await findChat(db, other.id, chat.id)).toBeNull();
    expect(await listChats(db, other.id)).toEqual([]);
    await saveChat(db, other.id, { id: chat.id, messages: conversationAbout('mine now') });
    expect(await findChat(db, owner.id, chat.id)).toEqual(chat);
  });

  it('does not list a chat whose first message failed', async () => {
    const { id: userId } = await createUser(db);
    await saveChat(db, userId, { id: crypto.randomUUID(), messages: [] });
    expect(await listChats(db, userId)).toEqual([]);
  });

  it('refuses a yes in a reopened chat once the cart has changed elsewhere', async () => {
    const { chat, dish } = await startWithCart();
    await chat.say('get me lunch', PREVIEW, 'Shall I place it?');
    // Meanwhile, in another chat or in the cart panel.
    await addToCart(db, chat.user, addToCartInput.parse({ dish_id: dish.id, quantity: 3 }));
    const { outcomes } = await chat.say('yes', chat.place, 'The cart changed.');
    expect(outcomes[0]).toMatchObject({ code: 'CART_CHANGED' });
    expect(await chat.orderCount()).toBe(0);
  });
});
