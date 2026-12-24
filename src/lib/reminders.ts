/**
 * Reminders: a notification at the time of every open task that has one. A cron trigger runs
 * `sendReminders` each minute (src/worker/index.ts). Takes the database as an argument, because
 * the cron runs outside Next.
 */
import { formatMinutes } from './duration';
import { newVapidKeys, sendPush, type PushResult, type PushTarget, type VapidKeys } from './push';

/** How late a reminder may still go out, when a cron run was skipped or the push service was down. */
const GRACE_MINUTES = 10;

interface Subscription extends PushTarget {
  id: string;
  origin: string;
  created_at: string;
}
interface DueTask {
  id: string;
  title: string;
  date: string;
  time: string;
  estimate: number | null;
  created_at: string;
}

/** "2026-12-24 14:00": the wall-clock minute in a time zone. Sorts as text, like a task's date and time. */
export function wallMinute(at: Date, timeZone: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

const VAPID_KEY = 'push_vapid';

/** The app's push identity. Made on first use and kept in D1, so there is no secret to set up. */
export async function vapidKeys(db: D1Database): Promise<VapidKeys> {
  const read = () => db.prepare('SELECT value FROM settings WHERE key = ?1').bind(VAPID_KEY).first<{ value: string }>();
  let row = await read();
  if (!row) {
    // Two first visits at once: the first insert wins, both read it back.
    await db.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO NOTHING').bind(VAPID_KEY, JSON.stringify(await newVapidKeys())).run();
    row = await read();
  }
  return JSON.parse(row!.value) as VapidKeys;
}

export async function saveSubscription(db: D1Database, s: PushTarget & { origin: string }): Promise<void> {
  await db
    .prepare(
      `INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, origin, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(endpoint) DO UPDATE SET p256dh = ?3, auth = ?4, origin = ?5`,
    )
    .bind(crypto.randomUUID(), s.endpoint, s.p256dh, s.auth, s.origin, new Date().toISOString())
    .run();
}

export async function removeSubscription(db: D1Database, endpoint: string): Promise<void> {
  await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(endpoint).run();
}

/**
 * One JSON for every browser. Safari 18.4+ shows it by itself (Declarative Web Push, `web_push: 8030`),
 * so a reminder arrives even if iOS dropped the service worker; elsewhere public/sw.js shows it.
 */
const message = (title: string, body: string, url: string, tag: string) =>
  JSON.stringify({ web_push: 8030, notification: { title, body, navigate: url, tag, lang: 'en', dir: 'auto' } });

async function push(db: D1Database, to: Subscription, payload: string, vapid: VapidKeys): Promise<PushResult> {
  const result = await sendPush(to, payload, vapid, to.origin.startsWith('https:') ? to.origin : 'https://localhost');
  if (result === 'gone') await removeSubscription(db, to.endpoint);
  return result;
}

/** A notification right now to one device, to check that it works. */
export async function sendTest(db: D1Database, endpoint: string): Promise<PushResult> {
  const to = await db.prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?1').bind(endpoint).first<Subscription>();
  if (!to) return 'gone';
  return push(db, to, message('Reminders work', 'Tasks with a time will show up like this.', `${to.origin}/`, 'test'), await vapidKeys(db));
}

/** Send what is due. Returns how many notifications went out. */
export async function sendReminders(db: D1Database, timeZone: string, now = new Date()): Promise<number> {
  const until = wallMinute(now, timeZone);
  const since = wallMinute(new Date(now.getTime() - GRACE_MINUTES * 60_000), timeZone);
  const { results: tasks } = await db
    .prepare(
      `SELECT id, title, date, time, estimate, created_at FROM tasks
       WHERE done_at IS NULL AND deleted_at IS NULL AND iced_at IS NULL AND time IS NOT NULL
         AND date BETWEEN ?1 AND ?2 AND date || ' ' || time BETWEEN ?3 AND ?4
       ORDER BY date, time`,
    )
    .bind(since.slice(0, 10), until.slice(0, 10), since, until)
    .all<DueTask>();
  if (!tasks.length) return 0;
  const { results: devices } = await db.prepare('SELECT * FROM push_subscriptions').all<Subscription>();
  if (!devices.length) return 0;

  const vapid = await vapidKeys(db);
  const gone = new Set<string>();
  let sent = 0;
  for (const t of tasks) {
    const due = `${t.date} ${t.time}`;
    // Written down after its own time ("log the 14:00 call" at 14:05): nothing to remind of.
    if (wallMinute(new Date(t.created_at), timeZone) > due) continue;
    const body = t.estimate ? `${t.time} · ${formatMinutes(t.estimate)}` : t.time;
    for (const d of devices) {
      if (gone.has(d.id) || wallMinute(new Date(d.created_at), timeZone) > due) continue;
      // Claim first, so overlapping runs can't both send.
      const claim = await db
        .prepare('INSERT INTO reminders_sent (task_id, due, subscription_id, sent_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO NOTHING')
        .bind(t.id, due, d.id, now.toISOString())
        .run();
      if (!claim.meta.changes) continue;
      const result = await push(db, d, message(t.title.slice(0, 200), body, `${d.origin}/task/${t.id}`, `task-${t.id}`), vapid);
      if (result === 'ok') sent++;
      if (result === 'gone') gone.add(d.id);
      // Give the claim back, so the next minute tries again.
      if (result === 'retry') await db.prepare('DELETE FROM reminders_sent WHERE task_id = ?1 AND due = ?2 AND subscription_id = ?3').bind(t.id, due, d.id).run();
    }
  }
  if (sent) await db.prepare('DELETE FROM reminders_sent WHERE sent_at < ?1').bind(new Date(now.getTime() - 30 * 86_400_000).toISOString()).run();
  return sent;
}
