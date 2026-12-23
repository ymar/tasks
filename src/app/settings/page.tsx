import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { database, listWorkspaces } from '@/lib/db';
import { WORK_END, WORK_START, calendarLinks, describeLink } from '@/lib/calendar';
import { vapidKeys } from '@/lib/reminders';
import { removeCalendar, saveCalendar } from './actions';
import { Reminders } from './reminders';

export const dynamic = 'force-dynamic';

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ws?: string; error?: string; saved?: string }> }) {
  const { ws, error, saved } = await searchParams;
  const [workspaces, links, vapid] = await Promise.all([listWorkspaces(), calendarLinks(), database().then(vapidKeys)]);
  const byWs = new Map(links.map((l) => [l.workspace_id, l.url]));

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Settings</h1>

      <section aria-labelledby="reminders" className="mt-8">
        <h2 id="reminders" className="text-lg font-semibold">Reminders</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Get a notification when a task&apos;s time comes, from every workspace. Tasks without a time stay quiet. Turn it on once on each device that should get them.
        </p>
        <Reminders publicKey={vapid.publicKey} />
      </section>

      <section aria-labelledby="calendars" className="mt-10">
        <h2 id="calendars" className="text-lg font-semibold">Calendars</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Link a published calendar to each workspace. Meetings between {hhmm(WORK_START)} and {hhmm(WORK_END)} come off a day&apos;s hours on the week board and Next 7 days, and today&apos;s show on Today. Read only: nothing is written back.
        </p>
        <details className="mt-2 text-sm text-muted-foreground">
          <summary className="cursor-pointer">Where to find the link in Outlook</summary>
          <p className="mt-1.5">
            Outlook on the web: Settings, Calendar, Shared calendars, Publish a calendar. Pick the calendar, choose &ldquo;Can view titles and locations&rdquo; (or &ldquo;Can view when I&apos;m busy&rdquo; if you only want the time blocked), Publish, and copy the ICS link. Treat that link like a password: anyone with it can read the calendar.
          </p>
        </details>

        <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {workspaces.map((w) => {
            const url = byWs.get(w.id);
            return (
              <li key={w.id} className="px-3.5 py-3" aria-label={`${w.name} calendar`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">{w.name}</span>
                  {url ? (
                    <form action={removeCalendar} className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground" title="The rest of the link is hidden">{describeLink(url)}</span>
                      <input type="hidden" name="workspace_id" value={w.id} />
                      <Button type="submit" variant="ghost" size="xs">Remove</Button>
                    </form>
                  ) : <span className="text-xs text-muted-foreground">No calendar</span>}
                </div>
                <form action={saveCalendar} className="mt-2 flex gap-2">
                  <input type="hidden" name="workspace_id" value={w.id} />
                  <Input name="url" type="password" required autoComplete="off" spellCheck={false} aria-label={`${w.name} calendar link`}
                    placeholder={url ? 'Paste a new link to replace it' : 'https://outlook.office365.com/owa/calendar/…/calendar.ics'} className="h-8 min-w-0 flex-1" />
                  <Button type="submit" size="sm" variant="outline">{url ? 'Replace' : 'Link'}</Button>
                </form>
                {ws === w.id && error && <p role="alert" className="mt-1.5 text-xs text-destructive">{error}</p>}
                {ws === w.id && saved !== undefined && <p role="status" className="mt-1.5 text-xs text-muted-foreground">Linked. The calendar has {Number(saved) === 1 ? '1 event' : `${Number(saved) || 0} events`}.</p>}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
