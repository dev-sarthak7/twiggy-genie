import { placeOrderInput } from '@/server/contracts';
import { readJson, userRoute } from '@/server/http/respond';
import { placeOrder } from '@/server/services/checkout';
import { listOrders } from '@/server/services/orders';

export const GET = userRoute(async ({ db, user }) =>
  Response.json({ orders: await listOrders(db, user) }),
);

export const POST = userRoute(async ({ request, db, user }) => {
  const { confirmation_id } = await readJson(request, placeOrderInput);
  return Response.json(await placeOrder(db, user, confirmation_id), { status: 201 });
});
