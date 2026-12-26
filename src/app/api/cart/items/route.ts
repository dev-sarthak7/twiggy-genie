import { addToCartInput } from '@/server/contracts';
import { readJson, userRoute } from '@/server/http/respond';
import { addToCart } from '@/server/services/cart';

export const POST = userRoute(async ({ request, db, user }) =>
  Response.json(await addToCart(db, user, await readJson(request, addToCartInput))),
);
