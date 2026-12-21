interface CloudflareEnv {
  DB: D1Database;
  /** AVEVA documentation library (migrations-aveva), read by the MCP tools. Filled by the AVEVA_Articles sync. */
  AVEVA_DB?: D1Database;
  TIMEZONE?: string;
  /** OAuth grants and clients for the MCP server (src/worker). */
  OAUTH_KV?: KVNamespace;
  /** Set by OAuthProvider for the /authorize handler. */
  OAUTH_PROVIDER: import('@cloudflare/workers-oauth-provider').OAuthHelpers;
  /** Public origin of the MCP server, e.g. https://tasks.ymar.nl. Unset turns the MCP server off. */
  MCP_ORIGIN?: string;
  /** https://<team>.cloudflareaccess.com: where the Access login's signing keys live. */
  ACCESS_TEAM_DOMAIN?: string;
  /** AUD tag of the Access application in front of the app (a secret: wrangler secret put ACCESS_AUD). */
  ACCESS_AUD?: string;
}
