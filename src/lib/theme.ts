import { cookies } from 'next/headers';

export const THEME_COOKIE = 'theme';
export type Theme = 'light' | 'dark' | 'system';

/** The saved theme. "system" (the default) means no class on <html>, so CSS follows the OS. */
export async function currentTheme(): Promise<Theme> {
  const v = (await cookies()).get(THEME_COOKIE)?.value;
  return v === 'light' || v === 'dark' ? v : 'system';
}
