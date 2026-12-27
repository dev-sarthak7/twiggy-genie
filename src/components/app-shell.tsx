'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { humanise } from '@/lib/format';
import { ChatList } from './chat-list';
import { useGenie } from './genie-provider';
import { ChatIcon, LeafMark, OrdersIcon, PastChatsIcon, PlusIcon, SettingsIcon } from './icons';
import { DIET_LABELS, type ProfileView } from './profile-fields';

const CHAT = { href: '/', label: 'Chat', icon: <ChatIcon /> };
const ORDERS = { href: '/orders', label: 'Orders', icon: <OrdersIcon /> };
const PAST_CHATS = { href: '/chats', label: 'Past chats', icon: <PastChatsIcon /> };
const SETTINGS = { href: '/settings', label: 'Settings', icon: <SettingsIcon /> };

/** The frame around every signed-in page: a sidebar on wide screens, tabs along the bottom on phones. */
export function AppShell({ profile, children }: { profile: ProfileView; children: ReactNode }) {
  return (
    <div className="grid h-dvh grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] lg:grid-cols-[17rem_minmax(0,1fr)] lg:grid-rows-1">
      <header className="flex items-center justify-between border-b border-steel-line py-2 pr-2 pl-4 lg:hidden">
        <Brand />
        <NewChatButton />
      </header>
      <Sidebar profile={profile} />
      <main className="min-h-0">{children}</main>
      <TabBar />
    </div>
  );
}

function Sidebar({ profile }: { profile: ProfileView }) {
  const { chats } = useGenie();
  return (
    <div className="hidden min-h-0 flex-col border-r border-steel-line bg-steel lg:flex">
      <div className="space-y-4 p-4">
        <div className="px-2">
          <Brand />
        </div>
        <NewChatButton wide />
        <nav aria-label="Main">
          <ul className="space-y-0.5">
            {[CHAT, ORDERS, SETTINGS].map((page) => (
              <li key={page.href}>
                <PageLink {...page} className="nav-row flex items-center gap-3" />
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <section
        aria-labelledby="recent-chats"
        className="min-h-0 flex-1 overflow-y-auto border-t border-steel-line p-4"
      >
        <h2 id="recent-chats" className="mb-1 px-2 text-ink-soft">
          Recent chats
        </h2>
        {chats.length > 0 ? (
          <ChatList compact />
        ) : (
          <p className="px-2 text-ink-soft">Your chats are kept here.</p>
        )}
      </section>
      <Link href="/settings" className="border-t border-steel-line px-6 py-4 hover:bg-white">
        {profile.name && <span className="block truncate font-medium">{profile.name}</span>}
        <span className={`block ${profile.name ? 'text-ink-soft' : 'font-medium'}`}>
          {describeDiet(profile)}
        </span>
        <span className="line-clamp-2 text-ink-soft">
          Delivers to {profile.address_line}, {profile.city}
        </span>
      </Link>
    </div>
  );
}

function TabBar() {
  return (
    <nav aria-label="Main" className="border-t border-steel-line bg-steel lg:hidden">
      <ul className="grid grid-cols-4">
        {[CHAT, ORDERS, PAST_CHATS, SETTINGS].map((page) => (
          <li key={page.href}>
            <PageLink
              {...page}
              className="flex flex-col items-center gap-0.5 py-2 text-sm text-ink-soft aria-[current=page]:font-semibold aria-[current=page]:text-leaf"
            />
          </li>
        ))}
      </ul>
    </nav>
  );
}

interface PageLinkProps {
  href: string;
  label: string;
  icon: ReactNode;
  className: string;
}

function PageLink({ href, label, icon, className }: PageLinkProps) {
  const isCurrent = usePathname() === href;
  return (
    <Link href={href} aria-current={isCurrent ? 'page' : undefined} className={className}>
      {icon}
      {label}
    </Link>
  );
}

const Brand = () => (
  <p className="flex items-center gap-2.5 text-xl font-semibold font-stretch-110%">
    <LeafMark />
    Twiggy Genie
  </p>
);

function NewChatButton({ wide = false }: { wide?: boolean }) {
  const { busy, startNewChat } = useGenie();
  return (
    <button
      type="button"
      className={`button-quiet flex items-center justify-center gap-2 ${wide ? 'w-full' : ''}`}
      disabled={busy}
      onClick={startNewChat}
    >
      <PlusIcon />
      New chat
    </button>
  );
}

function describeDiet({ diet, allergens }: ProfileView): string {
  return [DIET_LABELS[diet], ...allergens.map((allergen) => `no ${humanise(allergen)}`)].join(', ');
}
