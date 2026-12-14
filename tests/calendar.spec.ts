import { test, expect } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// A published calendar served locally, like Outlook's ICS link: a Windows time zone with its
// VTIMEZONE, a daily recurring stand-up with one day skipped, and a one-off meeting.
const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');
const amsterdamToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date());

function ics(wednesday: string, today: string) {
  const w = wednesday.replace(/-/g, '');
  const t = today.replace(/-/g, '');
  const start = ymd(new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86_400_000));
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:Microsoft Exchange Server 2010', 'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE', 'TZID:W. Europe Standard Time',
    'BEGIN:STANDARD', 'DTSTART:16010101T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:16010101T020000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3', 'END:DAYLIGHT',
    'END:VTIMEZONE',
    'BEGIN:VEVENT', 'UID:standup', 'SUMMARY:Team stand-up', `DTSTART;TZID=W. Europe Standard Time:${start}T091500`, `DTEND;TZID=W. Europe Standard Time:${start}T093000`,
    'RRULE:FREQ=DAILY;INTERVAL=1', 'X-MICROSOFT-CDO-BUSYSTATUS:BUSY', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:review', 'SUMMARY:Pipeline review', `DTSTART;TZID=W. Europe Standard Time:${w}T100000`, `DTEND;TZID=W. Europe Standard Time:${w}T113000`,
    'X-MICROSOFT-CDO-BUSYSTATUS:BUSY', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:lunch', 'SUMMARY:Lunch walk', `DTSTART;TZID=W. Europe Standard Time:${t}T123000`, `DTEND;TZID=W. Europe Standard Time:${t}T130000`,
    'TRANSP:TRANSPARENT', 'X-MICROSOFT-CDO-BUSYSTATUS:FREE', 'END:VEVENT',
    'END:VCALENDAR', '',
  ].join('\r\n');
}

let server: Server;
let url = '';
test.beforeAll(async () => {
  const today = amsterdamToday();
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const wednesday = new Date(Date.parse(`${today}T00:00:00Z`) + (2 - dow) * 86_400_000).toISOString().slice(0, 10);
  const body = ics(wednesday, today);
  server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/calendar' }); res.end(body); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/owa/calendar/abc/calendar.ics`;
});
test.afterAll(() => server?.close());

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

test('calendar: link a published calendar, see meetings on Today and take them off the week', async ({ page }) => {
  await page.goto('/settings');
  const work = page.getByRole('listitem', { name: 'Work calendar' });
  await work.getByLabel('Work calendar link').fill('not a link');
  await work.getByRole('button', { name: 'Link' }).click();
  await expect(work.getByRole('alert')).toContainText('not an https link');

  await work.getByLabel('Work calendar link').fill(url);
  await work.getByRole('button', { name: 'Link' }).click();
  await expect(page.getByRole('listitem', { name: 'Work calendar' }).getByRole('status')).toContainText('3 events');
  await expect(page.getByRole('listitem', { name: 'Work calendar' })).toContainText('127.0.0.1/…/calendar.ics');

  try {
    // Today: the stand-up from the recurring series, and the free lunch walk.
    await page.goto('/?view=today');
    const agenda = page.getByRole('region', { name: 'Calendar' });
    await expect(agenda).toContainText('09:15–09:30');
    await expect(agenda).toContainText('Team stand-up');
    await expect(agenda).toContainText('Lunch walk');

    // Week board: Wednesday has the stand-up and the review, 1h45 busy, taken off the day's hours.
    await page.goto('/week');
    const wed = page.getByRole('region', { name: 'Wednesday' });
    await expect(wed.locator('summary')).toHaveText(/\d events · 1h45 busy/);
    await expect(wed.locator('header [title*="minus 1h45 of meetings"]')).toBeVisible();
    await wed.locator('summary').click();
    await expect(wed.getByRole('list', { name: 'Calendar' })).toContainText('10:00–11:30');
    await expect(wed.getByRole('list', { name: 'Calendar' })).toContainText('Pipeline review');
  } finally {
    await page.goto('/settings');
    await page.getByRole('listitem', { name: 'Work calendar' }).getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('listitem', { name: 'Work calendar' })).toContainText('No calendar');
  }
});
