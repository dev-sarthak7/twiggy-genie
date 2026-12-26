'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { callApi, errorMessageFrom, messageOf } from '@/lib/api-client';
import { formatRupees, humanise } from '@/lib/format';
import { spokenReply } from '@/lib/speech';
import { hasContent, textOf, toolCallsIn } from '@/lib/tool-outcome';
import type { CartOutput } from '@/server/contracts';
import type { StoredChat } from '@/server/services/chats';
import { CartPanel } from './cart-panel';
import { ChatHistory } from './chat-history';
import { ChatMessage, findLiveCallId } from './chat-message';
import { Composer } from './composer';
import { DIET_LABELS, type ProfileView } from './profile-fields';
import { useSpeaker } from './use-voice';

const STARTERS = [
  'Something spicy under ₹300',
  'Kuch halka khana hai, jaldi',
  'Find me a good biryani',
  'Order my usual',
];

/** The server keeps the history, so only the new message is sent. */
const transport = new DefaultChatTransport<UIMessage>({
  api: '/api/chat',
  prepareSendMessagesRequest: ({ id, messages }) => {
    const latest = messages.at(-1);
    return { body: { chat_id: id, text: latest ? textOf(latest) : '' } };
  },
});

interface GenieAppProps {
  profile: ProfileView;
  initialChat: StoredChat;
  initialCart: CartOutput;
}

/** What fills the main column. On a wide screen the cart has a column of its own. */
type View = 'chat' | 'history' | 'cart';

/** The chat stays mounted while hidden, so a half-typed message is not lost. */
const MAIN_DISPLAY: Record<View, string> = {
  chat: 'grid',
  history: 'hidden',
  cart: 'hidden lg:grid',
};

export function GenieApp({ profile, initialChat, initialCart }: GenieAppProps) {
  const speaker = useSpeaker();
  /** Null until the user decides. Speaking to Genie turns it on, unless they turned it off. */
  const [readAloud, setReadAloud] = useState<boolean | null>(null);
  const [openChat, setOpenChat] = useState(initialChat);
  // A new id makes the hook start over with that chat's messages.
  const chat = useChat({
    id: openChat.id,
    messages: openChat.messages,
    transport,
    onFinish: ({ message, isAbort, isError, isDisconnect }) => {
      if (!readAloud || isAbort || isError || isDisconnect) return;
      const spoken = spokenReply(message);
      if (spoken) speaker.speak(spoken.text, spoken.language);
    },
  });
  const { messages, status } = chat;
  const busy = status === 'submitted' || status === 'streaming';
  const cart = useCart(initialCart, messages);
  const [view, setView] = useState<View>('chat');
  const toggle = (target: View) => setView(view === target ? 'chat' : target);

  function send(text: string) {
    speaker.stop();
    void chat.sendMessage({ text });
  }

  /** Asks the last message again. The server forgot the failed attempt, so nothing is repeated. */
  function retry() {
    speaker.stop();
    void chat.regenerate();
  }

  function changeReadAloud(on: boolean) {
    setReadAloud(on);
    if (!on) speaker.stop();
  }

  function startListening() {
    speaker.stop();
    setReadAloud((current) => current ?? true);
  }

  function showChat(next: StoredChat) {
    speaker.stop();
    setOpenChat(next);
    setView('chat');
  }

  /** The old chat is already saved, so this only moves on to an empty one. */
  const startNewChat = () => showChat({ id: crypto.randomUUID(), messages: [] });

  const problem = chat.error ? readChatError(chat.error) : null;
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
            <button
              type="button"
              className="button-quiet hidden sm:block"
              disabled={busy}
              onClick={startNewChat}
            >
              New chat
            </button>
          )}
          <button
            type="button"
            className="button-quiet"
            aria-expanded={view === 'history'}
            disabled={busy}
            onClick={() => toggle('history')}
          >
            {view === 'history' ? 'Back to chat' : 'Past chats'}
          </button>
          <button
            type="button"
            className="button-quiet lg:hidden"
            aria-expanded={view === 'cart'}
            onClick={() => toggle('cart')}
          >
            {view === 'cart' ? 'Back to chat' : `Cart ${formatRupees(cart.data.total)}`}
          </button>
        </div>
      </header>

      <aside
        className={`overflow-y-auto bg-leaf-deep p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block lg:p-7 ${
          view === 'cart' ? '' : 'hidden'
        }`}
      >
        <CartPanel
          cart={cart.data}
          error={cart.error}
          disabled={busy}
          onSetQuantity={cart.setQuantity}
        />
      </aside>

      {view === 'history' && (
        <ChatHistory openChatId={openChat.id} onOpen={showChat} onStartNew={startNewChat} />
      )}

      <main
        className={`min-h-0 grid-cols-1 grid-rows-[1fr_auto] lg:col-start-1 ${MAIN_DISPLAY[view]}`}
      >
        <Transcript messages={messages} busy={busy} onSend={send} />
        <div className="mx-auto w-full max-w-3xl space-y-3 px-5 pt-2 pb-5">
          {problem && (
            <div className="flex flex-wrap items-center gap-3">
              <p role="alert" className="text-chilli">
                {problem}
              </p>
              {canRetry(chat.error, messages.at(-1)) && (
                <button type="button" className="button-quiet" onClick={retry}>
                  Try again
                </button>
              )}
            </div>
          )}
          <Composer
            busy={busy}
            onSend={send}
            onStartListening={startListening}
            readAloud={
              speaker.supported ? { on: readAloud ?? false, onChange: changeReadAloud } : undefined
            }
          />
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows new messages, and the button added when a reply ends.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages, busy]);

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
const isFailedReply = ({ message }: Error) => message.startsWith('Genie');

const readChatError = (error: Error) =>
  isFailedReply(error) ? error.message : errorMessageFrom(error.message);

/**
 * Only when the server itself reported a reply that failed before doing anything. After a dropped
 * connection the turn may have finished on the server, and repeating it could add food twice.
 */
const canRetry = (error: Error | undefined, latest: UIMessage | undefined) =>
  error !== undefined &&
  isFailedReply(error) &&
  latest !== undefined &&
  (latest.role === 'user' || !hasContent(latest));

function describeProfile({ diet, allergens, address_line, city }: ProfileView): string {
  const avoiding = allergens.length > 0 ? `, no ${allergens.map(humanise).join(', ')}` : '';
  return `${DIET_LABELS[diet]}${avoiding}, to ${address_line}, ${city}`;
}
