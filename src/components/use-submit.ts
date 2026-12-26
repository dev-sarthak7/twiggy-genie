import { type FormEvent, useState } from 'react';
import { messageOf } from '@/lib/api-client';

/** Runs an async form action, tracking whether it is in progress and why it last failed. */
export function useSubmit(action: (form: FormData) => Promise<void>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(form: FormData) {
    setPending(true);
    setError(null);
    try {
      await action(form);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setPending(false);
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(new FormData(event.currentTarget));
  };

  return { pending, error, onSubmit };
}
