import { useEffect, useState } from 'react';
import { callApi, messageOf } from '@/lib/api-client';
import type { ChatSummary } from '@/server/contracts';
import type { StoredChat } from '@/server/services/chats';

const WHEN = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

interface ChatHistoryProps {
  openChatId: string;
  onOpen: (chat: StoredChat) => void;
  onStartNew: () => void;
}

/** The user's saved chats, newest first. Fetched each time it opens, so it is never out of date. */
export function ChatHistory({ openChatId, onOpen, onStartNew }: ChatHistoryProps) {
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    callApi<{ chats: ChatSummary[] }>('/api/chats')
      .then((list) => setChats(list.chats))
      .catch((failure) => setError(messageOf(failure)));
  }, []);

  async function open(id: string) {
    setError(null);
    try {
      onOpen(await callApi<StoredChat>(`/api/chats/${id}`));
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  return (
    <section aria-labelledby="past-chats" className="min-h-0 overflow-y-auto lg:col-start-1">
      <div className="mx-auto max-w-3xl px-5 py-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="past-chats" className="text-2xl/tight font-semibold">
            Past chats
          </h2>
          <button type="button" className="button-quiet" onClick={onStartNew}>
            New chat
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-4 text-chilli">
            {error}
          </p>
        )}
        {!chats && !error && <p className="mt-4 text-ink-soft">Loading your chats</p>}
        {chats?.length === 0 && (
          <p className="mt-4 text-ink-soft">
            Nothing here yet. Ask Genie for something to eat, and the chat will be kept here.
          </p>
        )}
        <ul className="-mx-2 mt-4 divide-y divide-steel-line">
          {chats?.map(({ id, title, updated_at }) => (
            <li key={id}>
              <button
                type="button"
                className="block w-full rounded-md px-2 py-3 text-left hover:bg-steel"
                aria-current={id === openChatId || undefined}
                onClick={() => open(id)}
              >
                <span className="block truncate font-medium">{title}</span>
                <span className="text-ink-soft">
                  {WHEN.format(new Date(updated_at))}
                  {id === openChatId && ', open now'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
