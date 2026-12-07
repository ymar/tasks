/**
 * The Worker entry (src/worker) sets this header on /mcp requests that carry a valid OAuth
 * token, and strips it from every other request. The MCP route trusts nothing else.
 */
export const MCP_USER_HEADER = 'x-tasks-mcp-user';
