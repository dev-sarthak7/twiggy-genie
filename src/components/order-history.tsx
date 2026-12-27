'use client';

import { useId, useState } from 'react';
import { callApi, messageOf } from '@/lib/api-client';
import { formatDateTime, formatRecipient, formatRupees, formatTime } from '@/lib/format';
import { reorderMessage, summariseItems } from '@/lib/reorder';
import type { OrderOutput } from '@/server/contracts';
import { isFinished } from '@/server/domain/order-lifecycle';
import { BillItems } from './bill';
import { useGenie } from './genie-provider';
import { OrderProgress, STATUS_HEADLINES, STATUS_LABELS } from './order-status';
import { useLiveOrder } from './use-live-order';

/** Every order of the user, with the ones still on their way first. */
export function OrderHistory({ orders }: { orders: OrderOutput[] }) {
  const active = orders.filter((order) => !isFinished(order.status));
  const past = orders.filter((order) => isFinished(order.status));
  return (
    <>
      {active.length > 0 && (
        <section aria-label="On the way" className="mt-6 space-y-4">
          {active.map((order) => (
            <ActiveOrder key={order.order_id} initial={order} />
          ))}
        </section>
      )}
      {past.length > 0 && (
        <section aria-label="Past orders" className="mt-6">
          <ul className="divide-y divide-steel-line border-t border-steel-line">
            {past.map((order) => (
              <PastOrder key={order.order_id} order={order} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function ActiveOrder({ initial }: { initial: OrderOutput }) {
  const { customerName } = useGenie();
  const [order, setOrder] = useLiveOrder(initial, true);
  return (
    <article className="rounded-md bg-leaf-tint p-5">
      <h2 aria-live="polite" className="heading text-2xl/tight">
        {STATUS_HEADLINES[order.status]}
      </h2>
      {!isFinished(order.status) && (
        <p className="text-lg">About {order.minutes_remaining} minutes to go</p>
      )}
      <OrderProgress order={order} />
      <p className="mt-4 font-medium">
        {order.restaurant.name}, {formatRupees(order.total)}
      </p>
      <p>{summariseItems(order.items)}</p>
      <p className="text-ink-soft">To {formatRecipient(customerName, order.delivery_address)}</p>
      {order.cancellable && <CancelOrder order={order} onCancelled={setOrder} />}
    </article>
  );
}

interface CancelOrderProps {
  order: OrderOutput;
  onCancelled: (order: OrderOutput) => void;
}

/** Asks once more before cancelling, because it cannot be undone. */
function CancelOrder({ order, onCancelled }: CancelOrderProps) {
  const [step, setStep] = useState<'idle' | 'asking' | 'cancelling'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setStep('cancelling');
    setError(null);
    try {
      onCancelled(await callApi<OrderOutput>(`/api/orders/${order.order_id}/cancel`, 'POST'));
    } catch (failure) {
      setError(messageOf(failure));
      setStep('idle');
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      {step === 'idle' ? (
        <button type="button" className="button-quiet" onClick={() => setStep('asking')}>
          Cancel order
        </button>
      ) : (
        <>
          <p>Cancel this order?</p>
          <button
            type="button"
            className="button-quiet text-chilli"
            disabled={step === 'cancelling'}
            onClick={cancel}
          >
            Yes, cancel it
          </button>
          <button
            type="button"
            className="button-quiet"
            disabled={step === 'cancelling'}
            onClick={() => setStep('idle')}
          >
            Keep it
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="text-chilli">
          {error}
        </p>
      )}
    </div>
  );
}

function PastOrder({ order }: { order: OrderOutput }) {
  const { busy, send } = useGenie();
  const [open, setOpen] = useState(false);
  const billId = useId();
  const cancelled = order.status === 'CANCELLED';
  return (
    <li className="py-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg/tight font-semibold">{order.restaurant.name}</h2>
          <p className="mt-1">{summariseItems(order.items)}</p>
          <p className="text-ink-soft">{formatDateTime(placedAt(order))}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg/tight font-semibold tabular-nums">{formatRupees(order.total)}</p>
          <p className={`mt-1 ${cancelled ? 'text-chilli' : 'text-leaf'}`}>
            {STATUS_LABELS[order.status]}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="button-quiet"
          disabled={busy}
          onClick={() => send(reorderMessage(order))}
        >
          Order again
        </button>
        <button
          type="button"
          className="button-quiet"
          aria-expanded={open}
          aria-controls={billId}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Hide bill' : 'View bill'}
        </button>
      </div>
      <div id={billId} hidden={!open}>
        <OrderBill order={order} />
      </div>
    </li>
  );
}

function OrderBill({ order }: { order: OrderOutput }) {
  const { customerName } = useGenie();
  return (
    <div className="mt-4 max-w-md drop-shadow-[0_1px_3px_rgb(15_61_42/0.35)]">
      <div className="bill px-5 pt-4">
        <BillItems items={order.items} total={order.total} />
        <p className="mt-3 text-ink-soft">
          To {formatRecipient(customerName, order.delivery_address)}
        </p>
        <ol className="mt-3 border-t border-dashed border-ink-soft pt-3">
          {order.timeline.map(({ status, at }) => (
            <li key={status} className="flex justify-between gap-3 tabular-nums">
              <span>{STATUS_LABELS[status]}</span>
              <time dateTime={at} className="text-ink-soft">
                {formatTime(at)}
              </time>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** Every timeline opens with the moment the order was placed. */
const placedAt = ({ timeline }: OrderOutput): string => timeline[0]?.at ?? '';
