'use client';

import { useRouter } from 'next/navigation';
import { callApi } from '@/lib/api-client';
import { FormError } from './form-error';
import { useSubmit } from './use-submit';

export function LogoutButton() {
  const router = useRouter();
  const { pending, error, onSubmit } = useSubmit(async () => {
    await callApi('/api/auth/logout', 'POST');
    router.replace('/login');
    router.refresh();
  });
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <button type="submit" className="button-quiet" disabled={pending}>
        Log out
      </button>
      <FormError message={error} />
    </form>
  );
}
