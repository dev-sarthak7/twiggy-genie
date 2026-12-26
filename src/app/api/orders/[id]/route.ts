import { userRoute } from '@/server/http/respond';
import { getOrder } from '@/server/services/orders';

export const GET = userRoute<{ id: string }>(async ({ db, user, params }) =>
  Response.json(await getOrder(db, user, params.id)),
);
