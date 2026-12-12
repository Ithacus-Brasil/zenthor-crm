import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  bundle: true,
  external: ['@sentry/node', '@whiskeysockets/baileys', 'pg', 'pino', 'zod'],
  noExternal: [/^@zenthor\//],
});
