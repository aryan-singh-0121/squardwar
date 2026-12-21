/**
 * File: eslint.config.mjs
 * Kya Kam Hai (Job): Framework/tooling config (eslint.config.mjs) controlling build, lint, or test setup.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: default.
 * Dependencies: eslint/config, eslint-config-next/core-web-vitals, eslint-config-next/typescript.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
    ".open-next/**",
    ".wrangler/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "cloudflare-env.d.ts",
    "workers/squadwar-edge/.wrangler/**",
    "workers/squadwar-edge/worker-configuration.d.ts",
  ]),
]);

export default eslintConfig;
