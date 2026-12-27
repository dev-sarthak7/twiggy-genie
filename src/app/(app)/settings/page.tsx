import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { LogoutButton } from '@/components/logout-button';
import { McpAccess } from '@/components/mcp-access';
import { Page } from '@/components/page';
import { ProfileForm } from '@/components/profile-form';
import { ThemePicker } from '@/components/theme-picker';
import { readTheme, THEME_COOKIE } from '@/lib/theme';
import { requirePageUser } from '@/server/http/page-user';
import { toProfileDto } from '@/server/services/profile';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const user = await requirePageUser();
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <Page title="Settings" intro={`Signed in as ${user.email}`}>
      <div className="max-w-xl">
        <section className="mt-8">
          <h2 className="text-xl font-semibold">Food and delivery</h2>
          <p className="mt-1 mb-5 text-ink-soft">
            Twiggy never adds a dish that breaks your diet or contains your allergens, whoever asks.
          </p>
          <ProfileForm profile={toProfileDto(user, user.profile)} />
        </section>

        <section className="mt-12 border-t border-steel-line pt-8">
          <h2 className="text-xl font-semibold">Appearance</h2>
          <p className="mt-1 mb-5 text-ink-soft">Changes at once, and is saved in this browser.</p>
          <ThemePicker current={theme} />
        </section>

        <section className="mt-12 border-t border-steel-line pt-8">
          <h2 className="text-xl font-semibold">Order from other AI apps</h2>
          <McpAccess />
        </section>

        <section className="mt-12 border-t border-steel-line pt-8">
          <LogoutButton />
        </section>
      </div>
    </Page>
  );
}
