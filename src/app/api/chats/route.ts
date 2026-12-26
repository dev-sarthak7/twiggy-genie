import { userRoute } from '@/server/http/respond';
import { listChats } from '@/server/services/chats';

export const GET = userRoute(
  async ({ db, user }) => Response.json({ chats: await listChats(db, user.id) }),
  ['session'],
);
