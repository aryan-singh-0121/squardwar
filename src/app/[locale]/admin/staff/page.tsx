import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { listStaffAdminsWithQuotas } from '@/features/admin/staff-quotas';
import { StaffAdminManager } from '@/components/admin/staff-manager';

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
  const { staffAdmins } = db ? await listStaffAdminsWithQuotas(db) : { staffAdmins: [] };

  return <StaffAdminManager initialStaff={staffAdmins} />;
}
