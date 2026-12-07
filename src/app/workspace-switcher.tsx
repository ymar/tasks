'use client';

import { useRef } from 'react';
import { setWorkspace } from './actions';

export type SidebarWorkspace = { id: string; name: string };

/** Personal, Work or All. Picking one saves it in a cookie and re-renders every page for it. */
export function WorkspaceSwitcher({ workspaces, current }: { workspaces: SidebarWorkspace[]; current: string }) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={setWorkspace}>
      <label htmlFor="workspace" className="sr-only">Show workspace</label>
      <select id="workspace" name="workspace" defaultValue={current} key={current}
        onChange={() => form.current?.requestSubmit()}
        className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm font-medium">
        <option value="all">All workspaces</option>
        {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </select>
      <noscript><button type="submit" className="mt-1 text-xs underline">Switch</button></noscript>
    </form>
  );
}
