'use client';

import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { messageOf } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { useGenie } from './genie-provider';

/** Links to the user's saved chats, newest first. Compact is titles only, for the sidebar. */
export function ChatList({ compact = false }: { compact?: boolean }) {
  const { chats, chatId, busy, openSavedChat } = useGenie();
  const isChatShown = usePathname() === '/';
  const [error, setError] = useState<string | null>(null);

  async function open(id: string) {
    setError(null);
    try {
      await openSavedChat(id);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  return (
    <>
      {error && (
        <p role="alert" className="my-2 text-chilli">
          {error}
        </p>
      )}
      <ul className={compact ? 'space-y-0.5' : 'divide-y divide-steel-line'}>
        {chats.map(({ id, title, updated_at }) => (
          <li key={id}>
            <button
              type="button"
              className={compact ? 'nav-row w-full text-left' : 'w-full py-3 text-left'}
              aria-current={(isChatShown && id === chatId) || undefined}
              disabled={busy}
              onClick={() => open(id)}
            >
              <span className={`block truncate ${compact ? '' : 'font-medium'}`}>{title}</span>
              {!compact && (
                <span className="text-ink-soft">
                  {formatDateTime(updated_at)}
                  {id === chatId && ', open now'}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
