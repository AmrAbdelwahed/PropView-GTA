import { defineConfig } from 'vite';

export default defineConfig({
  // Supports root deployment (Local / Vercel) and subpath deployment (GitHub Pages via VITE_BASE_PATH)
  base: process.env.VITE_BASE_PATH || '/',
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    cors: true,
  },
});
