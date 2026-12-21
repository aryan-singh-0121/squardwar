/**
 * File: eslint.config.mjs
 * Purpose: Tooling & framework configuration file (eslint.config.mjs) controlling build/test/lint behavior.
 * Exports: default export.
 * Imports: eslint/config, eslint-config-next/core-web-vitals, eslint-config-next/typescript.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Loaded automatically by Next.js, Vitest, Playwright, or ESLint CLI.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "workers/squadwar-edge/.wrangler/**",
    "workers/squadwar-edge/worker-configuration.d.ts",
  ]),
]);

export default eslintConfig;
