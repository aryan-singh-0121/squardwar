import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { StaffAdminManager } from '@/components/admin/staff-manager';
import type { StaffAdminAccount } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminStaffPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const ctx = await getAuthorizedAdminContext('manage_staff_admins');
  if (!ctx.authorized) {
    redirect(`/${locale}/admin?restricted=staff`);
  }

  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  const { data } = db
    ? await db
        .from('staff_admins')
        .select('id, username, fixed_email, display_name, is_active, created_by, last_login_at, created_at, updated_at')
        .order('created_at', { ascending: false })
    : { data: [] };

  return <StaffAdminManager initialStaff={(data ?? []) as StaffAdminAccount[]} />;
}
