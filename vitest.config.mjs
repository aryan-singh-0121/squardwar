/**
 * File: vitest.config.mjs
 * Purpose: Tooling & framework configuration file (vitest.config.mjs) controlling build/test/lint behavior.
 * Exports: default export.
 * Imports: vitest/config, node:path, node:url.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Loaded automatically by Next.js, Vitest, Playwright, or ESLint CLI.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
