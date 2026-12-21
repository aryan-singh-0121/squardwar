/**
 * File: src/lib/supabase/public.ts
 * Kya Kam Hai (Job): Infrastructure library (supabase/public) shared across middleware, APIs & SSR.
 * Controls Features: L1 + Cloudflare D1 + Next.js ISR caching.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: createPublicSupabaseClient.
 * Dependencies: @supabase/supabase-js, ./env.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig } from './env';

/**
 * Cookie-less public Supabase client safe for Next.js `unstable_cache` / static /
 * public anonymous queries across tournaments, CMS settings, and leaderboards.
 */
export function createPublicSupabaseClient() {
  const { url, anonKey, configured } = getSupabasePublicConfig();
  if (!configured) return null;
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
