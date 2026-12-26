import { redirect } from 'next/navigation';
import { AuthLayout } from '@/components/auth-layout';
import { SignupForm } from '@/components/signup-form';
import { getPageUser } from '@/server/http/page-user';

export default async function SignupPage() {
  if (await getPageUser()) redirect('/');
  return (
    <AuthLayout title="Create your account">
      <SignupForm />
    </AuthLayout>
  );
}
