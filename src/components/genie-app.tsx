'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { callApi, errorMessageFrom, messageOf } from '@/lib/api-client';
import { formatRupees, humanise } from '@/lib/format';
import { textOf, toolCallsIn } from '@/lib/tool-outcome';
import type { CartOutput } from '@/server/contracts';
import { CartPanel } from './cart-panel';
import { ChatMessage, findLiveCallId } from './chat-message';
import { Composer } from './composer';
import { DIET_LABELS, type ProfileView } from './profile-fields';

const STARTERS = [
  'Something spicy under ₹300',
  'Kuch halka khana hai, jaldi',
  'Find me a good biryani',
  'Order my usual',
];

/** The server keeps the history, so only the new message is sent. */
const transport = new DefaultChatTransport<UIMessage>({
  api: '/api/chat',
  prepareSendMessagesRequest: ({ messages }) => {
    const latest = messages.at(-1);
    return { body: { text: latest ? textOf(latest) : '' } };
  },
});

interface GenieAppProps {
  profile: ProfileView;
  initialMessages: UIMessage[];
  initialCart: CartOutput;
}

export function GenieApp({ profile, initialMessages, initialCart }: GenieAppProps) {
  const chat = useChat({ messages: initialMessages, transport });
  const { messages, status } = chat;
  const busy = status === 'submitted' || status === 'streaming';
  const cart = useCart(initialCart, messages);
  const [cartOpen, setCartOpen] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const send = (text: string) => void chat.sendMessage({ text });

  async function startNewChat() {
    setResetError(null);
    try {
      await callApi('/api/chat', 'DELETE');
      chat.setMessages([]);
      chat.clearError();
    } catch (failure) {
      setResetError(messageOf(failure));
    }
  }

  const problem = resetError ?? (chat.error ? readChatError(chat.error) : null);
  return (
    <div className="grid h-dvh grid-cols-1 grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_24rem]">
      <header className="flex items-center justify-between gap-3 border-b border-steel-line px-5 py-3">
        <div className="min-w-0">
          <h1 className="text-lg/tight font-semibold whitespace-nowrap sm:text-xl/tight">
            Twiggy Genie
          </h1>
          <Link
            href="/settings"
            className="block truncate text-ink-soft underline decoration-steel-line underline-offset-4 hover:text-ink"
          >
            {describeProfile(profile)}
          </Link>
        </div>
        <div className="flex shrink-0 gap-2">
          {messages.length > 0 && (
            <button type="button" className="button-quiet" disabled={busy} onClick={startNewChat}>
              New chat
            </button>
          )}
          <button
            type="button"
            className="button-quiet lg:hidden"
            aria-expanded={cartOpen}
            onClick={() => setCartOpen(!cartOpen)}
          >
            {cartOpen ? 'Back to chat' : `Cart ${formatRupees(cart.data.total)}`}
          </button>
        </div>
      </header>

      <aside
        className={`overflow-y-auto bg-leaf-deep p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block lg:p-7 ${
          cartOpen ? '' : 'hidden'
        }`}
      >
        <CartPanel
          cart={cart.data}
          error={cart.error}
          disabled={busy}
          onSetQuantity={cart.setQuantity}
        />
      </aside>

      <main
        className={`min-h-0 grid-cols-1 grid-rows-[1fr_auto] lg:col-start-1 lg:grid ${cartOpen ? 'hidden' : 'grid'}`}
      >
        <Transcript messages={messages} busy={busy} onSend={send} />
        <div className="mx-auto w-full max-w-3xl space-y-3 px-5 pt-2 pb-5">
          {problem && (
            <p role="alert" className="text-chilli">
              {problem}
            </p>
          )}
          <Composer busy={busy} onSend={send} />
        </div>
      </main>
    </div>
  );
}

interface TranscriptProps {
  messages: UIMessage[];
  busy: boolean;
  onSend: (text: string) => void;
}

function Transcript({ messages, busy, onSend }: TranscriptProps) {
  const end = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs whenever the messages change.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  if (messages.length === 0) return <Welcome onSend={onSend} />;

  const liveCallId = findLiveCallId(messages);
  const isWaiting = busy && !isShowingProgress(messages.at(-1));
  return (
    <div className="overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-6 px-5 py-6" role="log" aria-label="Conversation">
        {messages.map((message, index) => (
          <ChatMessage
            key={message.id}
            message={message}
            liveCallId={liveCallId}
            onConfirm={
              !busy && index === messages.length - 1
                ? () => onSend('Yes, place the order')
                : undefined
            }
          />
        ))}
        {isWaiting && <p className="text-ink-soft motion-safe:animate-pulse">Genie is thinking</p>}
        <div ref={end} />
      </div>
    </div>
  );
}

function Welcome({ onSend }: Pick<TranscriptProps, 'onSend'>) {
  return (
    <div className="flex items-end overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-5 pb-6">
        <p className="text-4xl/tight font-semibold text-balance">What do you feel like eating?</p>
        <p className="mt-2 max-w-prose text-ink-soft">
          Ask in English, Hindi or Hinglish. You will see the full bill before anything is ordered.
        </p>
        <ul className="mt-6 flex flex-wrap gap-2">
          {STARTERS.map((starter) => (
            <li key={starter}>
              <button type="button" className="button-quiet" onClick={() => onSend(starter)}>
                {starter}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Whether the newest message ends in streaming text or a running tool, which show activity. */
function isShowingProgress(message: UIMessage | undefined): boolean {
  if (message?.role !== 'assistant') return false;
  const isRunning = toolCallsIn(message).at(-1)?.outcome.status === 'running';
  return isRunning || message.parts.at(-1)?.type === 'text';
}

/** The live cart: refetched after every finished tool call, and editable by hand. */
function useCart(initial: CartOutput, messages: UIMessage[]) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const update = useCallback(async (request: Promise<CartOutput>) => {
    try {
      setData(await request);
      setError(null);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }, []);

  const finishedCalls = messages
    .flatMap(toolCallsIn)
    .filter(({ outcome }) => outcome.status !== 'running').length;
  useEffect(() => {
    if (finishedCalls > 0) void update(callApi<CartOutput>('/api/cart'));
  }, [finishedCalls, update]);

  const setQuantity = (dishId: string, quantity: number) =>
    void update(
      callApi<CartOutput>('/api/cart/items', 'POST', { dish_id: dishId, quantity, mode: 'set' }),
    );

  return { data, error, setQuantity };
}

/** Failed requests carry the API's JSON error; failures mid-reply carry plain text. */
const readChatError = ({ message }: Error) =>
  message.startsWith('Genie') ? message : errorMessageFrom(message);

function describeProfile({ diet, allergens, address_line, city }: ProfileView): string {
  const avoiding = allergens.length > 0 ? `, no ${allergens.map(humanise).join(', ')}` : '';
  return `${DIET_LABELS[diet]}${avoiding}, to ${address_line}, ${city}`;
}
