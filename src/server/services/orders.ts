import { setTimeout as sleep } from 'node:timers/promises';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { OrderOutput } from '../contracts';
import type { Db } from '../db/client';
import { type Order, type OrderItem, orderItems, orders, restaurants } from '../db/schema';
import { DomainError } from '../domain/errors';
import {
  currentStatus,
  isCancellable,
  isFinished,
  plannedTimeline,
  timelineSoFar,
} from '../domain/order-lifecycle';
import type { CurrentUser } from './auth';

/** How far back the order history goes. */
export const LISTED_ORDERS = 50;

function minutesRemaining(order: Order, now: Date): number {
  const deliveredAt = plannedTimeline(order).at(-1)?.at ?? now;
  const realMinutes = (deliveredAt.getTime() - now.getTime()) / 60_000;
  return Math.max(0, Math.ceil(realMinutes * order.simulationSpeed));
}

function toOrderDto(order: Order, name: string, items: OrderItem[], now: Date): OrderOutput {
  const status = currentStatus(order, now);
  return {
    order_id: order.id,
    status,
    restaurant: { restaurant_id: order.restaurantId, name },
    items: items.map((item) => ({
      dish_id: item.dishId,
      name: item.name,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      line_total: item.unitPrice * item.quantity,
    })),
    total: order.total,
    delivery_address: order.deliveryAddress,
    minutes_remaining: status === 'CANCELLED' ? 0 : minutesRemaining(order, now),
    cancellable: isCancellable(status),
    timeline: timelineSoFar(order, now).map((entry) => ({
      status: entry.status,
      at: entry.at.toISOString(),
    })),
  };
}

/** The items of several orders in one query, so a long history does not mean many round trips. */
async function loadItems(db: Db, orderIds: string[]): Promise<Map<string, OrderItem[]>> {
  const rows = await db
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds))
    .orderBy(asc(orderItems.dishId));
  return Map.groupBy(rows, (item) => item.orderId);
}

/** Another user's order is reported as missing, so ids cannot be probed. */
const orderNotFound = () => new DomainError('NOT_FOUND', 'No such order for this user.');

/** Returns the given order, or the most recent one when no id is passed. */
export async function getOrder(
  db: Db,
  user: CurrentUser,
  orderId?: string,
  now = new Date(),
): Promise<OrderOutput> {
  const [row] = await db
    .select({ order: orders, name: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(and(eq(orders.userId, user.id), orderId ? eq(orders.id, orderId) : undefined))
    .orderBy(desc(orders.placedAt))
    .limit(1);
  if (!row) throw orderNotFound();
  const items = await loadItems(db, [row.order.id]);
  return toOrderDto(row.order, row.name, items.get(row.order.id) ?? [], now);
}

/** Newest first. */
export async function listOrders(
  db: Db,
  user: CurrentUser,
  now = new Date(),
): Promise<OrderOutput[]> {
  const rows = await db
    .select({ order: orders, name: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.placedAt))
    .limit(LISTED_ORDERS);
  const items = await loadItems(
    db,
    rows.map((row) => row.order.id),
  );
  return rows.map(({ order, name }) => toOrderDto(order, name, items.get(order.id) ?? [], now));
}

/** Yields an order now and again whenever its status or remaining time changes, until it ends. */
export async function* watchOrder(
  db: Db,
  user: CurrentUser,
  orderId: string,
  pollMs = 3000,
): AsyncGenerator<OrderOutput, void> {
  let previous = '';
  while (true) {
    const order = await getOrder(db, user, orderId);
    const snapshot = `${order.status}:${order.minutes_remaining}`;
    if (snapshot !== previous) yield order;
    if (isFinished(order.status)) return;
    previous = snapshot;
    await sleep(pollMs);
  }
}

export interface PastOrder {
  restaurant: string;
  times: number;
  items: OrderOutput['items'];
}

const USUAL_LIMIT = 3;

/** The restaurants a user returns to, each with what they ordered there last time. */
export async function listPastOrders(db: Db, user: CurrentUser): Promise<PastOrder[]> {
  const byRestaurant = new Map<string, PastOrder>();
  for (const order of await listOrders(db, user)) {
    if (order.status === 'CANCELLED') continue;
    const { restaurant_id: id, name } = order.restaurant;
    // Orders arrive newest first, so the first one seen is the latest.
    const entry = byRestaurant.get(id) ?? { restaurant: name, times: 0, items: order.items };
    byRestaurant.set(id, { ...entry, times: entry.times + 1 });
  }
  return [...byRestaurant.values()].sort((a, b) => b.times - a.times).slice(0, USUAL_LIMIT);
}

export async function cancelOrder(
  db: Db,
  user: CurrentUser,
  orderId: string,
  now = new Date(),
): Promise<OrderOutput> {
  await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
      .for('update');
    if (!order) throw orderNotFound();
    const status = currentStatus(order, now);
    if (!isCancellable(status)) {
      throw new DomainError(
        'NOT_CANCELLABLE',
        `This order is ${status}. Orders can be cancelled only before preparation starts.`,
      );
    }
    await tx.update(orders).set({ cancelledAt: now }).where(eq(orders.id, orderId));
  });
  return getOrder(db, user, orderId, now);
}
