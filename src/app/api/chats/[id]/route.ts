import { chatId } from '@/server/contracts';
import { DomainError } from '@/server/domain/errors';
import { userRoute } from '@/server/http/respond';
import { findChat } from '@/server/services/chats';

export const GET = userRoute<{ id: string }>(
  async ({ db, user, params }) => {
    const chat = await findChat(db, user.id, chatId.parse(params.id));
    if (!chat) throw new DomainError('NOT_FOUND', 'That chat does not exist.');
    return Response.json(chat);
  },
  ['session'],
);
