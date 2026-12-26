import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { Db } from '../db/client';
import { DomainError } from '../domain/errors';
import { readBearerToken } from '../http/credentials';
import { authenticate, type CurrentUser } from '../services/auth';
import { createMcpServer } from './server';

function rpcError(status: number, message: string, headers: HeadersInit = {}): Response {
  return Response.json(
    { jsonrpc: '2.0', id: null, error: { code: -32000, message } },
    { status, headers },
  );
}

/**
 * Stateless Streamable HTTP: each request builds a server for one user and discards it. All state
 * lives in Postgres, so any serverless instance can answer any request.
 */
export async function serveMcp(request: Request, db: Db, user: CurrentUser): Promise<Response> {
  // GET opens a server-push stream and DELETE ends a session. Stateless servers have neither.
  if (request.method !== 'POST') return rpcError(405, 'Method not allowed', { Allow: 'POST' });

  const server = createMcpServer(db, user);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}

/** The public /mcp endpoint: resolves the bearer token to a user, then serves the request. */
export async function handleMcpRequest(request: Request, db: Db): Promise<Response> {
  let user: CurrentUser;
  try {
    user = await authenticate(db, readBearerToken(request), ['mcp']);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    return rpcError(401, error.message, { 'WWW-Authenticate': 'Bearer realm="twiggy"' });
  }
  return serveMcp(request, db, user);
}
