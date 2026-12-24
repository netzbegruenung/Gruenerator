import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Resolve @gruenerator/contracts (dev-only, for the schema guard test) to its TS sources.
    conditions: ['development'],
  },
  test: {
    include: ['**/*.vitest.ts'],
    environment: 'node',
    ...(process.env['CI'] ? {} : { maxWorkers: 2 }),
  },
});
