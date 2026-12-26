import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LogoutButton } from '@/components/logout-button';
import { McpAccess } from '@/components/mcp-access';
import { ProfileForm } from '@/components/profile-form';
import { getPageUser } from '@/server/http/page-user';
import { toProfileDto } from '@/server/services/profile';

export default async function SettingsPage() {
  const user = await getPageUser();
  if (!user) redirect('/login');
  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <Link href="/" className="font-medium text-leaf underline underline-offset-4">
        Back to Genie
      </Link>
      <h1 className="mt-6 text-3xl font-semibold">Settings</h1>
      <p className="mt-1 text-ink-soft">Signed in as {user.email}</p>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">Food and delivery</h2>
        <p className="mt-1 mb-5 text-ink-soft">
          Twiggy never adds a dish that breaks your diet or contains your allergens, whoever asks.
        </p>
        <ProfileForm profile={toProfileDto(user, user.profile)} />
      </section>

      <section className="mt-12 border-t border-steel-line pt-8">
        <h2 className="text-xl font-semibold">Order from other AI apps</h2>
        <McpAccess />
      </section>

      <section className="mt-12 border-t border-steel-line pt-8">
        <LogoutButton />
      </section>
    </main>
  );
}
