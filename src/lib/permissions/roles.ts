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
  | 'manage_site_settings'
  | 'manage_announcements'
  | 'manage_media';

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
