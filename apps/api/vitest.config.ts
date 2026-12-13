import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // los tests marcados @slow no corren por defecto (usar SLOW=1)
    exclude: process.env.SLOW ? [] : ['test/**/*.slow.test.ts', 'node_modules/**'],
    globalSetup: ['./test/global-setup.ts'],
    testTimeout: 20_000,
    hookTimeout: 60_000,
    env: { NODE_ENV: 'test' },
  },
});
