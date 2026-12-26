import {
  convertToModelMessages,
  generateId,
  isStepCount,
  type LanguageModel,
  type LanguageModelUsage,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { textOf, toolCallsIn } from '@/lib/tool-outcome';
import type { Db } from '../db/client';
import type { CurrentUser } from '../services/auth';
import { listPastOrders } from '../services/orders';
import { findApprovedConfirmation } from './consent';
import { buildInstructions } from './instructions';
import { modelOptions } from './model';
import { connectTwiggyMcp, requireConsent } from './tools';

/** Enough for search, retry, a few cart edits and a preview. Stops a confused model looping. */
const MAX_STEPS = 12;

/** Older messages are dropped from the prompt, not from storage, to bound cost and latency. */
const CONTEXT_MESSAGES = 20;

export interface TurnResult {
  messages: UIMessage[];
  /** Summed over every model call. Null if the turn failed before the model finished. */
  usage: LanguageModelUsage | null;
  modelCalls: number;
}

interface TurnInput {
  db: Db;
  user: CurrentUser;
  model: LanguageModel;
  history: UIMessage[];
  text: string;
  /** Runs once the reply is complete, or cut short by an error, with the full conversation. */
  onEnd: (result: TurnResult) => Promise<void> | void;
}

const hasContent = (reply: UIMessage) =>
  textOf(reply) !== '' || toolCallsIn(reply).some(({ outcome }) => outcome.status !== 'running');

function recentContext(messages: UIMessage[]): UIMessage[] {
  const recent = messages.slice(-CONTEXT_MESSAGES);
  // Providers expect a conversation to open with the user.
  return recent.slice(recent.findIndex((message) => message.role === 'user'));
}

/** Runs one user message through the agent and streams the reply, including every tool call. */
export async function streamTurn({ db, user, model, history, text, onEnd }: TurnInput) {
  const userMessage: UIMessage = {
    id: generateId(),
    role: 'user',
    parts: [{ type: 'text', text }],
  };
  const messages = [...history, userMessage];

  const pastOrders = await listPastOrders(db, user);
  const mcp = await connectTwiggyMcp(db, user);
  const tools = requireConsent(await mcp.tools(), findApprovedConfirmation(history, text));

  let usage: LanguageModelUsage | null = null;
  let modelCalls = 0;
  const result = streamText({
    model,
    instructions: buildInstructions(user, pastOrders, new Date()),
    messages: await convertToModelMessages(recentContext(messages), {
      tools,
      ignoreIncompleteToolCalls: true,
    }),
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    maxRetries: 1,
    providerOptions: modelOptions,
    onEnd: (event) => {
      usage = event.usage;
      modelCalls = event.steps.length;
    },
    onError: ({ error }) => console.error('Genie turn failed', error),
  });

  return toUIMessageStream({
    stream: result.stream,
    originalMessages: messages,
    generateMessageId: generateId,
    sendReasoning: false,
    onError: () => 'Genie could not finish that reply. Please try again.',
    onEnd: async (event) => {
      await mcp.close();
      // A reply that failed before saying or doing anything would be an empty message, which
      // providers reject on every later turn. Forget the attempt instead.
      const completed = hasContent(event.responseMessage) ? event.messages : history;
      await onEnd({ messages: completed, usage, modelCalls });
    },
  });
}
