/**
 * Checks the Cloudflare Access login that sits in front of /authorize. Access signs a JWT
 * (RS256) for every request it lets through and sends it in `Cf-Access-Jwt-Assertion`; we
 * verify it against the team's public keys, so a forged header gets nowhere even if Access
 * were ever switched off for this path.
 */

export interface AccessConfig {
  /** https://<team>.cloudflareaccess.com */
  teamDomain: string;
  /** The Access application's AUD tag. */
  aud: string;
}
export interface AccessIdentity {
  email: string;
  sub: string;
}
type Jwk = JsonWebKey & { kid?: string };

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const json = (s: string) => JSON.parse(new TextDecoder().decode(b64url(s)));

let cache: { url: string; keys: Jwk[]; at: number } | null = null;
async function keys(url: string, fresh: boolean, fetcher: typeof fetch): Promise<Jwk[]> {
  if (!fresh && cache?.url === url && Date.now() - cache.at < 3600_000) return cache.keys;
  const r = await fetcher(url);
  if (!r.ok) throw new Error(`Access certs: HTTP ${r.status}`);
  const body = (await r.json()) as { keys?: Jwk[] };
  cache = { url, keys: body.keys ?? [], at: Date.now() };
  return cache.keys;
}

/** The signed-in user, or null when the token is missing, forged, expired or for another app. */
export async function verifyAccess(token: string | null, cfg: AccessConfig, fetcher: typeof fetch = fetch): Promise<AccessIdentity | null> {
  if (!token || !cfg.teamDomain || !cfg.aud) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header: { alg?: string; kid?: string };
  let claims: { iss?: string; aud?: string | string[]; exp?: number; nbf?: number; email?: string; sub?: string };
  try {
    header = json(parts[0]);
    claims = json(parts[1]);
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || !header.kid) return null;

  const team = cfg.teamDomain.replace(/\/+$/, '');
  const certs = `${team}/cdn-cgi/access/certs`;
  let jwk = (await keys(certs, false, fetcher)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await keys(certs, true, fetcher)).find((k) => k.kid === header.kid); // keys rotated
  if (!jwk) return null;

  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) return null;

  const now = Date.now() / 1000;
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.iss !== team) return null;
  if (!auds.includes(cfg.aud)) return null;
  if (typeof claims.exp !== 'number' || claims.exp < now - 30) return null;
  if (typeof claims.nbf === 'number' && claims.nbf > now + 30) return null;
  if (!claims.email || !claims.sub) return null;
  return { email: claims.email, sub: claims.sub };
}
