/**
 * File: vitest.config.mjs
 * Kya Kam Hai (Job): Framework/tooling config (vitest.config.mjs) controlling build, lint, or test setup.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: default.
 * Dependencies: vitest/config, node:path, node:url.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
