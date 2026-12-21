/**
 * File: src/app/[locale]/admin/players/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/players.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Player freeze, account pause & withdrawal pause toggles.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminPlayersPage.
 * Tables: profiles, user_roles, token_wallets, result_disputes.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAuthSessionContext } from '@/features/auth/session';
import { getAllUserAdminControls, resolveUniqueCodesForUsers, type UserAdminControlState } from '@/features/admin/user-controls';
import { AdminPlayerManager } from '@/components/admin/player-manager';

export const dynamic = 'force-dynamic';

export default async function AdminPlayersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, session, serverClient] = await Promise.all([
    params,
    getAuthSessionContext(),
    createServerSupabaseClient(),
  ]);
  if (!session.roles.includes('super_admin')) {
    redirect(`/${locale}/admin?restricted=staff`);
  }
  const serviceClient = createServiceRoleSupabaseClient();
  const db = serviceClient ?? serverClient;

  const [{ data: profileRows }, { data: roleRows }, controlsMap, authUsersList] = db
    ? await Promise.all([
        db.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
        db.from('user_roles').select('user_id, role'),
        getAllUserAdminControls(db),
        serviceClient
          ? serviceClient.auth.admin.listUsers({ page: 1, perPage: 200 }).catch(() => null)
          : Promise.resolve(null),
      ])
    : [
        { data: [] },
        { data: [] },
        {} as Record<string, UserAdminControlState>,
        null,
      ];

  const rolesByUser = new Map<string, Array<{ role: string }>>();
  for (const r of roleRows ?? []) {
    const uid = String(r.user_id);
    const list = rolesByUser.get(uid) ?? [];
    list.push({ role: String(r.role) });
    rolesByUser.set(uid, list);
  }

  const profiles = profileRows ?? [];
  const playerIds = profiles.map((p) => String(p.id)).filter(Boolean);

  const [{ data: walletRows }, { data: disputeRows }] =
    db && playerIds.length > 0
      ? await Promise.all([
          db.from('token_wallets').select('user_id, balance, ar_balance, total_earned, total_withdrawn').in('user_id', playerIds),
          db.from('result_disputes').select('submitted_by, status').in('submitted_by', playerIds),
        ])
      : [{ data: [] }, { data: [] }];
  const codeMap = resolveUniqueCodesForUsers(
    profiles.map((p) => String(p.id)),
    controlsMap
  );

  const walletByUser = new Map(
    (walletRows ?? []).map((w) => [String(w.user_id), w])
  );
  const disputesCountByUser = new Map<string, number>();
  for (const d of disputeRows ?? []) {
    const uid = String(d.submitted_by);
    disputesCountByUser.set(uid, (disputesCountByUser.get(uid) ?? 0) + 1);
  }
  const authByUser = new Map<string, { email?: string; phone?: string }>(
    (authUsersList?.data?.users ?? []).map((u) => [u.id, { email: u.email, phone: u.phone }])
  );

  const enrichedPlayers = profiles.map((p) => {
    const id = String(p.id);
    const w = walletByUser.get(id);
    const ctrl = controlsMap[id];
    const authMeta = authByUser.get(id);
    return {
      ...p,
      user_roles: rolesByUser.get(id) ?? [],
      user_code: codeMap[id] ?? ctrl?.user_code ?? '000000',
      email: authMeta?.email ?? null,
      phone: authMeta?.phone ?? null,
      is_paused: Boolean(ctrl?.is_paused),
      withdraw_paused: Boolean(ctrl?.withdraw_paused),
      is_frozen: Boolean(ctrl?.is_frozen),
      freeze_reason: ctrl?.freeze_reason ?? null,
      admin_notes_count: ctrl?.admin_notes?.length ?? 0,
      balance: Number(w?.balance ?? 0),
      ar_balance: Number(w?.ar_balance ?? 0),
      dispute_count: disputesCountByUser.get(id) ?? 0,
    };
  });

  return (
    <AdminPlayerManager
      players={enrichedPlayers as never[]}
      isSuperAdmin={session.roles.includes('super_admin')}
    />
  );
}
