import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';

const createStaffSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(32, 'Username cannot exceed 32 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username can contain letters, numbers, underscores, dots, and hyphens only'),
  fixed_email: z.string().trim().email('Valid fixed Gmail / email is required').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  display_name: z.string().trim().max(80).optional().nullable(),
});

const updateStaffSchema = z.object({
  id: z.string().uuid(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_.-]+$/)
    .optional(),
  fixed_email: z.string().trim().email().toLowerCase().optional(),
  password: z.string().min(8).max(128).optional().or(z.literal('')),
  display_name: z.string().trim().max(80).optional().nullable(),
  is_active: z.boolean().optional(),
});

export async function GET() {
  const ctx = await getAuthorizedAdminContext('manage_staff_admins');
  if (!ctx.authorized) return NextResponse.json({ error: 'Father Admin (super_admin) access required' }, { status: 403 });

  const db = createServiceRoleSupabaseClient();
  if (!db) return NextResponse.json({ error: 'Service role not configured' }, { status: 503 });

  const { data, error } = await db
    .from('staff_admins')
    .select('id, username, fixed_email, display_name, is_active, created_by, last_login_at, created_at, updated_at')
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ staffAdmins: data ?? [] });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_staff_admins');
  if (!ctx.authorized) return NextResponse.json({ error: 'Father Admin (super_admin) access required' }, { status: 403 });

  const db = createServiceRoleSupabaseClient();
  if (!db) return NextResponse.json({ error: 'Service role not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = createStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid staff admin input' }, { status: 400 });
  }

  const { data, error } = await db.rpc('upsert_staff_admin_account', {
    p_id: null,
    p_username: parsed.data.username,
    p_fixed_email: parsed.data.fixed_email,
    p_password: parsed.data.password,
    p_display_name: parsed.data.display_name ?? null,
    p_is_active: true,
    p_created_by: ctx.ffadminUsername ?? 'Aryan Singh',
  });

  if (error) {
    const msg = error.message.includes('duplicate')
      ? 'Username or fixed Gmail is already assigned to another Staff Admin.'
      : error.message;
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  await db
    .from('admin_activity_logs')
    .insert({
      admin_id: ctx.adminId ?? null,
      action: 'create_staff_admin',
      target_type: 'staff_admin',
      target_id: (data as { id?: string })?.id ?? null,
      details: {
        username: parsed.data.username,
        fixed_email: parsed.data.fixed_email,
        created_by: ctx.ffadminUsername ?? 'Aryan Singh',
      },
    })
    .then(() => undefined, () => undefined);

  return NextResponse.json({ staffAdmin: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_staff_admins');
  if (!ctx.authorized) return NextResponse.json({ error: 'Father Admin (super_admin) access required' }, { status: 403 });

  const db = createServiceRoleSupabaseClient();
  if (!db) return NextResponse.json({ error: 'Service role not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = updateStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload' }, { status: 400 });
  }

  const { data, error } = await db.rpc('upsert_staff_admin_account', {
    p_id: parsed.data.id,
    p_username: parsed.data.username ?? null,
    p_fixed_email: parsed.data.fixed_email ?? null,
    p_password: parsed.data.password ? parsed.data.password : null,
    p_display_name: parsed.data.display_name ?? null,
    p_is_active: parsed.data.is_active ?? null,
    p_created_by: ctx.ffadminUsername ?? 'Aryan Singh',
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ staffAdmin: data });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_staff_admins');
  if (!ctx.authorized) return NextResponse.json({ error: 'Father Admin (super_admin) access required' }, { status: 403 });

  const db = createServiceRoleSupabaseClient();
  if (!db) return NextResponse.json({ error: 'Service role not configured' }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { id?: string } | null;
  const id = body?.id?.trim();
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Valid staff admin ID required' }, { status: 400 });
  }

  const { error } = await db.from('staff_admins').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ deleted: true, id });
}
