'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { callApi } from '@/lib/api-client';
import { FormError } from './form-error';
import { ProfileFields, type ProfileView, readProfile } from './profile-fields';
import { useSubmit } from './use-submit';

export function ProfileForm({ profile }: { profile: ProfileView }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const { pending, error, onSubmit } = useSubmit(async (form) => {
    setSaved(false);
    await callApi('/api/me', 'PATCH', readProfile(form));
    setSaved(true);
    router.refresh();
  });

  return (
    <form onSubmit={onSubmit} onChange={() => setSaved(false)} className="space-y-5">
      <ProfileFields profile={profile} />
      <FormError message={error} />
      <div className="flex items-center gap-4">
        <button type="submit" className="button" disabled={pending}>
          Save changes
        </button>
        <span role="status" className="text-leaf">
          {saved && 'Changes saved'}
        </span>
      </div>
    </form>
  );
}
