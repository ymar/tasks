import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { MCP_USER_HEADER } from '@/lib/mcp-auth';
import { buildMcpServer } from '@/lib/mcp-tools';

/**
 * The MCP endpoint (Streamable HTTP, stateless: a fresh server per request).
 * In production the Worker entry (src/worker) only lets a request through with a valid OAuth
 * token, and marks it with MCP_USER_HEADER. Without that mark we refuse, so the route is never
 * open by accident. `next dev` has no Worker entry, so it's open there for local testing.
 */
export const dynamic = 'force-dynamic';

async function handle(req: Request): Promise<Response> {
  if (process.env.NODE_ENV !== 'development' && !req.headers.get(MCP_USER_HEADER)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = buildMcpServer();
  await server.connect(transport);
  return transport.handleRequest(req);
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
