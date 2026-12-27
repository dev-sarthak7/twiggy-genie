import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { GenieProvider } from '@/components/genie-provider';
import { getDb } from '@/server/db/client';
import { requirePageUser } from '@/server/http/page-user';
import { viewCart } from '@/server/services/cart';
import { findLatestChat, listChats } from '@/server/services/chats';
import { toProfileDto } from '@/server/services/profile';

/** Everything a signed-in user sees shares one frame, one chat and one cart. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requirePageUser();
  const [latestChat, chats, cart] = await Promise.all([
    findLatestChat(getDb(), user.id),
    listChats(getDb(), user.id),
    viewCart(getDb(), user),
  ]);
  return (
    <GenieProvider
      initialChat={latestChat ?? { id: crypto.randomUUID(), messages: [] }}
      initialChats={chats}
      initialCart={cart}
      customerName={user.profile.name}
    >
      <AppShell profile={toProfileDto(user, user.profile)}>{children}</AppShell>
    </GenieProvider>
  );
}
