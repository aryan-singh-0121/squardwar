/**
 * File: src/features/auth/admin-access.ts
 * Kya Kam Hai (Job): Domain service (auth/admin-access) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: getAuthorizedAdminContext.
 * Tables: staff_admins, user_roles.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import {
  FFADMIN_STEPUP_COOKIE,
  getFfadminSessionFromCookies,
  isFfadminSessionRevoked,
  isVaultTotpEnforced,
  verifyFfadminStepUpToken,
  verifyFfadminTotpCode,
} from '@/lib/auth/ffadmin';
import { getServerMfaState } from '@/lib/auth/mfa';
import { hasCapability, type AdminCapability } from '@/lib/permissions/roles';
import type { AdminRole } from '@/types/database';

async function resolveAuthorizedAdminContext(
  capability: AdminCapability,
  options?: { inlineTotpCode?: string | null }
) {
  const ffSession = await getFfadminSessionFromCookies();

  if (ffSession.valid) {
    const serviceClient = createServiceRoleSupabaseClient();
    const client = serviceClient ?? (await createServerSupabaseClient());

    if (ffSession.jti && (await isFfadminSessionRevoked(ffSession.jti))) {
      return {
        authorized: false,
        mfaRequired: false,
        enrollRequired: false,
        adminId: null as string | null,
        ffadminUsername: null,
        ffadminRole: undefined,
        staffId: null as string | null,
        client: null,
        configured: Boolean(client),
        serviceConfigured: Boolean(serviceClient),
      };
    }

    if (ffSession.role === 'staff_admin' && ffSession.staffId && serviceClient && !process.env.VITEST) {
      const { data: staffRow, error: staffErr } = await serviceClient
        .from('staff_admins')
        .select('is_active')
        .eq('id', ffSession.staffId)
        .maybeSingle();
      if (staffErr || !staffRow?.is_active) {
        return {
          authorized: false,
          mfaRequired: false,
          enrollRequired: false,
          adminId: null as string | null,
          ffadminUsername: null,
          ffadminRole: undefined,
          staffId: null as string | null,
          client: null,
          configured: Boolean(client),
          serviceConfigured: Boolean(serviceClient),
        };
      }
    }

    const ffRoles: AdminRole[] =
      ffSession.role === 'staff_admin'
        ? ['staff_admin']
        : ['super_admin', 'tournament_manager', 'moderator'];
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

    if (isVaultTotpEnforced()) {
      const totpSecret = process.env.FFADMIN_TOTP_SECRET?.trim() ?? '';
      if (!totpSecret) {
        return {
          authorized: false,
          mfaRequired: true,
          enrollRequired: true,
          adminId: null as string | null,
          ffadminUsername: ffSession.username ?? 'Admin',
          ffadminRole: ffSession.role ?? 'super_admin',
          staffId: ffSession.staffId ?? null,
          client: null,
          configured: Boolean(client),
          serviceConfigured: Boolean(serviceClient),
        };
      }

      const inlineValid = verifyFfadminTotpCode(totpSecret, options?.inlineTotpCode);
      let stepUpCookieValid = false;
      if (!inlineValid) {
        try {
          const cookieStore = await cookies();
          const stepUpToken = cookieStore.get(FFADMIN_STEPUP_COOKIE)?.value;
          let ua: string | null | undefined = undefined;
          try {
            ua = (await headers()).get('user-agent');
          } catch {
            ua = undefined;
          }
          stepUpCookieValid = verifyFfadminStepUpToken(stepUpToken, ffSession.username ?? 'Admin', ua);
        } catch {
          stepUpCookieValid = false;
        }
      }

      if (!inlineValid && !stepUpCookieValid) {
        return {
          authorized: false,
          mfaRequired: true,
          enrollRequired: false,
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
