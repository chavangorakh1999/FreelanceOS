import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Like the app (next.config.ts), tests read the shared package from source, never a possibly stale dist/.
export default defineConfig({
  resolve: { alias: { '@freelanceos/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)) } },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
