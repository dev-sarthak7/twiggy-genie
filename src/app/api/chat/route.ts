import { createUIMessageStreamResponse } from 'ai';
import { chatInput } from '@/server/contracts';
import { getGenieModel } from '@/server/genie/model';
import { streamTurn } from '@/server/genie/turn';
import { readJson, userRoute } from '@/server/http/respond';
import { clearChat, loadChat, saveChat } from '@/server/services/chats';

/** Seconds. A turn can take several model calls, so allow more than the platform default. */
export const maxDuration = 60;

/** Takes only the new message. History comes from the database, so a client cannot forge consent. */
export const POST = userRoute(
  async ({ request, db, user }) => {
    const { text } = await readJson(request, chatInput);
    const stream = await streamTurn({
      db,
      user,
      model: getGenieModel(),
      history: await loadChat(db, user.id),
      text,
      onEnd: ({ messages }) => saveChat(db, user.id, messages),
    });
    return createUIMessageStreamResponse({
      stream,
      // Reads a copy to the end, so a reply is saved even if the user closes the tab.
      consumeSseStream: async ({ stream: copy }) => {
        await copy.pipeTo(new WritableStream());
      },
    });
  },
  ['session'],
);

export const DELETE = userRoute(
  async ({ db, user }) => {
    await clearChat(db, user.id);
    return Response.json({ ok: true });
  },
  ['session'],
);
