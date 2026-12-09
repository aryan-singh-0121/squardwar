import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminRegistrationManager } from '@/components/admin/registration-manager';

export const dynamic = 'force-dynamic';

export default async function AdminRegistrationsPage() {
  const supabase = await createServerSupabaseClient();
  const [{ data }, { data: emailLogs }] = supabase
    ? await Promise.all([
        supabase
          .from('registrations')
          .select(
            'id, status, submitted_at, rejection_reason, payment_status, payment_amount, payment_reference, payment_proof_path, submitted_ff_ign, submitted_ff_uid, payment_email_verified, bot_check_status, tournaments(title_en), teams(id, team_name, team_tag, team_members(id, role, freefire_uid_snapshot, game_nickname_snapshot, profiles(created_at)))'
          )
          .order('submitted_at', { ascending: false })
          .limit(200),
        supabase
          .from('email_payment_logs')
          .select('id, sender_email, subject, parsed_amount, parsed_utr, match_status, created_at')
          .order('created_at', { ascending: false })
          .limit(15),
      ])
    : [{ data: [] }, { data: [] }];

  return (
    <AdminRegistrationManager
      registrations={(data ?? []) as never[]}
      emailLogs={(emailLogs ?? []) as never[]}
    />
  );
}
