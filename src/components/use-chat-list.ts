import { useCallback, useState } from 'react';
import { callApi } from '@/lib/api-client';
import type { ChatSummary } from '@/server/contracts';

/** The user's saved chats, newest first. */
export function useChatList(initial: ChatSummary[]) {
  const [items, setItems] = useState(initial);

  const refresh = useCallback(async () => {
    try {
      setItems((await callApi<{ chats: ChatSummary[] }>('/api/chats')).chats);
    } catch {
      // The list only falls one chat behind, which is not worth an error on the screen.
    }
  }, []);

  return { items, refresh };
}
