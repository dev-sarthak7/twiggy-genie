import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { z } from 'zod';
import { evalTokenInput } from '@/server/contracts';
import { connectPglite, type Db } from '@/server/db/client';
import { seedCatalogue } from '@/server/db/seed';
import { DomainError, type ErrorCode } from '@/server/domain/errors';
import { handleMcpRequest } from '@/server/mcp/http';
import { authenticate, type CurrentUser, createEvalUser } from '@/server/services/auth';

export async function createTestDb() {
  const connection = connectPglite();
  await connection.migrate();
  await seedCatalogue(connection.db);
  return connection;
}

type EvalProfile = z.input<typeof evalTokenInput>;

export const createToken = (db: Db, profile: EvalProfile = {}) =>
  createEvalUser(db, evalTokenInput.parse(profile));

export async function createUser(db: Db, profile: EvalProfile = {}): Promise<CurrentUser> {
  return authenticate(db, await createToken(db, profile), ['mcp']);
}

/** Resolves to the DomainError a call fails with, and fails the test if it succeeds. */
export async function failureOf(promise: Promise<unknown>): Promise<DomainError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error('Expected the call to fail, but it succeeded');
}

export const codeOf = async (promise: Promise<unknown>): Promise<ErrorCode> =>
  (await failureOf(promise)).code;

/** The official MCP client speaking Streamable HTTP, with fetch wired straight to our handler. */
export async function connectMcpClient(db: Db, token: string): Promise<Client> {
  const client = new Client({ name: 'tests', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL('http://twiggy.test/mcp'), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
    fetch: (url, init) => handleMcpRequest(new Request(url, init), db),
  });
  await client.connect(transport);
  return client;
}

export async function callTool(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = (await client.callTool({ name, arguments: args })) as CallToolResult;
  const [content] = result.content;
  const text = content?.type === 'text' ? content.text : '';
  return { isError: result.isError ?? false, text, data: result.structuredContent };
}
