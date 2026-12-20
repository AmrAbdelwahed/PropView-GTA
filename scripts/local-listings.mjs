import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Never point integration tests or this dev server at a hosted project.
const win = process.platform === 'win32';
const status = execFileSync(
  win ? 'cmd.exe' : 'npx',
  [...(win ? ['/d', '/c', 'npx'] : []), '-y', 'supabase@3.7.0', 'status', '-o', 'env'],
  {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  },
);
export const local = { url: 'http://127.0.0.1:54321', key: status.match(/^PUBLISHABLE_KEY="([^"]+)"/m)?.[1] };
if (!local.key || !status.includes('API_URL="' + local.url + '"')) throw Error('Start local Supabase first.');
export const config = {
  configFile: false,
  envFile: false,
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(local.url),
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(local.key),
    'import.meta.env.VITE_GOOGLE_MAPS_3D_TILES_KEY': '""',
    'import.meta.env.VITE_GOOGLE_AUTH_ENABLED': '"false"',
  },
};
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createServer } = await import('vite');
  const server = await createServer({
    ...config,
    server: { host: '127.0.0.1', port: 5173, strictPort: true },
  });
  await server.listen();
  server.printUrls();
}
