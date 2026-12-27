import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthLayout } from '@/components/auth-layout';
import { LoginForm } from '@/components/login-form';
import { getPageUser } from '@/server/http/page-user';

export const metadata: Metadata = { title: 'Log in' };

export default async function LoginPage() {
  if (await getPageUser()) redirect('/');
  return (
    <AuthLayout title="Log in to Twiggy">
      <LoginForm />
    </AuthLayout>
  );
}
