import { redirect } from 'next/navigation';
import { GenieApp } from '@/components/genie-app';
import { getDb } from '@/server/db/client';
import { getPageUser } from '@/server/http/page-user';
import { viewCart } from '@/server/services/cart';
import { findLatestChat } from '@/server/services/chats';
import { toProfileDto } from '@/server/services/profile';

export default async function HomePage() {
  const user = await getPageUser();
  if (!user) redirect('/login');
  const [latestChat, cart] = await Promise.all([
    findLatestChat(getDb(), user.id),
    viewCart(getDb(), user),
  ]);
  return (
    <GenieApp
      profile={toProfileDto(user, user.profile)}
      initialChat={latestChat ?? { id: crypto.randomUUID(), messages: [] }}
      initialCart={cart}
    />
  );
}
