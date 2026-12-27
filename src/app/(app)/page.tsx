import { ChatScreen } from '@/components/chat-screen';
import { requirePageUser } from '@/server/http/page-user';

export default async function HomePage() {
  await requirePageUser();
  return <ChatScreen />;
}
