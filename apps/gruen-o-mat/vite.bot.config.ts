import path from 'node:path';

import { defineConfig, mergeConfig, type ConfigEnv } from 'vite';

import baseConfig from './vite.config';

/**
 * The Chatbot page on grsites (`/bot/<slug>`, `<Website>/chat`): the Grün-O-Mat's chat as one
 * script and one stylesheet. The API serves this directory under `/_site/bot/` and finds the
 * hashed file names in `.vite/manifest.json` (`apps/api/routes/sites/public/siteAssets.ts`).
 */
export default defineConfig((env: ConfigEnv) =>
  mergeConfig(typeof baseConfig === 'function' ? baseConfig(env) : baseConfig, {
    base: '/_site/bot/',
    build: {
      outDir: 'dist/bot',
      assetsDir: '',
      manifest: true,
      rollupOptions: {
        input: path.resolve(__dirname, 'src/bot/main.tsx'),
      },
    },
  })
);
