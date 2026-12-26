import { userRoute } from '@/server/http/respond';
import { cancelOrder } from '@/server/services/orders';

export const POST = userRoute<{ id: string }>(async ({ db, user, params }) =>
  Response.json(await cancelOrder(db, user, params.id)),
);
