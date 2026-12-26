import { profileUpdateInput } from '@/server/contracts';
import { readJson, userRoute } from '@/server/http/respond';
import { toProfileDto, updateProfile } from '@/server/services/profile';

export const GET = userRoute(async ({ user }) => Response.json(toProfileDto(user, user.profile)));

export const PATCH = userRoute(
  async ({ request, db, user }) => {
    const updated = await updateProfile(db, user, await readJson(request, profileUpdateInput));
    return Response.json(toProfileDto(user, updated));
  },
  ['session'],
);
