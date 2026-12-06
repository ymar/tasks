import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// `npm run build` is the OpenNext build (so Cloudflare's default build command works),
// and OpenNext runs the plain Next build itself. Without this it would call `npm run build` again.
export default { ...defineCloudflareConfig({}), buildCommand: 'next build' };
