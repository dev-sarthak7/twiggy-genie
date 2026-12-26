import { signupInput } from '@/server/contracts';
import { sessionCookie } from '@/server/http/credentials';
import { publicRoute, readJson } from '@/server/http/respond';
import { issueToken, signUp } from '@/server/services/auth';

export const POST = publicRoute(async (request, db) => {
  const userId = await signUp(db, await readJson(request, signupInput));
  const token = await issueToken(db, userId, 'session');
  return Response.json(
    { ok: true },
    { status: 201, headers: { 'Set-Cookie': sessionCookie(token) } },
  );
});
