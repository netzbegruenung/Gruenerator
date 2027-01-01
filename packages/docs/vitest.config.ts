import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Resolve workspace packages to their TS sources.
    conditions: ['development'],
  },
  test: {
    include: ['**/*.vitest.ts', '**/*.vitest.tsx'],
    environment: 'node',
    ...(process.env['CI'] ? {} : { maxWorkers: 2 }),
  },
});
