import type { UIMessage } from 'ai';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { ChatSummary } from '../contracts';
import type { Db } from '../db/client';
import { chats } from '../db/schema';

const LISTED_CHATS = 50;
const TITLE_LENGTH = 80;

export interface StoredChat {
  id: string;
  messages: UIMessage[];
}

const ownedBy = (userId: string, chatId: string) =>
  and(eq(chats.id, chatId), eq(chats.userId, userId));

/** Null when there is no such chat, or when it belongs to someone else. */
export async function findChat(db: Db, userId: string, chatId: string): Promise<StoredChat | null> {
  const chat = await db.query.chats.findFirst({ where: ownedBy(userId, chatId) });
  return chat ? { id: chat.id, messages: chat.messages } : null;
}

export async function findLatestChat(db: Db, userId: string): Promise<StoredChat | null> {
  const chat = await db.query.chats.findFirst({
    where: eq(chats.userId, userId),
    orderBy: desc(chats.updatedAt),
  });
  return chat ? { id: chat.id, messages: chat.messages } : null;
}

/** Newest first. A chat is titled by the first thing the user said in it. */
export async function listChats(db: Db, userId: string): Promise<ChatSummary[]> {
  const rows = await db
    .select({
      id: chats.id,
      title: sql<string>`left(${chats.messages} #>> '{0,parts,0,text}', ${TITLE_LENGTH})`,
      updatedAt: chats.updatedAt,
    })
    .from(chats)
    .where(eq(chats.userId, userId))
    .orderBy(desc(chats.updatedAt))
    .limit(LISTED_CHATS);
  return rows.map(({ id, title, updatedAt }) => ({
    id,
    title,
    updated_at: updatedAt.toISOString(),
  }));
}

/** The browser picks the id of a new chat, so an id that another user already has is ignored. */
export async function saveChat(db: Db, userId: string, chat: StoredChat): Promise<void> {
  // The first message of a chat failed, so there is nothing to keep yet.
  if (chat.messages.length === 0) return;
  const values = { messages: chat.messages, updatedAt: new Date() };
  await db
    .insert(chats)
    .values({ id: chat.id, userId, ...values })
    .onConflictDoUpdate({ target: chats.id, set: values, setWhere: eq(chats.userId, userId) });
}
