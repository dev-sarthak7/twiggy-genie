import { searchInput } from '@/server/contracts';
import { readJson, userRoute } from '@/server/http/respond';
import { searchRestaurants } from '@/server/services/catalogue';

export const POST = userRoute(async ({ request, db, user }) =>
  Response.json(await searchRestaurants(db, user, await readJson(request, searchInput))),
);
