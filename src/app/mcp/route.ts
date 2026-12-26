import { getDb } from '@/server/db/client';
import { handleMcpRequest } from '@/server/mcp/http';

const handler = (request: Request) => handleMcpRequest(request, getDb());

export { handler as DELETE, handler as GET, handler as POST };
