import { evalTokenInput } from '@/server/contracts';
import { publicRoute, readJson } from '@/server/http/respond';
import { createEvalUser } from '@/server/services/auth';

export const POST = publicRoute(async (request, db) => {
  const profile = await readJson(request, evalTokenInput);
  return Response.json({ token: await createEvalUser(db, profile) });
});
