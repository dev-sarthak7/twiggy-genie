import type { Metadata } from 'next';
import { ChatList } from '@/components/chat-list';
import { Page } from '@/components/page';
import { requirePageUser } from '@/server/http/page-user';

export const metadata: Metadata = { title: 'Past chats' };

/** Mostly for phones. Wide screens list the same chats in the sidebar. */
export default async function ChatsPage() {
  await requirePageUser();
  return (
    <Page
      title="Past chats"
      intro="Every chat is kept here. Open one to carry on where you left it."
    >
      <div className="mt-6 border-t border-steel-line">
        <ChatList />
      </div>
    </Page>
  );
}
