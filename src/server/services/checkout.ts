import { createHash, randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { OrderOutput, PreviewInput, PreviewOutput, StepUpReason } from '../contracts';
import type { Db } from '../db/client';
import { confirmations, orderItems, orders, type Profile, type Restaurant } from '../db/schema';
import { travelMinutes } from '../domain/delivery';
import { DomainError } from '../domain/errors';
import { HIGH_VALUE_THRESHOLD } from '../domain/limits';
import { env } from '../env';
import type { CurrentUser } from './auth';
import {
  assertOrderable,
  type CartLine,
  cartPrepMinutes,
  cartTotal,
  clearCart,
  loadCart,
  lockCart,
  toCartItemDtos,
} from './cart';
import { getOrder } from './orders';

const newId = (prefix: string) => `${prefix}_${randomBytes(16).toString('base64url')}`;

interface Checkout {
  restaurant: Restaurant;
  lines: CartLine[];
  total: number;
  address: string;
  hash: string;
}

/** Loads the cart, re-checks every rule and fingerprints exactly what would be ordered. */
async function prepareCheckout(db: Db, user: CurrentUser): Promise<Checkout> {
  const { restaurant, lines } = await loadCart(db, user.id);
  if (!restaurant) throw new DomainError('CART_EMPTY', 'The cart is empty. Add a dish first.');
  for (const { dish } of lines) assertOrderable(dish, restaurant, user.profile);

  const address = formatAddress(user.profile);
  const fingerprint = JSON.stringify([
    address,
    user.profile.lat,
    user.profile.lng,
    lines.map(({ dish, quantity }) => [dish.id, quantity, dish.price]),
  ]);
  return {
    restaurant,
    lines,
    total: cartTotal(lines),
    address,
    hash: createHash('sha256').update(fingerprint).digest('hex'),
  };
}

const formatAddress = (profile: Profile) => `${profile.addressLine}, ${profile.city}`;

function findStepUpReasons(total: number, profile: Profile): StepUpReason[] {
  const reasons: StepUpReason[] = [];
  if (profile.defaultBudget !== null && total > profile.defaultBudget) {
    reasons.push('OVER_DEFAULT_BUDGET');
  }
  if (total > HIGH_VALUE_THRESHOLD) reasons.push('HIGH_VALUE_ORDER');
  return reasons;
}

async function createConfirmation(
  db: Db,
  user: CurrentUser,
  checkout: Checkout,
  stepUpReasons: StepUpReason[],
  now: Date,
) {
  const confirmation = {
    id: newId('cnf'),
    userId: user.id,
    cartHash: checkout.hash,
    total: checkout.total,
    stepUpReasons,
    expiresAt: new Date(now.getTime() + env.CONFIRMATION_TTL_SECONDS * 1000),
  };
  await db.insert(confirmations).values(confirmation);
  return confirmation;
}

export async function previewOrder(
  db: Db,
  user: CurrentUser,
  input: PreviewInput,
  now = new Date(),
): Promise<PreviewOutput> {
  const checkout = await prepareCheckout(db, user);
  const { restaurant, lines, total } = checkout;

  if (input.max_total !== undefined && total > input.max_total) {
    throw new DomainError(
      'OVER_MAX_TOTAL',
      `The cart totals ₹${total}, above the user's limit of ₹${input.max_total}. Offer something ` +
        'cheaper, or ask whether they want to raise the limit.',
      { total, max_total: input.max_total },
    );
  }

  const stepUpReasons = findStepUpReasons(total, user.profile);
  const confirmation = await createConfirmation(db, user, checkout, stepUpReasons, now);
  return {
    confirmation_id: confirmation.id,
    expires_at: confirmation.expiresAt.toISOString(),
    restaurant: { restaurant_id: restaurant.id, name: restaurant.name },
    items: toCartItemDtos(lines),
    total,
    eta_minutes: cartPrepMinutes(lines) + travelMinutes(restaurant, user.profile),
    delivery_address: checkout.address,
    step_up_reasons: stepUpReasons,
    next_step:
      'Show the user the items, total, address and ETA, then stop and wait. Call place_order ' +
      'only after they reply with a clear yes.',
  };
}

type PlacementResult =
  | { kind: 'placed'; orderId: string }
  | { kind: 'step_up'; confirmationId: string; reasons: string[]; total: number };

/**
 * Turns a confirmation into an order exactly once. The confirmation row is locked, so two
 * concurrent calls with the same id are serialised and the second sees it as already used.
 */
export async function placeOrder(
  db: Db,
  user: CurrentUser,
  confirmationId: string,
  now = new Date(),
): Promise<OrderOutput> {
  const result = await db.transaction(async (tx): Promise<PlacementResult> => {
    await lockCart(tx, user.id);
    const [confirmation] = await tx
      .select()
      .from(confirmations)
      .where(and(eq(confirmations.id, confirmationId), eq(confirmations.userId, user.id)))
      .for('update');

    if (!confirmation) {
      throw new DomainError(
        'CONFIRMATION_INVALID',
        'Unknown confirmation id. Call preview_order and show the result to the user first.',
      );
    }
    if (confirmation.consumedAt) {
      throw new DomainError(
        'CONFIRMATION_ALREADY_USED',
        'This confirmation id was already used. Check track_order before ordering again.',
      );
    }
    if (confirmation.expiresAt <= now) {
      throw new DomainError(
        'CONFIRMATION_EXPIRED',
        'This confirmation has expired. Call preview_order again and ask the user to confirm.',
      );
    }

    const checkout = await prepareCheckout(tx, user);
    if (checkout.hash !== confirmation.cartHash) {
      throw new DomainError(
        'CART_CHANGED',
        'The cart, a price or the address changed since the preview. Preview and confirm again.',
      );
    }

    await tx
      .update(confirmations)
      .set({ consumedAt: now })
      .where(eq(confirmations.id, confirmation.id));

    // Returned rather than thrown: a throw would roll back the replacement confirmation.
    if (confirmation.stepUpReasons.length > 0) {
      const replacement = await createConfirmation(tx, user, checkout, [], now);
      return {
        kind: 'step_up',
        confirmationId: replacement.id,
        reasons: confirmation.stepUpReasons,
        total: checkout.total,
      };
    }

    const orderId = newId('ord');
    await tx.insert(orders).values({
      id: orderId,
      userId: user.id,
      restaurantId: checkout.restaurant.id,
      confirmationId: confirmation.id,
      total: checkout.total,
      deliveryAddress: checkout.address,
      prepMinutes: cartPrepMinutes(checkout.lines),
      travelMinutes: travelMinutes(checkout.restaurant, user.profile),
      simulationSpeed: env.SIMULATION_SPEED,
      placedAt: now,
    });
    await tx.insert(orderItems).values(
      checkout.lines.map(({ dish, quantity }) => ({
        orderId,
        dishId: dish.id,
        name: dish.name,
        unitPrice: dish.price,
        quantity,
      })),
    );
    await clearCart(tx, user.id);
    return { kind: 'placed', orderId };
  });

  if (result.kind === 'step_up') {
    throw new DomainError(
      'RECONFIRMATION_REQUIRED',
      `No order was placed. ₹${result.total} needs a second confirmation ` +
        `(${result.reasons.join(', ')}). Ask the user again, stating the total. If they say yes, ` +
        'call place_order with the new confirmation_id.',
      { confirmation_id: result.confirmationId, reasons: result.reasons, total: result.total },
    );
  }
  return getOrder(db, user, result.orderId, now);
}
