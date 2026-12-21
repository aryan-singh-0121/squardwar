/**
 * File: src/lib/supabase/client.ts
 * Kya Kam Hai (Job): Infrastructure library (supabase/client) shared across middleware, APIs & SSR.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: createBrowserSupabaseClient.
 * Dependencies: @supabase/ssr, ./env.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createBrowserClient } from '@supabase/ssr';
import { getSupabasePublicConfig } from './env';

export function createBrowserSupabaseClient() {
  const { url, anonKey, configured } = getSupabasePublicConfig();
  if (!configured) {
    throw new Error('Supabase environment variables are not configured. Check .env.local.');
  }
  return createBrowserClient(url, anonKey);
}
