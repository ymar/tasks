import { cookies } from 'next/headers';
import type { Scope } from './db';

/** The workspace switcher's choice lives in this cookie: a workspace id, or "all". */
export const SCOPE_COOKIE = 'ws';

/** The workspace the pages show right now, or null for all of them. */
export async function currentScope(): Promise<Scope> {
  const v = (await cookies()).get(SCOPE_COOKIE)?.value;
  return v && v !== 'all' ? v : null;
}
