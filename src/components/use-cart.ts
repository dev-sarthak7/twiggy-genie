import type { UIMessage } from 'ai';
import { useCallback, useEffect, useState } from 'react';
import { callApi, messageOf } from '@/lib/api-client';
import { toolCallsIn } from '@/lib/tool-outcome';
import type { CartOutput } from '@/server/contracts';

/** The live cart: refetched after every finished tool call, and editable by hand. */
export function useCart(initial: CartOutput, messages: UIMessage[]) {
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
