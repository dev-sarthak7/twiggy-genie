import { expiredSessionCookie, readSessionToken } from '@/server/http/credentials';
import { publicRoute } from '@/server/http/respond';
import { revokeToken } from '@/server/services/auth';

export const POST = publicRoute(async (request, db) => {
  const token = readSessionToken(request);
  if (token) await revokeToken(db, token);
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': expiredSessionCookie() } });
});
