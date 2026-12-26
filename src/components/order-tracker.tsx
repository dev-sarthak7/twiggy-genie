'use client';

import { useEffect, useState } from 'react';
import { formatRupees } from '@/lib/format';
import type { OrderOutput } from '@/server/contracts';
import { isFinished, ORDER_STAGES } from '@/server/domain/order-lifecycle';

const HEADLINES: Record<OrderOutput['status'], string> = {
  PLACED: 'Order placed',
  ACCEPTED: 'The restaurant has your order',
  PREPARING: 'Your food is being cooked',
  OUT_FOR_DELIVERY: 'Your food is on its way',
  DELIVERED: 'Delivered. Enjoy your meal!',
  CANCELLED: 'Order cancelled',
};

/** Shows an order and, while `live`, follows its status without being asked. */
export function OrderTracker({ initial, live }: { initial: OrderOutput; live: boolean }) {
  const [order, setOrder] = useState(initial);
  const { order_id: orderId } = initial;
  const finished = isFinished(order.status);

  useEffect(() => {
    if (!live || finished) return;
    const events = new EventSource(`/api/orders/${orderId}/events`);
    events.onmessage = (event) => setOrder(JSON.parse(event.data));
    return () => events.close();
  }, [orderId, live, finished]);

  const reached = new Set(order.timeline.map((entry) => entry.status));
  return (
    <section aria-label="Order status" className="max-w-md rounded-md bg-steel p-5">
      <p aria-live="polite" className="text-lg font-semibold">
        {HEADLINES[order.status]}
      </p>
      <p className="text-ink-soft">
        {order.restaurant.name}, {formatRupees(order.total)}
        {!finished && `. About ${order.minutes_remaining} minutes to go`}
      </p>
      {order.status !== 'CANCELLED' && (
        <div className="mt-4 flex gap-1" aria-hidden="true">
          {ORDER_STAGES.map((stage) => (
            <span
              key={stage}
              className={`h-1.5 flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-500 ${
                reached.has(stage) ? 'bg-leaf' : 'bg-steel-line'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
