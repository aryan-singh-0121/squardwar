/**
 * File: src/app/api/v1/admin/upi/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST) handling /api/v1/admin/upi requests.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET, POST.
 * Tables: site_settings, admin_activity_logs.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { SQUAD_WAR_UPI_ID, isValidUpiId } from '@/lib/utilities/upi';

export async function GET() {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts');
  if (!ctx.configured) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const settings = await getPublishedSiteSettings(false);
  const merchantUpiId = settings.contact_config?.merchantUpiId?.trim() || SQUAD_WAR_UPI_ID;

  return NextResponse.json({ merchantUpiId });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts');
  if (!ctx.configured) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
  if (!ctx.authorized || !ctx.client) {
    return NextResponse.json(
      { error: ctx.mfaRequired ? 'MFA verification required' : 'Forbidden' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const rawUpi =
    body && typeof body === 'object' && 'merchantUpiId' in body
      ? String((body as { merchantUpiId?: unknown }).merchantUpiId ?? '').trim()
      : '';

  if (!isValidUpiId(rawUpi)) {
    return NextResponse.json(
      { error: 'Enter a valid UPI ID such as yourname@okhdfcbank' },
      { status: 400 }
    );
  }

  const serviceClient = createServiceRoleSupabaseClient() ?? ctx.client;
  const { data: current } = await serviceClient
    .from('site_settings')
    .select('id, contact_config')
    .eq('singleton_key', 'default')
    .maybeSingle();

  const existingContact =
    current?.contact_config && typeof current.contact_config === 'object'
      ? (current.contact_config as Record<string, unknown>)
      : {};

  const nextContact = {
    ...existingContact,
    merchantUpiId: rawUpi,
  };

  if (current?.id) {
    const { error } = await serviceClient
      .from('site_settings')
      .update({ contact_config: nextContact, updated_at: new Date().toISOString() })
      .eq('id', current.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  } else {
    const { error } = await serviceClient
      .from('site_settings')
      .upsert(
        {
          singleton_key: 'default',
          contact_config: nextContact,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'singleton_key' }
      );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await serviceClient.from('admin_activity_logs').insert({
    admin_id: ctx.adminId,
    action: 'update_merchant_upi_id',
    target_type: 'site_settings',
    target_id: 'default',
    reason: `Updated receiver UPI ID to ${rawUpi}`,
  });

  revalidatePublicTag(CACHE_TAGS.siteSettings);

  return NextResponse.json({
    ok: true,
    merchantUpiId: rawUpi,
    message: `Receiver UPI ID updated to ${rawUpi}`,
  });
}
