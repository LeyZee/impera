import { defineConfig } from 'vitest/config';

/** They build the extension, and WXT writes `.wxt/` for each build: two at once leave it unreadable. */
const BUILDS = ['src/build.test.ts', 'src/build-hosted.test.ts'];

export default defineConfig({
  // No address built in under test, as in development (wxt.config.ts); a test passes one where it needs it.
  define: { __IMPERA_BUILT_IN_CRM__: JSON.stringify('') },
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['src/**/*.test.ts'], exclude: BUILDS } },
      {
        extends: true,
        test: { name: 'build', include: BUILDS, maxWorkers: 1, sequence: { groupOrder: 1 } },
      },
    ],
  },
});
