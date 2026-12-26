import { cookies } from 'next/headers';
import { getDb } from '../db/client';
import { DomainError } from '../domain/errors';
import { authenticate, type CurrentUser } from '../services/auth';
import { SESSION_COOKIE } from './credentials';

/** The signed-in user for a server-rendered page, or null. */
export async function getPageUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  try {
    return await authenticate(getDb(), token, ['session']);
  } catch (error) {
    if (error instanceof DomainError) return null;
    throw error;
  }
}
