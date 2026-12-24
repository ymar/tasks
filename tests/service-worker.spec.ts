import { test, expect } from '@playwright/test';

// The headless shell Playwright uses by default can't show notifications; full Chromium can.
test.use({ channel: 'chromium' });

test('service worker: shows the reminder it is sent', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await page.goto('/settings');
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
  const cdp = await context.newCDPSession(page);
  const registrationId = new Promise<string>((resolve) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && resolve(registrations[0].registrationId)));
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: new URL(page.url()).origin,
    registrationId: await registrationId,
    data: JSON.stringify({ web_push: 8030, notification: { title: 'Call the bank', body: '14:00', navigate: 'http://localhost:3100/', tag: 'task-1' } }),
  });
  await expect.poll(() => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body, n.data.url]))).toEqual([['Call the bank', '14:00', 'http://localhost:3100/']]);
});
