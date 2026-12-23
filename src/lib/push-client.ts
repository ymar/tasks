/** The browser's side of reminders: the service worker and this device's push subscription. */
import { forgetDevice, pushKey, saveDevice } from '@/app/settings/reminder-actions';

/** Set while reminders are on here, so a subscription the browser dropped can be renewed. */
const FLAG = 'reminders-on';

export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function worker(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

async function subscribe(reg: ServiceWorkerRegistration, key: string): Promise<PushSubscription> {
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await saveDevice(sub.toJSON());
  localStorage.setItem(FLAG, '1');
  return sub;
}

/** Turn on. Call straight from a tap: iOS only shows its permission question then. */
export async function turnOn(reg: ServiceWorkerRegistration, key: string): Promise<PushSubscription | null> {
  if ((await Notification.requestPermission()) !== 'granted') return null;
  return subscribe(reg, key);
}

export async function turnOff(sub: PushSubscription): Promise<void> {
  // The server first: if that fails, reminders are still on and the button still says so.
  await forgetDevice(sub.endpoint);
  localStorage.removeItem(FLAG);
  await sub.unsubscribe();
}

/** This device's subscription, saved again on the server and renewed if the browser lost it. */
export async function refresh(): Promise<PushSubscription | null> {
  if (Notification.permission !== 'granted' || !localStorage.getItem(FLAG)) return null;
  const reg = await worker();
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return subscribe(reg, await pushKey());
  await saveDevice(sub.toJSON());
  return sub;
}
