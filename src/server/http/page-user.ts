import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getDb } from '../db/client';
import { DomainError } from '../domain/errors';
import { authenticate, type CurrentUser } from '../services/auth';
import { SESSION_COOKIE } from './credentials';

/** The signed-in user for a server-rendered page, or null. Looked up once per request. */
export const getPageUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  try {
    return await authenticate(getDb(), token, ['session']);
  } catch (error) {
    if (error instanceof DomainError) return null;
    throw error;
  }
});

/**
 * For pages that need an account. Every such page calls this itself: a layout is not re-run when
 * the user moves between pages, so it cannot be the only check.
 */
export async function requirePageUser(): Promise<CurrentUser> {
  return (await getPageUser()) ?? redirect('/login');
}
