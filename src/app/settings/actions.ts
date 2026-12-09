'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { listWorkspaces } from '@/lib/db';
import { fetchCalendar, normalizeLink, setCalendarLink } from '@/lib/calendar';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

async function workspace(form: FormData): Promise<string> {
  const id = text(form, 'workspace_id');
  if (!(await listWorkspaces()).some((w) => w.id === id)) redirect('/settings');
  return id;
}

/** Link a published calendar to a workspace. Downloads it once first, so a bad link is caught here. */
export async function saveCalendar(form: FormData) {
  const ws = await workspace(form);
  const url = normalizeLink(text(form, 'url'));
  const fail = (why: string) => redirect(`/settings?ws=${encodeURIComponent(ws)}&error=${encodeURIComponent(why)}`);
  if (!url) fail('That is not an https link to a calendar (.ics).');
  let events = 0;
  try {
    events = (await fetchCalendar(url!, true)).events.length;
  } catch (e) {
    fail(e instanceof Error && e.name !== 'TimeoutError' ? e.message : 'The calendar did not answer in time.');
  }
  await setCalendarLink(ws, url);
  revalidatePath('/', 'layout');
  redirect(`/settings?ws=${encodeURIComponent(ws)}&saved=${events}`);
}

export async function removeCalendar(form: FormData) {
  const ws = await workspace(form);
  await setCalendarLink(ws, null);
  revalidatePath('/', 'layout');
  redirect('/settings');
}
