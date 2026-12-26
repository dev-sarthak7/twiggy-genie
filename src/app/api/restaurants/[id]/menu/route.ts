import { userRoute } from '@/server/http/respond';
import { getMenu } from '@/server/services/catalogue';

export const GET = userRoute<{ id: string }>(async ({ db, user, params }) =>
  Response.json(await getMenu(db, user, params.id)),
);
