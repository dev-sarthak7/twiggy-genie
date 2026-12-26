import { loginInput } from '@/server/contracts';
import { sessionCookie } from '@/server/http/credentials';
import { publicRoute, readJson } from '@/server/http/respond';
import { issueToken, logIn } from '@/server/services/auth';

export const POST = publicRoute(async (request, db) => {
  const userId = await logIn(db, await readJson(request, loginInput));
  const token = await issueToken(db, userId, 'session');
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': sessionCookie(token) } });
});
