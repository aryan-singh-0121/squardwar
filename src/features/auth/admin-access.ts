import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getFfadminSessionFromCookies } from '@/lib/auth/ffadmin';
import { getServerMfaState } from '@/lib/auth/mfa';
import { hasCapability, type AdminCapability } from '@/lib/permissions/roles';
import type { AdminRole } from '@/types/database';

export async function getAuthorizedAdminContext(capability: AdminCapability) {
  const [supabase, ffSession] = await Promise.all([
    createServerSupabaseClient(),
    getFfadminSessionFromCookies(),
  ]);

  if (ffSession.valid) {
    const ffRoles: AdminRole[] =
      ffSession.role === 'staff_admin'
        ? ['staff_admin']
        : ['super_admin', 'tournament_manager', 'moderator'];
    const serviceClient = createServiceRoleSupabaseClient();
    const client = serviceClient ?? supabase;
    if (!hasCapability(ffRoles, capability)) {
      return {
        authorized: false,
        mfaRequired: false,
        enrollRequired: false,
        adminId: null as string | null,
        ffadminUsername: ffSession.username ?? 'Staff',
        ffadminRole: ffSession.role ?? 'super_admin',
        client: null,
        configured: Boolean(client),
        serviceConfigured: Boolean(serviceClient),
      };
    }
    return {
      authorized: true,
      mfaRequired: false,
      enrollRequired: false,
      adminId: null as string | null,
      ffadminUsername: ffSession.username ?? 'Admin',
      ffadminRole: ffSession.role ?? 'super_admin',
      client,
      configured: Boolean(client),
      serviceConfigured: Boolean(serviceClient),
    };
  }

  if (!supabase) {
    return {
      authorized: false,
      mfaRequired: false,
      enrollRequired: false,
      adminId: null,
      ffadminUsername: null,
      client: null,
      configured: false,
      serviceConfigured: false,
    };
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return {
      authorized: false,
      mfaRequired: false,
      enrollRequired: false,
      adminId: null,
      ffadminUsername: null,
      client: null,
      configured: true,
      serviceConfigured: Boolean(createServiceRoleSupabaseClient()),
    };
  }

  const { data: roleRows } = await supabase.from('user_roles').select('role').eq('user_id', auth.user.id);
  const roles = (roleRows ?? []).map((r) => r.role as AdminRole);
  if (!hasCapability(roles, capability)) {
    return {
      authorized: false,
      mfaRequired: false,
      enrollRequired: false,
      adminId: auth.user.id,
      ffadminUsername: null,
      client: null,
      configured: true,
      serviceConfigured: Boolean(createServiceRoleSupabaseClient()),
    };
  }

  // Mandatory AAL2 Google Authenticator check for Supabase-authenticated admin accounts
  const mfa = await getServerMfaState(supabase, true);
  if (mfa.requiresAdminEnrollment || mfa.requiresOtpVerification) {
    return {
      authorized: false,
      mfaRequired: true,
      enrollRequired: mfa.requiresAdminEnrollment,
      adminId: auth.user.id,
      ffadminUsername: null,
      client: null,
      configured: true,
      serviceConfigured: Boolean(createServiceRoleSupabaseClient()),
    };
  }

  return {
    authorized: true,
    mfaRequired: false,
    enrollRequired: false,
    adminId: auth.user.id,
    ffadminUsername: null,
    client: supabase,
    configured: true,
    serviceConfigured: Boolean(createServiceRoleSupabaseClient()),
  };
}
