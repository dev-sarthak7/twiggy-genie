import { userRoute } from '@/server/http/respond';
import { rotateMcpToken } from '@/server/services/auth';

export const POST = userRoute(
  async ({ db, user }) => Response.json({ token: await rotateMcpToken(db, user.id) }),
  ['session'],
);
