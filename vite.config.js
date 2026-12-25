import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const local = path => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ mode }) => ({
  // Relative URLs work both on a custom domain and under github.io/<repo>/.
  base: './',
  plugins: [react()],
  // `npm run dev:mock` swaps Supabase for in-memory sample data.
  resolve: mode === 'mock' ? { alias: { '#backend': local('./mock/backend.js') } } : { alias: { '#backend': local('./src/backend/index.js') } },
  // PGlite finds its WebAssembly next to its own files. Only the mock uses it.
  optimizeDeps: mode === 'mock' ? { exclude: ['@electric-sql/pglite'] } : {},
  server: { port: Number(process.env.PORT) || 5500 },
  test: { include: ['src/**/*.test.js', 'supabase/tests/*.test.js'] }
}));
