'use server';

import { headers } from 'next/headers';
import { database } from '@/lib/db';
import { removeSubscription, saveSubscription, sendTest, vapidKeys } from '@/lib/reminders';
import type { PushResult } from '@/lib/push';

/** The public half of the app's push keys, which a browser needs to subscribe. */
export async function pushKey(): Promise<string> {
  return (await vapidKeys(await database())).publicKey;
}

/** Remember this device. Called when reminders are turned on, and again on later visits. */
export async function saveDevice(sub: PushSubscriptionJSON): Promise<void> {
  const { endpoint, keys } = sub;
  if (!endpoint || !URL.canParse(endpoint) || new URL(endpoint).protocol !== 'https:' || !keys?.p256dh || !keys.auth) throw new Error('Not a push subscription.');
  // Always sent with a server action; it is also what Next checks the action's host against.
  const origin = (await headers()).get('origin');
  if (!origin) throw new Error('No origin.');
  await saveSubscription(await database(), { endpoint, p256dh: keys.p256dh, auth: keys.auth, origin });
}

export async function forgetDevice(endpoint: string): Promise<void> {
  await removeSubscription(await database(), endpoint);
}

export async function testDevice(endpoint: string): Promise<PushResult> {
  return sendTest(await database(), endpoint);
}
