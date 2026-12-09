import { createClient } from '@supabase/supabase-js';
import { getSupabaseServiceConfig } from './env';

/**
 * Server-only privileged client. NEVER import in client components.
 */
export function createServiceRoleSupabaseClient() {
  const { url, serviceRoleKey, configured } = getSupabaseServiceConfig();
  if (!configured) {
    return null;
  }
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
