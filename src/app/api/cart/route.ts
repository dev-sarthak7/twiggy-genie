import { userRoute } from '@/server/http/respond';
import { viewCart } from '@/server/services/cart';

export const GET = userRoute(async ({ db, user }) => Response.json(await viewCart(db, user)));
