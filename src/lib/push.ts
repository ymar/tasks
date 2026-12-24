/**
 * Web Push with WebCrypto only: payload encryption (RFC 8291, aes128gcm) and VAPID (RFC 8292).
 * Works the same in the Worker, in `next dev` and in tests.
 */

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export interface VapidKeys {
  /** Uncompressed P-256 point, base64url: what the browser gets as applicationServerKey. */
  publicKey: string;
  privateJwk: JsonWebKey;
}
/** ok: accepted. gone: the device unsubscribed, forget it. retry: try again later. failed: retrying won't help. */
export type PushResult = 'ok' | 'gone' | 'retry' | 'failed';

type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;

export function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const fromBase64Url = (s: string): Bytes =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hkdf(salt: Bytes, secret: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

const P256_ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const newKeyPair = async () => (await crypto.subtle.generateKey(P256_ECDH, true, ['deriveBits'])) as CryptoKeyPair;

/** The encrypted request body for one device. `fixed` pins the random parts, for the RFC's test vector. */
export async function encryptPayload(payload: string, to: Pick<PushTarget, 'p256dh' | 'auth'>, fixed?: { salt: Bytes; keys: CryptoKeyPair }): Promise<Bytes> {
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const keys = fixed?.keys ?? (await newKeyPair());
  const theirs = fromBase64Url(to.p256dh);
  const ours = new Uint8Array((await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer);

  const theirKey = await crypto.subtle.importKey('raw', theirs, P256_ECDH, false, []);
  // workers-types names this field `$public`; every runtime, workerd included, takes `public`.
  const ecdh = { name: 'ECDH', public: theirKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const shared = new Uint8Array(await crypto.subtle.deriveBits(ecdh, keys.privateKey, 256));

  const secret = await hkdf(fromBase64Url(to.auth), shared, concat(utf8('WebPush: info\0'), theirs, ours), 32);
  const contentKey = await hkdf(salt, secret, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, secret, utf8('Content-Encoding: nonce\0'), 12);

  const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt']);
  // One record; 0x02 marks it as the last.
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(utf8(payload), new Uint8Array([2]))));
  const recordSize = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, recordSize, new Uint8Array([ours.length]), ours, sealed);
}

export async function newVapidKeys(): Promise<VapidKeys> {
  const keys = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  return {
    publicKey: toBase64Url((await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer),
    privateJwk: (await crypto.subtle.exportKey('jwk', keys.privateKey)) as JsonWebKey,
  };
}

const HOUR = 3600;
// Apple asks not to renew the token more than once an hour, so keep one per push service.
const tokens = new Map<string, { value: string; until: number }>();

/** `subject` is an https: or mailto: URL that says who is sending; Apple rejects a token without it. */
async function vapidHeader(endpoint: string, vapid: VapidKeys, subject: string): Promise<string> {
  const aud = new URL(endpoint).origin;
  const now = Math.floor(Date.now() / 1000);
  const cacheKey = `${vapid.publicKey} ${subject} ${aud}`;
  let token = tokens.get(cacheKey);
  if (!token || token.until < now) {
    const part = (v: unknown) => toBase64Url(utf8(JSON.stringify(v)));
    const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud, exp: now + 12 * HOUR, sub: subject })}`;
    const key = await crypto.subtle.importKey('jwk', vapid.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(unsigned));
    token = { value: `${unsigned}.${toBase64Url(signature)}`, until: now + 6 * HOUR };
    tokens.set(cacheKey, token);
  }
  return `vapid t=${token.value}, k=${vapid.publicKey}`;
}

export async function sendPush(to: PushTarget, payload: string, vapid: VapidKeys, subject: string): Promise<PushResult> {
  let response: Response;
  try {
    response = await fetch(to.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidHeader(to.endpoint, vapid, subject),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        // A phone that is off still gets the reminder if it comes back within four hours.
        TTL: String(4 * HOUR),
        Urgency: 'high',
      },
      body: await encryptPayload(payload, to),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    console.error('Push service unreachable', e);
    return 'retry';
  }
  if (response.ok) return 'ok';
  const { status } = response;
  if (status === 404 || status === 410) return 'gone';
  console.error(`Push service answered ${status}: ${(await response.text()).slice(0, 200)}`);
  return status === 429 || status >= 500 ? 'retry' : 'failed';
}
