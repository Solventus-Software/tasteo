import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

/**
 * Two test projects:
 *
 * - `unit`: the existing jsdom suite for React components, hooks and pure
 *   helpers (`**\/*.test.ts(x)` outside the backend harness).
 * - `convex`: backend tests that execute real Convex functions against the real
 *   schema through `convex-test` in the edge runtime. Files live under
 *   `test/convex/**\/*.test.ts` and `convex/**\/*.convex.test.ts`.
 *
 * Run one project with `pnpm vitest --project convex`.
 */
const sharedExclude = [
  'node_modules/',
  'dist/',
  '.next/',
];

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
    },
  },
  test: {
    globals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'test/',
        '**/*.config.{ts,js}',
        '**/types.ts',
        '**/*.d.ts',
        '.next/',
        'dist/',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'jsdom',
          setupFiles: ['./test/setup.ts'],
          include: ['**/*.test.{ts,tsx}'],
          exclude: [...sharedExclude, 'test/convex/**', '**/*.convex.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'convex',
          environment: 'edge-runtime',
          setupFiles: ['./test/convex/setup.ts'],
          include: ['test/convex/**/*.test.ts', 'convex/**/*.convex.test.ts'],
          exclude: sharedExclude,
          server: { deps: { inline: ['convex-test'] } },
        },
      },
    ],
  },
});
