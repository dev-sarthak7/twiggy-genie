'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { callApi } from '@/lib/api-client';
import { DEMO_ACCOUNTS } from '@/lib/demo-accounts';
import { CredentialFields, readCredentials } from './credential-fields';
import { FormError } from './form-error';
import { useSubmit } from './use-submit';

export function LoginForm() {
  const router = useRouter();

  async function logIn(credentials: ReturnType<typeof readCredentials>) {
    await callApi('/api/auth/login', 'POST', credentials);
    router.replace('/');
    router.refresh();
  }

  const login = useSubmit((form) => logIn(readCredentials(form)));
  const demo = useSubmit(() => {
    const [{ email, password }] = DEMO_ACCOUNTS;
    return logIn({ email, password });
  });

  return (
    <>
      <form onSubmit={login.onSubmit} className="space-y-4">
        <CredentialFields />
        <FormError message={login.error} />
        <button type="submit" className="button w-full" disabled={login.pending}>
          Log in
        </button>
      </form>
      <form onSubmit={demo.onSubmit} className="mt-3 space-y-3">
        <button type="submit" className="button-quiet w-full py-2.5" disabled={demo.pending}>
          Use the demo account
        </button>
        <p className="text-ink-soft">
          A vegetarian in Bengaluru with a peanut allergy. No sign-up needed.
        </p>
        <FormError message={demo.error} />
      </form>
      <p className="mt-6">
        New to Twiggy?{' '}
        <Link href="/signup" className="link">
          Create an account
        </Link>
      </p>
    </>
  );
}
