import type { OrderOutput } from '@/server/contracts';
import { ORDER_STAGES } from '@/server/domain/order-lifecycle';

export const STATUS_LABELS: Record<OrderOutput['status'], string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Cooking',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export const STATUS_HEADLINES: Record<OrderOutput['status'], string> = {
  PLACED: 'Order placed',
  ACCEPTED: 'The restaurant has your order',
  PREPARING: 'Your food is being cooked',
  OUT_FOR_DELIVERY: 'Your food is on its way',
  DELIVERED: 'Delivered. Enjoy your meal!',
  CANCELLED: 'Order cancelled',
};

/** One bar per stage of a delivery. Decorative: the headline says the same in words. */
export function OrderProgress({ order }: { order: OrderOutput }) {
  if (order.status === 'CANCELLED') return null;
  const reached = new Set(order.timeline.map((entry) => entry.status));
  return (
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
  );
}
