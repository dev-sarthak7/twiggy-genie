export const ORDER_STAGES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export type OrderStage = (typeof ORDER_STAGES)[number];
export type OrderStatus = OrderStage | 'CANCELLED';

export interface OrderTiming {
  placedAt: Date;
  prepMinutes: number;
  travelMinutes: number;
  /** Simulated minutes that pass per real minute. */
  simulationSpeed: number;
  cancelledAt: Date | null;
}

export interface TimelineEntry {
  status: OrderStatus;
  at: Date;
}

/** Share of prep time after which the restaurant accepts, then starts cooking. */
const ACCEPTED_AT = 0.1;
const PREPARING_AT = 0.4;

/**
 * The simulator. Every transition time is fixed the moment an order is placed, so status is a
 * pure function of the clock. No background worker is needed, which matters on serverless hosts,
 * and a restart can never leave an order stuck.
 */
export function plannedTimeline(timing: OrderTiming): TimelineEntry[] {
  const { prepMinutes, travelMinutes } = timing;
  const offsets: Record<OrderStage, number> = {
    PLACED: 0,
    ACCEPTED: prepMinutes * ACCEPTED_AT,
    PREPARING: prepMinutes * PREPARING_AT,
    OUT_FOR_DELIVERY: prepMinutes,
    DELIVERED: prepMinutes + travelMinutes,
  };
  return ORDER_STAGES.map((status) => ({
    status,
    at: new Date(timing.placedAt.getTime() + (offsets[status] * 60_000) / timing.simulationSpeed),
  }));
}

/** Transitions that have already happened, oldest first. */
export function timelineSoFar(timing: OrderTiming, now: Date): TimelineEntry[] {
  const { cancelledAt } = timing;
  const until = cancelledAt ?? now;
  const reached = plannedTimeline(timing).filter(
    (entry) => entry.status === 'PLACED' || entry.at <= until,
  );
  return cancelledAt ? [...reached, { status: 'CANCELLED', at: cancelledAt }] : reached;
}

export function currentStatus(timing: OrderTiming, now: Date): OrderStatus {
  return timelineSoFar(timing, now).at(-1)?.status ?? 'PLACED';
}

/** Once cooking starts the food is committed, so cancellation closes. */
export function isCancellable(status: OrderStatus): boolean {
  return status === 'PLACED' || status === 'ACCEPTED';
}

export const isFinished = (status: OrderStatus): boolean =>
  status === 'DELIVERED' || status === 'CANCELLED';
