import type { UIMessage } from 'ai';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { chats } from '../db/schema';

export async function loadChat(db: Db, userId: string): Promise<UIMessage[]> {
  const chat = await db.query.chats.findFirst({ where: eq(chats.userId, userId) });
  return chat?.messages ?? [];
}

export async function saveChat(db: Db, userId: string, messages: UIMessage[]): Promise<void> {
  const values = { messages, updatedAt: new Date() };
  await db
    .insert(chats)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: chats.userId, set: values });
}

export async function clearChat(db: Db, userId: string): Promise<void> {
  await db.delete(chats).where(eq(chats.userId, userId));
}
