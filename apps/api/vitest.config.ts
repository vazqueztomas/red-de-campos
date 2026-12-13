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
    // El import() dinámico de autoload tiene que pasar por Vite (no por el loader nativo de Node,
    // que no resuelve imports sin extensión y duplicaría módulos como AppError).
    server: { deps: { inline: [/@fastify\/autoload/] } },
  },
});
