import type { ConsentDescription } from '@cloudflare/workers-oauth-provider';

const escape = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const shell = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
  body { max-width: 30rem; margin: 12vh auto; padding: 0 1.25rem; line-height: 1.5; }
  h1 { font-size: 1.25rem; }
  .muted { opacity: .7; font-size: .9rem; }
  .warn { border-left: 3px solid #d97706; padding-left: .75rem; }
  button { font: inherit; padding: .5rem 1rem; border-radius: .5rem; border: 1px solid #8884; cursor: pointer; }
  button[value=approve] { background: #2563eb; color: white; border-color: #2563eb; }
</style></head><body>${body}</body></html>`;

/** "Allow <client> to read and change your tasks?" Every value from the client is escaped. */
export function consentPage(d: ConsentDescription, handle: string, email: string): string {
  const name = escape(d.clientName);
  const origin = d.clientDomain
    ? `Published by <strong>${escape(d.clientDomain)}</strong>.`
    : 'This app registered itself, so its name is not verified.';
  return shell(
    `Connect ${name}`,
    `<h1>Allow ${name} to read and change your tasks?</h1>
<p>${origin} Access goes to <strong>${escape(d.redirectHost)}</strong>.</p>
${d.redirectIsLoopback ? '<p class="warn">This sends access to an app on your computer. Continue only if you just started connecting from it.</p>' : ''}
<p>It can see and edit your tasks, goals and week plans.</p>
<form method="post">
  <input type="hidden" name="handle" value="${escape(handle)}">
  <p><button name="decision" value="approve">Allow</button> <button name="decision" value="deny">Deny</button></p>
</form>
<p class="muted">Signed in as ${escape(email)}.</p>`,
  );
}

export function errorPage(message: string, status = 400): Response {
  return new Response(shell('Could not connect', `<h1>Could not connect</h1><p>${escape(message)}</p>`), {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'" },
  });
}
