import { ZodError, type ZodType, z } from 'zod';
import { type Db, getDb } from '../db/client';
import { DomainError } from '../domain/errors';
import { authenticate, type CurrentUser, type TokenKind } from '../services/auth';
import { readBearerToken, readSessionToken } from './credentials';

export async function readJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new DomainError('INVALID_INPUT', 'The request body must be valid JSON');
  }
  return schema.parse(body);
}

function toErrorResponse(error: unknown): Response {
  if (error instanceof DomainError) return Response.json(error, { status: error.status });
  if (error instanceof ZodError) {
    return Response.json(
      { error: { code: 'INVALID_INPUT', message: z.prettifyError(error) } },
      { status: 400 },
    );
  }
  console.error('Unhandled request failure', error);
  return Response.json(
    { error: { code: 'INTERNAL', message: 'Something went wrong' } },
    { status: 500 },
  );
}

interface RouteContext<P> {
  params: Promise<P>;
}

/** Wraps a public route: injects the database and maps errors to responses. */
export function publicRoute(handle: (request: Request, db: Db) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    try {
      return await handle(request, getDb());
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}

interface UserRouteArgs<P> {
  request: Request;
  db: Db;
  user: CurrentUser;
  params: P;
}

/**
 * Wraps a route that needs a user. By default it accepts a browser session or an MCP token.
 * Account changes pass ['session'], so a leaked MCP token cannot switch off someone's allergens.
 */
export function userRoute<P = Record<string, never>>(
  handle: (args: UserRouteArgs<P>) => Promise<Response>,
  allowedKinds: TokenKind[] = ['session', 'mcp'],
) {
  return async (request: Request, context: RouteContext<P>): Promise<Response> => {
    try {
      const db = getDb();
      const token = readBearerToken(request) ?? readSessionToken(request);
      const user = await authenticate(db, token, allowedKinds);
      return await handle({ request, db, user, params: await context.params });
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}
