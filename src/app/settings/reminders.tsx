'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { canPush, refresh, turnOff, turnOn, worker } from '@/lib/push-client';
import { testDevice } from './reminder-actions';

type State = 'checking' | 'install' | 'unsupported' | 'denied' | 'off' | 'on';

/** iPhones and iPads (which call themselves Macs) only get push in an app on the Home Screen. */
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const TEST_RESULT = {
  ok: 'Sent. It should show up within a few seconds.',
  retry: 'The notification service did not answer. Try again in a minute.',
  failed: 'The notification service refused it. Turn reminders off and on again.',
  gone: 'This device is no longer signed up. Turn reminders on again.',
};

export function Reminders({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>('checking');
  const [note, setNote] = useState('');
  const [pending, start] = useTransition();
  const reg = useRef<ServiceWorkerRegistration | null>(null);
  const sub = useRef<PushSubscription | null>(null);

  useEffect(() => {
    (async () => {
      if (isIos() && !isInstalled()) return setState('install');
      if (!canPush()) return setState('unsupported');
      if (Notification.permission === 'denied') return setState('denied');
      // Ready before the tap, so nothing slow sits between the tap and the permission question.
      reg.current = await worker();
      sub.current = await refresh();
      setState(sub.current ? 'on' : 'off');
    })().catch((e) => {
      console.error(e);
      setState('off');
      setNote('Could not check this device. Reload the page to try again.');
    });
  }, []);

  const run = (work: () => Promise<void>) =>
    start(async () => {
      setNote('');
      try {
        await work();
      } catch (e) {
        console.error(e);
        setNote('That did not work. Reload the page and try again.');
      }
    });

  const enable = () =>
    run(async () => {
      sub.current = await turnOn(reg.current ?? (await worker()), publicKey);
      setState(sub.current ? 'on' : Notification.permission === 'denied' ? 'denied' : 'off');
    });
  const disable = () =>
    run(async () => {
      if (sub.current) await turnOff(sub.current);
      sub.current = null;
      setState('off');
    });
  const test = () =>
    run(async () => {
      const result = await testDevice(sub.current!.endpoint);
      setNote(TEST_RESULT[result]);
      if (result === 'gone') {
        await turnOff(sub.current!);
        sub.current = null;
        setState('off');
      }
    });

  return (
    <div className="mt-4 rounded-xl border border-border bg-card px-3.5 py-3 text-sm">
      {state === 'install' && (
        <>
          <p className="font-medium">First put Tasks on your Home Screen</p>
          <p className="mt-1 text-muted-foreground">iPhones and iPads only allow notifications from there.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Open this page in Safari, tap Share, then Add to Home Screen. Leave &ldquo;Open as Web App&rdquo; on if you see it.</li>
            <li>Open Tasks from its new icon and sign in once more.</li>
            <li>Come back to Settings there and turn reminders on.</li>
          </ol>
        </>
      )}
      {state === 'unsupported' && <p className="text-muted-foreground">This browser can&apos;t show notifications.</p>}
      {state === 'denied' && <p className="text-muted-foreground">Notifications for Tasks are blocked on this device. Allow them in its notification settings, then reload this page.</p>}
      {(state === 'checking' || state === 'off' || state === 'on') && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">{state === 'checking' ? 'Checking this device…' : state === 'on' ? 'On for this device' : 'Off for this device'}</span>
          {state === 'off' && <Button size="sm" disabled={pending} onClick={enable}>Turn on</Button>}
          {state === 'on' && (
            <span className="flex gap-2">
              <Button size="sm" variant="outline" disabled={pending} onClick={test}>Send a test</Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={disable}>Turn off</Button>
            </span>
          )}
        </div>
      )}
      {note && <p role="status" className="mt-2 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}
