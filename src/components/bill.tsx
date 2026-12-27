import { formatRecipient, formatRupees } from '@/lib/format';
import type { CartOutput, PreviewOutput } from '@/server/contracts';

type BillItem = CartOutput['items'][number];

export function BillItems({ items, total }: { items: BillItem[]; total: number }) {
  return (
    <table className="w-full tabular-nums">
      <caption className="sr-only">Items and prices</caption>
      <tbody>
        {items.map((item) => (
          <tr key={item.dish_id} className="align-top">
            <td className="w-8 py-1 text-ink-soft">{item.quantity}×</td>
            <td className="py-1">{item.name}</td>
            <td className="py-1 pl-3 text-right">{formatRupees(item.line_total)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t border-dashed border-ink-soft text-xl font-semibold">
          <td colSpan={2} className="pt-2">
            Total
          </td>
          <td className="pt-2 pl-3 text-right">{formatRupees(total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

interface BillProps {
  order: Pick<PreviewOutput, 'restaurant' | 'items' | 'total' | 'eta_minutes' | 'delivery_address'>;
  customerName?: string | null;
}

/** The order exactly as it would be placed. */
export function Bill({ order, customerName = null }: BillProps) {
  return (
    <div className="bill px-5 pt-4">
      <p className="mb-2 text-lg font-semibold">{order.restaurant.name}</p>
      <BillItems items={order.items} total={order.total} />
      <p className="mt-3 text-ink-soft">
        {formatRecipient(customerName, order.delivery_address)}, in about {order.eta_minutes}{' '}
        minutes
      </p>
    </div>
  );
}
