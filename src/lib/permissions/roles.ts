/**
 * File: src/lib/permissions/roles.ts
 * Kya Kam Hai (Job): Infrastructure library (permissions/roles) shared across middleware, APIs & SSR.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: AdminCapability, isStaffAllowedAdminPath, hasCapability, isAnyAdmin.
 * Dependencies: @/types/database.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { AdminRole } from '@/types/database';

export type AdminCapability =
  | 'view_admin_overview'
  | 'manage_tournaments'
  | 'manage_registrations'
  | 'manage_matches'
  | 'manage_room_credentials'
  | 'manage_results'
  | 'manage_disputes'
  | 'manage_players_moderate'
  | 'manage_roles'
  | 'manage_staff_admins'
  | 'manage_wallet_payouts'
  | 'manage_site_settings'
  | 'manage_announcements'
  | 'manage_media';

const STAFF_ALLOWED_ADMIN_SUBPATHS = [
  '',
  '/tournaments',
  '/registrations',
  '/matches',
  '/results',
  '/disputes',
  '/media',
] as const;

export function isStaffAllowedAdminPath(adminSubPath: string): boolean {
  const normalized = adminSubPath.replace(/\/+$/, '');
  return STAFF_ALLOWED_ADMIN_SUBPATHS.some(
    (allowed) => normalized === allowed || (allowed !== '' && normalized.startsWith(`${allowed}/`))
  );
}

const ROLE_CAPABILITIES: Record<AdminRole, AdminCapability[]> = {
  super_admin: [
    'view_admin_overview',
    'manage_tournaments',
    'manage_registrations',
    'manage_matches',
    'manage_room_credentials',
    'manage_results',
    'manage_disputes',
    'manage_players_moderate',
    'manage_roles',
    'manage_staff_admins',
    'manage_wallet_payouts',
    'manage_site_settings',
    'manage_announcements',
    'manage_media',
  ],
  tournament_manager: [
    'view_admin_overview',
    'manage_tournaments',
    'manage_registrations',
    'manage_matches',
    'manage_room_credentials',
    'manage_results',
    'manage_disputes',
    'manage_announcements',
    'manage_media',
  ],
  staff_admin: [
    'view_admin_overview',
    'manage_tournaments',
    'manage_registrations',
    'manage_matches',
    'manage_room_credentials',
    'manage_results',
    'manage_disputes',
    'manage_media',
  ],
  moderator: [
    'view_admin_overview',
    'manage_disputes',
    'manage_players_moderate',
    'manage_announcements',
  ],
};

export function hasCapability(roles: AdminRole[], capability: AdminCapability): boolean {
  return roles.some((role) => ROLE_CAPABILITIES[role]?.includes(capability));
}

export function isAnyAdmin(roles: AdminRole[]): boolean {
  return roles.length > 0;
}
