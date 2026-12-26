import { previewInput } from '@/server/contracts';
import { readJson, userRoute } from '@/server/http/respond';
import { previewOrder } from '@/server/services/checkout';

export const POST = userRoute(async ({ request, db, user }) =>
  Response.json(await previewOrder(db, user, await readJson(request, previewInput))),
);
