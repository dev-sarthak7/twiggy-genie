import { TOKEN_LIFETIME_MS } from '../services/auth';

export const SESSION_COOKIE = 'twiggy_session';

export function readBearerToken(request: Request): string | null {
  return request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;
}

export function readSessionToken(request: Request): string | null {
  const cookies = request.headers.get('cookie')?.split(';') ?? [];
  const prefix = `${SESSION_COOKIE}=`;
  const session = cookies.map((cookie) => cookie.trim()).find((c) => c.startsWith(prefix));
  return session?.slice(prefix.length) || null;
}

/** HttpOnly keeps scripts away from the token; SameSite=Lax blocks cross-site POSTs. */
function serialise(value: string, maxAgeSeconds: number): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export const sessionCookie = (token: string) => serialise(token, TOKEN_LIFETIME_MS.session / 1000);

export const expiredSessionCookie = () => serialise('', 0);
