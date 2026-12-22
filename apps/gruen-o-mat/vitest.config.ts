import path from 'node:path';

import babel from '@rolldown/plugin-babel';
import { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// As in packages/chat: react stays one copy (react-query and the radix umbrella would otherwise
// bring a nested one and break hooks). Workspace packages resolve to their sources exactly as in
// vite.config.ts, whose aliases also reach `@gruenerator/chat/runtime/...`.
const here = import.meta.dirname;
const reactRoot = path.resolve(here, '../../node_modules');
const source = (pkg: string) => path.resolve(here, `../../packages/${pkg}/src`);

export default defineConfig({
  resolve: {
    conditions: ['development'],
    dedupe: ['react', 'react-dom'],
    alias: {
      '@gruenerator/chat': source('chat'),
      '@gruenerator/shared': source('shared'),
      '@gruenerator/core': source('core'),
      '@gruenerator/query': source('query'),
      '@gruenerator/contracts': source('contracts'),
      react: path.resolve(reactRoot, 'react'),
      'react-dom': path.resolve(reactRoot, 'react-dom'),
    },
  },
  test: {
    ...(process.env.CI ? {} : { maxWorkers: 2 }),
    projects: [
      { test: { name: 'node', include: ['src/**/*.vitest.ts'], environment: 'node' } },
      {
        // The same React Compiler preset the build runs (vite.config.ts, inherited by the bot build).
        plugins: [babel({ presets: [reactCompilerPreset()] })],
        test: {
          name: 'dom',
          include: ['src/**/*.vitest.tsx'],
          environment: 'jsdom',
          setupFiles: ['./vitest.setup.ts'],
          server: {
            deps: { inline: ['@tanstack/react-query', /radix-ui/, '@gruenerator/ui'] },
          },
        },
      },
    ],
  },
});
