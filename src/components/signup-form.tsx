'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { callApi } from '@/lib/api-client';
import { CredentialFields, readCredentials } from './credential-fields';
import { FormError } from './form-error';
import { ProfileFields, readProfile } from './profile-fields';
import { useSubmit } from './use-submit';

export function SignupForm() {
  const router = useRouter();
  const { pending, error, onSubmit } = useSubmit(async (form) => {
    await callApi('/api/auth/signup', 'POST', {
      ...readCredentials(form),
      profile: readProfile(form),
    });
    router.replace('/');
    router.refresh();
  });

  return (
    <>
      <form onSubmit={onSubmit} className="space-y-5">
        <CredentialFields isNew />
        <ProfileFields />
        <FormError message={error} />
        <button type="submit" className="button w-full" disabled={pending}>
          Create account
        </button>
      </form>
      <p className="mt-6">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-leaf underline underline-offset-4">
          Log in
        </Link>
      </p>
    </>
  );
}
