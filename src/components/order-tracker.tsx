'use client';

import Link from 'next/link';
import { formatRupees } from '@/lib/format';
import type { OrderOutput } from '@/server/contracts';
import { isFinished } from '@/server/domain/order-lifecycle';
import { OrderProgress, STATUS_HEADLINES } from './order-status';
import { useLiveOrder } from './use-live-order';

/** An order inside the chat. While `live`, it follows its status without being asked. */
export function OrderTracker({ initial, live }: { initial: OrderOutput; live: boolean }) {
  const [order] = useLiveOrder(initial, live);
  return (
    <section aria-label="Order status" className="max-w-md rounded-md bg-steel p-5">
      <p aria-live="polite" className="text-lg font-semibold">
        {STATUS_HEADLINES[order.status]}
      </p>
      <p className="text-ink-soft">
        {order.restaurant.name}, {formatRupees(order.total)}
        {!isFinished(order.status) && `. About ${order.minutes_remaining} minutes to go`}
      </p>
      <OrderProgress order={order} />
      <Link href="/orders" className="link mt-4 inline-block">
        See all your orders
      </Link>
    </section>
  );
}
