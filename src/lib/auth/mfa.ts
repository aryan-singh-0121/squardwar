/**
 * File: src/lib/auth/mfa.ts
 * Purpose: Core library utility (auth) providing security, caching, external API, or validation primitives.
 * Exports: MFA_SKIP_COOKIE_NAME, ServerMfaState, getServerMfaState, checkSensitiveOperationAal2.
 * DB tables: user_roles.
 * Security: checkSensitiveOperationAal2.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isAnyAdmin } from '@/lib/permissions/roles';
import type { AdminRole } from '@/types/database';

export const MFA_SKIP_COOKIE_NAME = 'arenax_mfa_prompt_skipped';

interface MfaFactorSummary {
  id: string;
  friendlyName: string;
  status: 'verified' | 'unverified';
  factorType: string;
  createdAt: string;
}

export interface ServerMfaState {
  currentLevel: 'aal1' | 'aal2' | null;
  nextLevel: 'aal1' | 'aal2' | null;
  hasVerifiedTotp: boolean;
  verifiedFactors: MfaFactorSummary[];
  requiresAdminEnrollment: boolean;
  requiresOtpVerification: boolean;
}

export const getServerMfaState = cache(async function getServerMfaState(
  supabase: SupabaseClient,
  isAdminAccount: boolean
): Promise<ServerMfaState> {
  const [{ data: aalData }, { data: factorData }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);

  const allFactors = factorData?.all ?? [];
  const verifiedTotp = (factorData?.totp ?? []).filter((f) => f.status === 'verified');
  const verifiedFactors: MfaFactorSummary[] = verifiedTotp.map((f) => ({
    id: f.id,
    friendlyName: f.friendly_name || 'Google Authenticator',
    status: f.status,
    factorType: f.factor_type,
    createdAt: f.created_at,
  }));

  // Guard: never count unverified factors as enrolled
  const hasVerifiedTotp = verifiedFactors.length > 0 || allFactors.some((f) => f.status === 'verified' && f.factor_type === 'totp');
  const currentLevel: 'aal1' | 'aal2' = aalData?.currentLevel === 'aal2' ? 'aal2' : 'aal1';
  const nextLevel: 'aal1' | 'aal2' = aalData?.nextLevel === 'aal2' ? 'aal2' : currentLevel;

  const requiresAdminEnrollment = isAdminAccount && !hasVerifiedTotp;
  const requiresOtpVerification = hasVerifiedTotp && currentLevel !== 'aal2';

  return {
    currentLevel,
    nextLevel,
    hasVerifiedTotp,
    verifiedFactors,
    requiresAdminEnrollment,
    requiresOtpVerification,
  };
});

export async function checkSensitiveOperationAal2(
  supabase: SupabaseClient,
  userId: string
): Promise<{
  allowed: boolean;
  code?: 'MFA_AAL2_REQUIRED' | 'ADMIN_MFA_ENROLL_REQUIRED';
  message?: string;
}> {
  const [{ data: roleRows }, { data: aalData }] = await Promise.all([
    supabase.from('user_roles').select('role').eq('user_id', userId),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  const roles = (roleRows ?? []).map((r) => r.role as AdminRole);
  const isAdmin = isAnyAdmin(roles);

  const currentLevel: 'aal1' | 'aal2' = aalData?.currentLevel === 'aal2' ? 'aal2' : 'aal1';
  if (currentLevel === 'aal2') {
    return { allowed: true };
  }

  // Fast path: when session AAL claims explicitly show nextLevel === 'aal1', skip remote listFactors() call
  if (aalData?.nextLevel === 'aal1') {
    if (isAdmin) {
      return {
        allowed: false,
        code: 'ADMIN_MFA_ENROLL_REQUIRED',
        message: 'Admin accounts must enroll Google Authenticator before performing sensitive actions.',
      };
    }
    return { allowed: true };
  }

  const state = await getServerMfaState(supabase, isAdmin);

  if (state.requiresAdminEnrollment) {
    return {
      allowed: false,
      code: 'ADMIN_MFA_ENROLL_REQUIRED',
      message: 'Admin accounts must enroll Google Authenticator before performing sensitive actions.',
    };
  }

  if (state.requiresOtpVerification) {
    return {
      allowed: false,
      code: 'MFA_AAL2_REQUIRED',
      message: 'Verify your 6-digit Google Authenticator code (AAL2) to complete this action.',
    };
  }

  return { allowed: true };
}
