import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@parity/pricing': fileURLToPath(new URL('./packages/pricing/src/index.ts', import.meta.url)) } },
  test: { include: ['packages/*/test/**/*.test.ts', 'apps/web/src/**/*.test.ts'] },
});
