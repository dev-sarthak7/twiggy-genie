'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { useRouter } from 'next/navigation';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { callApi, errorMessageFrom } from '@/lib/api-client';
import { spokenReply } from '@/lib/speech';
import { hasContent, textOf } from '@/lib/tool-outcome';
import type { CartOutput, ChatSummary } from '@/server/contracts';
import type { StoredChat } from '@/server/services/chats';
import { useCart } from './use-cart';
import { useChatList } from './use-chat-list';
import { useSpeaker } from './use-voice';

/** The server keeps the history, so only the new message is sent. */
const transport = new DefaultChatTransport<UIMessage>({
  api: '/api/chat',
  prepareSendMessagesRequest: ({ id, messages }) => {
    const latest = messages.at(-1);
    return { body: { chat_id: id, text: latest ? textOf(latest) : '' } };
  },
});

interface GenieProviderProps {
  initialChat: StoredChat;
  initialChats: ChatSummary[];
  initialCart: CartOutput;
  /** From the profile and not from a tool, because tool results are sent to the model. */
  customerName: string | null;
  children: ReactNode;
}

/** The open chat, the cart and the list of chats, as every signed-in page sees them. */
function useGenieState({
  initialChat,
  initialChats,
  initialCart,
  customerName,
}: GenieProviderProps) {
  const router = useRouter();
  const speaker = useSpeaker();
  const chats = useChatList(initialChats);
  /** Null until the user decides. Speaking to Genie turns it on, unless they turned it off. */
  const [readAloud, setReadAloud] = useState<boolean | null>(null);
  const [draft, setDraft] = useState('');
  const [openChat, setOpenChat] = useState(initialChat);
  // A new id makes the hook start over with that chat's messages.
  const chat = useChat({
    id: openChat.id,
    messages: openChat.messages,
    transport,
    onFinish: ({ message, isAbort, isError, isDisconnect }) => {
      void chats.refresh();
      if (!readAloud || isAbort || isError || isDisconnect) return;
      const spoken = spokenReply(message);
      if (spoken) speaker.speak(spoken.sentences, spoken.language);
    },
  });
  const { messages, status, error } = chat;
  const cart = useCart(initialCart, messages);

  function show(next: StoredChat) {
    speaker.stop();
    setOpenChat(next);
    router.push('/');
  }

  return {
    chatId: openChat.id,
    messages,
    busy: status === 'submitted' || status === 'streaming',
    problem: error ? readChatError(error) : null,
    canRetry: canRetry(error, messages.at(-1)),
    cart,
    customerName,
    chats: chats.items,
    draft,
    setDraft,
    /** Undefined when the browser cannot read text aloud. */
    readAloud: speaker.supported
      ? {
          on: readAloud ?? false,
          onChange: (on: boolean) => {
            setReadAloud(on);
            if (!on) speaker.stop();
          },
        }
      : undefined,

    /** Sends a message from any page, and shows the chat it went to. */
    send(text: string) {
      speaker.stop();
      void chat.sendMessage({ text });
      router.push('/');
    },
    /** Asks the last message again. The server forgot the failed attempt, so nothing is repeated. */
    retry() {
      speaker.stop();
      void chat.regenerate();
    },
    onStartListening() {
      speaker.stop();
      setReadAloud((current) => current ?? true);
    },
    /** The old chat is already saved, so this only moves on to an empty one. */
    startNewChat: () => show({ id: crypto.randomUUID(), messages: [] }),
    openSavedChat: async (id: string) => show(await callApi<StoredChat>(`/api/chats/${id}`)),
  };
}

const GenieContext = createContext<ReturnType<typeof useGenieState> | null>(null);

/**
 * Lives in the layout around every signed-in page, so a reply keeps streaming, and a half-typed
 * message is kept, while the user looks at their orders.
 */
export function GenieProvider(props: GenieProviderProps) {
  return <GenieContext value={useGenieState(props)}>{props.children}</GenieContext>;
}

export function useGenie() {
  const genie = useContext(GenieContext);
  if (!genie) throw new Error('useGenie needs a GenieProvider around it.');
  return genie;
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
