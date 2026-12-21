/**
 * File: open-next.config.ts
 * Kya Kam Hai (Job): Configures @opennextjs/cloudflare adapter defaults for Squad War Worker builds.
 * Controls Features: Cloudflare Workers OpenNext runtime & incremental/asset caching behavior.
 * Security & Parity: Preserves Vercel Next.js App Router parity while running on Cloudflare workerd.
 * Exports: default OpenNext Cloudflare adapter configuration.
 * Dependencies: @opennextjs/cloudflare.
 * Runtime Scope: Cloudflare Workers OpenNext Adapter | Squad War Platform.
 */

import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig({
  // Using default in-memory / dummy incremental cache until an R2 bucket is enabled on the account.
  // See https://opennext.js.org/cloudflare/caching to attach r2IncrementalCache + NEXT_INC_CACHE_R2_BUCKET.
});
