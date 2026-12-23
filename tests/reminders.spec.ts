import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { encryptPayload, fromBase64Url, toBase64Url } from '../src/lib/push';
import { sendReminders, wallMinute } from '../src/lib/reminders';

const TZ = 'Europe/Amsterdam';

/** Just enough of D1 on top of node:sqlite, with every migration applied. */
function memoryDb() {
  const sql = new DatabaseSync(':memory:');
  for (const f of readdirSync('migrations').sort()) sql.exec(readFileSync(`migrations/${f}`, 'utf8'));
  const prepare = (text: string, args: (string | number | null)[] = []) => ({
    bind: (...a: (string | number | null)[]) => prepare(text, a),
    first: async () => sql.prepare(text).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(text).all(...args) }),
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }),
  });
  return { sql, d1: { prepare } as unknown as D1Database };
}

/** The receiving side of RFC 8291, written from the spec: what the phone does. */
async function decrypt(body: Uint8Array<ArrayBuffer>, keys: CryptoKeyPair, auth: Uint8Array<ArrayBuffer>) {
  const enc = (s: string) => new TextEncoder().encode(s);
  const hkdf = async (salt: BufferSource, ikm: BufferSource, info: BufferSource, n: number) =>
    crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8);
  const salt = body.slice(0, 16);
  const sender = body.slice(21, 21 + body[20]);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', sender, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, keys.privateKey, 256);
  const own = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  const ikm = await hkdf(auth, shared, Buffer.concat([enc('WebPush: info\0'), own, sender]), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, enc('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(salt, ikm, enc('Content-Encoding: nonce\0'), 12) }, key, body.slice(21 + body[20])));
  return new TextDecoder().decode(plain.slice(0, plain.lastIndexOf(2)));
}

// A push service that keeps what it gets and answers with `status`.
let server: Server;
let base = '';
let status = 201;
const inbox: { path: string; headers: Record<string, unknown>; body: Buffer }[] = [];
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c)).on('end', () => {
      inbox.push({ path: req.url!, headers: req.headers, body: Buffer.concat(chunks) });
      res.writeHead(status).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => server?.close());
test.beforeEach(() => { inbox.length = 0; status = 201; });

async function setup() {
  const { sql, d1 } = memoryDb();
  const keys = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const p256dh = toBase64Url(await crypto.subtle.exportKey('raw', keys.publicKey));
  const device = (id: string) =>
    sql.prepare('INSERT INTO push_subscriptions VALUES (?, ?, ?, ?, ?, ?)').run(id, `${base}/${id}`, p256dh, toBase64Url(auth), 'https://tasks.example', '2026-01-01T00:00:00Z');
  const task = (id: string, date: string, time: string | null, extra: Record<string, string | number> = {}) => {
    const row = { id, title: `Task ${id}`, date, time, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...extra };
    const cols = Object.keys(row);
    sql.prepare(`INSERT INTO tasks (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...Object.values(row));
  };
  const read = async (i: number) => JSON.parse(await decrypt(new Uint8Array(inbox[i].body), keys, auth));
  return { sql, d1, device, task, read };
}

test('push: matches the RFC 8291 example', async () => {
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const xy = fromBase64Url(pub);
  const alg = { name: 'ECDH', namedCurve: 'P-256' };
  const jwk = { kty: 'EC', crv: 'P-256', x: toBase64Url(xy.slice(1, 33)), y: toBase64Url(xy.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' };
  const body = await encryptPayload(
    'When I grow up, I want to be a watermelon',
    { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    { salt: fromBase64Url('DGv6ra1nlYgDCS1FRnbzlw'), keys: { publicKey: await crypto.subtle.importKey('raw', xy, alg, true, []), privateKey: await crypto.subtle.importKey('jwk', jwk, alg, false, ['deriveBits']) } },
  );
  expect(toBase64Url(body)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('reminders: the right tasks, once, at their local time', async () => {
  const { d1, device, task, read } = await setup();
  device('phone');
  const at = new Date('2026-12-24T13:00:20Z'); // 14:00 in Amsterdam
  task('due', '2026-12-24', '14:00', { estimate: 30 });
  task('later', '2026-12-24', '14:01');
  task('stale', '2026-12-24', '13:30');
  task('untimed', '2026-12-24', null);
  task('other-day', '2026-12-25', '14:00');
  task('done', '2026-12-24', '14:00', { done_at: '2026-12-24T09:00:00Z' });
  task('deleted', '2026-12-24', '14:00', { deleted_at: '2026-12-24T09:00:00Z' });
  task('logged-after', '2026-12-24', '13:55', { created_at: '2026-12-24T12:58:00Z' });

  expect(await sendReminders(d1, TZ, at)).toBe(1);
  expect(await read(0)).toEqual({
    web_push: 8030,
    notification: { title: 'Task due', body: '14:00 · 30m', navigate: 'https://tasks.example/task/due', tag: 'task-due', lang: 'en', dir: 'auto' },
  });
  expect(inbox[0].headers).toMatchObject({ 'content-encoding': 'aes128gcm', ttl: '14400', urgency: 'high' });

  // The VAPID token is signed by the key it names, for this push service.
  const [, t, k] = /^vapid t=(.+), k=(.+)$/.exec(inbox[0].headers.authorization as string)!;
  const [h, c, s] = t.split('.');
  const key = await crypto.subtle.importKey('raw', fromBase64Url(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromBase64Url(s), new TextEncoder().encode(`${h}.${c}`))).toBe(true);
  expect(JSON.parse(Buffer.from(c, 'base64url').toString())).toMatchObject({ aud: base, sub: 'https://tasks.example' });

  // Same minute again: nothing. A minute later: only the next task.
  expect(await sendReminders(d1, TZ, at)).toBe(0);
  expect(await sendReminders(d1, TZ, new Date('2026-12-24T13:01:05Z'))).toBe(1);
  expect((await read(1)).notification.title).toBe('Task later');
});

test('reminders: a moved task pings again, and midnight is not a gap', async () => {
  const { sql, d1, device, task } = await setup();
  device('phone');
  task('a', '2026-12-24', '23:58');
  expect(await sendReminders(d1, TZ, new Date('2026-12-24T23:01:00Z'))).toBe(1); // 00:01 on the 25th
  sql.exec("UPDATE tasks SET date = '2026-12-25', time = '09:00'");
  expect(await sendReminders(d1, TZ, new Date('2026-12-25T08:00:00Z'))).toBe(1);
  expect(wallMinute(new Date('2026-07-01T22:00:00Z'), TZ)).toBe('2026-07-02 00:00');
});

test('reminders: an outage is retried, a device that left is forgotten', async () => {
  const { sql, d1, device, task } = await setup();
  device('phone');
  device('laptop');
  task('a', '2026-12-24', '14:00');
  status = 503;
  expect(await sendReminders(d1, TZ, new Date('2026-12-24T13:00:00Z'))).toBe(0);
  status = 201;
  expect(await sendReminders(d1, TZ, new Date('2026-12-24T13:01:00Z'))).toBe(2);
  expect(inbox.map((m) => m.path)).toEqual(['/phone', '/laptop', '/phone', '/laptop']);

  task('b', '2026-12-24', '15:00');
  status = 410;
  expect(await sendReminders(d1, TZ, new Date('2026-12-24T14:00:00Z'))).toBe(0);
  expect(sql.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get()).toEqual({ n: 0 });
});

test('settings: turn reminders on and off', async ({ page }) => {
  // Headless Chromium has no push service, so the browser's subscription is played.
  await page.addInitScript(() => {
    let sub: object | null = null;
    const make = () => ({
      endpoint: 'https://push.example/device-1',
      toJSON: () => ({ endpoint: 'https://push.example/device-1', keys: { p256dh: 'BCVx', auth: 'BTBZ' } }),
      unsubscribe: async () => { sub = null; return true; },
    });
    PushManager.prototype.getSubscription = async () => sub as PushSubscription | null;
    PushManager.prototype.subscribe = async () => (sub = make()) as PushSubscription;
    let permission: NotificationPermission = 'default';
    Object.defineProperty(Notification, 'permission', { get: () => permission });
    Notification.requestPermission = async () => (permission = 'granted');
  });
  await page.goto('/settings');
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('crossorigin', 'use-credentials');
  const box = page.getByRole('region', { name: 'Reminders' });
  await expect(box).toContainText('Off for this device');
  await box.getByRole('button', { name: 'Turn on' }).click();
  await expect(box).toContainText('On for this device');
  await box.getByRole('button', { name: 'Turn off' }).click();
  await expect(box).toContainText('Off for this device');
});

test('settings: an iPhone in the browser is told to add the app to the Home Screen first', async ({ browser }) => {
  const context = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' });
  const page = await context.newPage();
  await page.goto('/settings');
  await expect(page.getByRole('region', { name: 'Reminders' })).toContainText('Add to Home Screen');
  await context.close();
});
