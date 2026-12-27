import { useEffect, useState } from 'react';
import type { OrderOutput } from '@/server/contracts';
import { isFinished } from '@/server/domain/order-lifecycle';

/** An order that, while `live`, follows its status from the server until it ends. */
export function useLiveOrder(initial: OrderOutput, live: boolean) {
  const [order, setOrder] = useState(initial);
  const { order_id: orderId } = initial;
  const finished = isFinished(order.status);

  useEffect(() => {
    if (!live || finished) return;
    const events = new EventSource(`/api/orders/${orderId}/events`);
    events.onmessage = (event) => setOrder(JSON.parse(event.data));
    return () => events.close();
  }, [orderId, live, finished]);

  return [order, setOrder] as const;
}
