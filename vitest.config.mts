import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@parity/pricing': fileURLToPath(new URL('./packages/pricing/src/index.ts', import.meta.url)) } },
  test: { env: { DATABASE_URL: 'postgresql://unused', REDIS_URL: 'redis://unused', JWT_SECRET: 'only-for-tests-only-for-tests-only-for-tests' }, include: ['apps/api/test/**/*.test.ts', 'packages/*/test/**/*.test.ts', 'apps/web/src/**/*.test.ts'] },
});
