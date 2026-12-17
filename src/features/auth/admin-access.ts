import { cache } from 'react';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getFfadminSessionFromCookies } from '@/lib/auth/ffadmin';
import { getServerMfaState } from '@/lib/auth/mfa';
import { hasValidVaultMfaStepupCookie, verifyBase32TotpCode } from '@/lib/auth/totp';
import { hasCapability, type AdminCapability } from '@/lib/permissions/roles';
import type { AdminRole } from '@/types/database';

const SENSITIVE_ADMIN_CAPABILITIES: ReadonlySet<AdminCapability> = new Set([
  'manage_wallet_payouts',
  'manage_staff_admins',
  'manage_roles',
]);

async function resolveAuthorizedAdminContext(
  capability: AdminCapability,
  options?: { inlineTotpCode?: string | null }
) {
  const ffSession = await getFfadminSessionFromCookies();

  if (ffSession.valid) {
    const ffRoles: AdminRole[] =
      ffSession.role === 'staff_admin'
        ? ['staff_admin']
        : ['super_admin', 'tournament_manager', 'moderator'];
    const serviceClient = createServiceRoleSupabaseClient();
    const client = serviceClient ?? (await createServerSupabaseClient());
    if (!hasCapability(ffRoles, capability)) {
      return {
        authorized: false,
        mfaRequired: false,
        enrollRequired: false,
        adminId: null as string | null,
        ffadminUsername: ffSession.username ?? 'Staff',
        ffadminRole: ffSession.role ?? 'super_admin',
        staffId: ffSession.staffId ?? null,
        client: null,
        configured: Boolean(client),
        serviceConfigured: Boolean(serviceClient),
      };
    }

    // Never silently bypass MFA on sensitive token/payout/role actions when Vault TOTP is enabled or enforced
    const isSensitive = SENSITIVE_ADMIN_CAPABILITIES.has(capability);
    const vaultTotpSecret = process.env.FFADMIN_TOTP_SECRET?.trim();
    const enforceVaultMfa = process.env.ADMIN_ENFORCE_VAULT_TOTP === 'true';

    if (isSensitive && (vaultTotpSecret || enforceVaultMfa)) {
      const hasCookie = await hasValidVaultMfaStepupCookie(ffSession.username);
      const inlineOk = verifyBase32TotpCode(vaultTotpSecret, options?.inlineTotpCode);
      if (!hasCookie && !inlineOk) {
        return {
          authorized: false,
          mfaRequired: true,
          enrollRequired: !vaultTotpSecret,
          adminId: null as string | null,
          ffadminUsername: ffSession.username ?? 'Admin',
          ffadminRole: ffSession.role ?? 'super_admin',
          staffId: ffSession.staffId ?? null,
          client: null,
          configured: Boolean(client),
          serviceConfigured: Boolean(serviceClient),
        };
      }
    }

    return {
      authorized: true,
      mfaRequired: false,
      enrollRequired: false,
      adminId: null as string | null,
      ffadminUsername: ffSession.username ?? 'Admin',
      ffadminRole: ffSession.role ?? 'super_admin',
      staffId: ffSession.staffId ?? null,
      client,
      configured: Boolean(client),
      serviceConfigured: Boolean(serviceClient),
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      authorized: false,
      mfaRequired: false,
      enrollRequired: false,
      adminId: null,
      ffadminUsername: null,
      staffId: null as string | null,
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
      staffId: null as string | null,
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
      staffId: null as string | null,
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
      staffId: null as string | null,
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
    staffId: null as string | null,
    client: supabase,
    configured: true,
    serviceConfigured: Boolean(createServiceRoleSupabaseClient()),
  };
}

const getCachedAuthorizedAdminContext = cache(async (capability: AdminCapability) =>
  resolveAuthorizedAdminContext(capability)
);

export async function getAuthorizedAdminContext(
  capability: AdminCapability,
  options?: { inlineTotpCode?: string | null }
) {
  if (options?.inlineTotpCode) {
    return resolveAuthorizedAdminContext(capability, options);
  }
  return getCachedAuthorizedAdminContext(capability);
}
