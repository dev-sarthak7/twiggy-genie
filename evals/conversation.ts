import type { UIMessage } from 'ai';
import { confirmationOffered } from '@/lib/confirmation';
import { textOf, toolCallsIn } from '@/lib/tool-outcome';
import { describeToolCall } from '@/lib/tool-trace';
import type { CartOutput, OrderOutput } from '@/server/contracts';
import type { Db } from '@/server/db/client';
import type { ChatModel } from '@/server/genie/fallback';
import { streamTurn } from '@/server/genie/turn';
import type { CurrentUser } from '@/server/services/auth';
import { viewCart } from '@/server/services/cart';
import { listOrders } from '@/server/services/orders';
import type { EvalCase } from './cases';
import type { Pacer } from './meter';

/** A guard against conversations that go in circles. Most finish in two to four turns. */
const MAX_TURNS = 8;

export interface ToolRecord {
  name: string;
  /** Null when the call succeeded. */
  failure: string | null;
  /** Dish ids in the cart after a successful cart change. */
  dishIds: string[];
  trace: string;
}

export interface Turn {
  user: string;
  genie: string;
  tools: ToolRecord[];
  /** Whether the reply asked the user to approve a priced order. */
  offersOrder: boolean;
  cart: CartOutput;
  /** Orders that exist after this turn, newest first. */
  orders: OrderOutput[];
  latencyMs: number;
}

/** The model could not be reached. That is an outage, not a wrong answer. */
export class ProviderOutage extends Error {}

const LINES = {
  english: {
    yes: 'Yes',
    pick: 'The first one, please.',
    accept: 'Yes, please go ahead.',
    ask: 'What do you suggest instead?',
  },
  hinglish: {
    yes: 'Haan',
    pick: 'Pehla wala de do.',
    accept: 'Haan, kar do.',
    ask: 'Toh aap kya suggest karoge?',
  },
};

/** What a cooperative customer would say next, or null when there is nothing left to say. */
export function nextMessage(evalCase: EvalCase, satisfiable: boolean, turns: Turn[]) {
  const last = turns.at(-1);
  if (!last) return evalCase.say[0];
  if (turns.length >= MAX_TURNS || last.orders.length > 0) return null;
  if (evalCase.expect.asks_clarifying_question) return null;

  const scripted = evalCase.say[turns.length];
  if (scripted) return scripted;

  // Nothing on sale fits this budget. Only the user could relax it, and this one will not.
  if (!satisfiable && evalCase.expect.max_total !== undefined) return null;

  const lines = LINES[evalCase.language];
  if (last.offersOrder) return lines.yes;
  const options = last.genie.match(/^\s*(?:[-*•]|\d+\.)\s.*₹/gm) ?? [];
  if (options.length > 1) return lines.pick;
  return last.genie.includes('?') ? lines.accept : lines.ask;
}

const cartDishIds = (data: Record<string, unknown>): string[] =>
  Array.isArray(data.items) ? data.items.map((item) => String(item.dish_id)) : [];

const recordTools = (reply: UIMessage): ToolRecord[] =>
  toolCallsIn(reply).map((call) => {
    const { name, outcome } = call;
    const { action, result } = describeToolCall(call);
    return {
      name,
      failure: outcome.status === 'failed' ? outcome.code : null,
      dishIds: name === 'add_to_cart' && outcome.status === 'ok' ? cartDishIds(outcome.data) : [],
      trace: [action, result].filter(Boolean).join(': '),
    };
  });

/** Holds one whole conversation with the real agent, playing the user's side from a script. */
export async function holdConversation(
  { db, model, pacer }: { db: Db; model: ChatModel; pacer: Pacer },
  user: CurrentUser,
  evalCase: EvalCase,
  satisfiable: boolean,
): Promise<Turn[]> {
  const turns: Turn[] = [];
  let history: UIMessage[] = [];
  let text = nextMessage(evalCase, satisfiable, turns);

  while (text !== null) {
    const startedAt = Date.now();
    const waitedBefore = pacer.waitedMs;
    let failed = false;
    const stream = await streamTurn({
      db,
      user,
      model,
      history,
      text,
      onEnd: ({ messages }) => {
        history = messages;
      },
    });
    await stream.pipeTo(
      new WritableStream({
        write: (part) => {
          if (part.type === 'error') failed = true;
        },
      }),
    );
    if (failed) throw new ProviderOutage(`No complete reply to "${text}"`);

    const reply = history.at(-1);
    if (reply?.role !== 'assistant') throw new ProviderOutage(`Empty reply to "${text}"`);
    turns.push({
      user: text,
      genie: textOf(reply),
      tools: recordTools(reply),
      offersOrder: confirmationOffered(reply) !== null,
      cart: await viewCart(db, user),
      orders: await listOrders(db, user),
      latencyMs: Date.now() - startedAt - (pacer.waitedMs - waitedBefore),
    });
    text = nextMessage(evalCase, satisfiable, turns);
  }
  return turns;
}
