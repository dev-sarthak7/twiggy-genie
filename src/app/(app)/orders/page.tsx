import type { Metadata } from 'next';
import Link from 'next/link';
import { OrderHistory } from '@/components/order-history';
import { Page } from '@/components/page';
import { getDb } from '@/server/db/client';
import { requirePageUser } from '@/server/http/page-user';
import { LISTED_ORDERS, listOrders } from '@/server/services/orders';

export const metadata: Metadata = { title: 'Your orders' };

export default async function OrdersPage() {
  const orders = await listOrders(getDb(), await requirePageUser());
  if (orders.length === 0) {
    return (
      <Page
        title="Your orders"
        intro="Nothing ordered yet. Tell Genie what you feel like eating, and every order you confirm will be listed here."
      >
        <Link href="/" className="button mt-6">
          Ask Genie
        </Link>
      </Page>
    );
  }
  return (
    <Page
      title="Your orders"
      intro="Deliveries here are simulated and run faster than real time, so an order arrives within minutes."
    >
      <OrderHistory orders={orders} />
      {orders.length === LISTED_ORDERS && (
        <p className="mt-4 text-ink-soft">Showing your latest {LISTED_ORDERS} orders.</p>
      )}
    </Page>
  );
}
