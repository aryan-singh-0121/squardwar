import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { emailPaymentVerifySchema } from '@/lib/validation/schemas';
import { parseUpiPaymentEmailText, verifyWebhookSecret } from '@/lib/utilities/token-security';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { assertTreasuryCanIssue } from '@/features/wallet/treasury';
import {
  isRealInrMovementEnabled,
  REAL_INR_DISABLED_CODE,
  REAL_INR_DISABLED_MESSAGE,
} from '@/lib/utilities/payment-policy';

interface CandidateRegistration {
  id: string;
  payment_amount: number | null;
  payment_reference: string | null;
  payment_status: string | null;
  submitted_ff_ign: string | null;
  submitted_ff_uid: string | null;
  teams: { team_name: string; captain_id: string } | Array<{ team_name: string; captain_id: string }> | null;
  tournaments: { title_en: string; title_hi: string } | Array<{ title_en: string; title_hi: string }> | null;
}

interface CandidateTopup {
  id: string;
  user_id: string;
  amount_inr: number;
  utr_number: string;
}

function verifyUpiAgentSignature(rawBody: string, signatureHeader: string | null, secret: string | undefined): boolean {
  if (!signatureHeader || !secret) return false;
  const normalized = signatureHeader.trim().replace(/^sha256=/i, '');
  const expected = crypto.createHmac('sha256', secret.trim()).update(rawBody).digest('hex');
  const a = Buffer.from(normalized, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text().catch(() => '');
  const bodyJson = (() => {
    try {
      return rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  })();

  const webhookSecret = process.env.EMAIL_READER_WEBHOOK_SECRET;
  const headerSecret =
    request.headers.get('x-webhook-secret') ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const upiAgentSig = request.headers.get('x-upiagent-signature');

  const webhookAuthorized =
    verifyWebhookSecret(headerSecret, webhookSecret) ||
    verifyUpiAgentSignature(rawBody, upiAgentSig, webhookSecret);

  if (!webhookAuthorized && webhookSecret && (headerSecret || upiAgentSig)) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
  }

  const adminCtx = webhookAuthorized ? null : await getAuthorizedAdminContext('manage_wallet_payouts');
  if (!webhookAuthorized && !adminCtx?.authorized) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const isDryRun = Boolean(adminCtx?.authorized && bodyJson && bodyJson.dryRun === true);

  // Normalize AmarPathak/upiagent payload shape OR native Squad War Gmail Alert payload
  const upiAgentData =
    bodyJson && typeof bodyJson.data === 'object' && bodyJson.data !== null
      ? (bodyJson.data as Record<string, unknown>)
      : null;

  const normalizedPayload = upiAgentData
    ? {
        senderEmail: String(upiAgentData.sender ?? upiAgentData.senderEmail ?? process.env.BANK_ALERT_GMAIL ?? ''),
        subject: String(upiAgentData.subject ?? `UPI Alert (${String(bodyJson?.event ?? 'upiagent')})`),
        bodyText: String(
          upiAgentData.rawText ??
            upiAgentData.text ??
            `Credited Rs ${String(upiAgentData.amount ?? '')} via UPI UTR ${String(upiAgentData.utr ?? '')}`
        ),
      }
    : bodyJson;

  const parsed = emailPaymentVerifySchema.safeParse(normalizedPayload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid email payload' },
      { status: 400 }
    );
  }

  const extracted = parseUpiPaymentEmailText(`${parsed.data.subject}\n${parsed.data.bodyText}`);
  if (upiAgentData) {
    if (!extracted.amountInr && Number(upiAgentData.amount) > 0) {
      extracted.amountInr = Math.round(Number(upiAgentData.amount));
    }
    if (!extracted.utrReference && typeof upiAgentData.utr === 'string' && upiAgentData.utr.trim().length >= 8) {
      extracted.utrReference = upiAgentData.utr.trim().toUpperCase();
    }
  }

  if (isDryRun) {
    return NextResponse.json({
      dryRun: true,
      extracted,
      realInrEnabled: isRealInrMovementEnabled(),
      valid: Boolean(extracted.utrReference || extracted.amountInr),
    });
  }

  if (!isRealInrMovementEnabled()) {
    return NextResponse.json(
      { error: REAL_INR_DISABLED_MESSAGE, code: REAL_INR_DISABLED_CODE },
      { status: 403 }
    );
  }

  const supabase = webhookAuthorized ? createServiceRoleSupabaseClient() : adminCtx?.client;
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });
  }

  if (!extracted.utrReference && !extracted.amountInr) {
    return NextResponse.json(
      {
        error: 'Could not extract a valid ₹ amount or 12-digit UTR reference from the email text.',
        extracted,
      },
      { status: 422 }
    );
  }

  const webhookEventId =
    request.headers.get('x-webhook-event-id')?.trim() ||
    (extracted.utrReference
      ? `utr_${extracted.utrReference}`
      : crypto
          .createHash('sha256')
          .update(`${parsed.data.senderEmail}|${parsed.data.subject}|${parsed.data.bodyText}`)
          .digest('hex'));

  if (webhookEventId) {
    const { data: existingEventTopup } = await supabase
      .from('wallet_topup_requests')
      .select('id, status')
      .eq('webhook_event_id', webhookEventId)
      .maybeSingle();

    if (existingEventTopup) {
      return NextResponse.json({
        matched: true,
        duplicate: true,
        topupId: existingEventTopup.id,
        status: existingEventTopup.status,
      });
    }
  }

  const [{ data: candidates }, { data: pendingTopups }] = await Promise.all([
    supabase
      .from('registrations')
      .select(
        'id, payment_amount, payment_reference, payment_status, submitted_ff_ign, submitted_ff_uid, teams(team_name, captain_id), tournaments(title_en, title_hi)'
      )
      .eq('status', 'pending')
      .order('submitted_at', { ascending: false })
      .limit(100),
    supabase
      .from('wallet_topup_requests')
      .select('id, user_id, amount_inr, utr_number')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const pendingList = (candidates ?? []) as CandidateRegistration[];
  const topupList = (pendingTopups ?? []) as CandidateTopup[];

  const exactUtrReg = extracted.utrReference
    ? pendingList.find(
        (r) =>
          r.payment_reference &&
          r.payment_reference.trim().toUpperCase() === extracted.utrReference
      )
    : undefined;

  const exactUtrTopup = !exactUtrReg && extracted.utrReference
    ? topupList.find(
        (t) => t.utr_number && t.utr_number.trim().toUpperCase() === extracted.utrReference
      )
    : undefined;

  const amountRegCandidates = extracted.amountInr
    ? pendingList.filter((r) => Number(r.payment_amount) === extracted.amountInr)
    : [];
  const amountTopupCandidates = extracted.amountInr
    ? topupList.filter((t) => Number(t.amount_inr) === extracted.amountInr)
    : [];

  const matchedReg =
    exactUtrReg ??
    (!exactUtrTopup && amountRegCandidates.length === 1 && amountTopupCandidates.length === 0
      ? amountRegCandidates[0]
      : undefined);

  const matchedTopup =
    exactUtrTopup ??
    (!matchedReg && amountTopupCandidates.length === 1 && amountRegCandidates.length === 0
      ? amountTopupCandidates[0]
      : undefined);

  await supabase.from('email_payment_logs').insert({
    sender_email: parsed.data.senderEmail || '',
    subject: parsed.data.subject || 'Email Payment Alert',
    parsed_amount: extracted.amountInr,
    parsed_utr: extracted.utrReference,
    raw_excerpt: parsed.data.bodyText.slice(0, 800),
    matched_registration_id: matchedReg?.id ?? null,
    matched_topup_id: matchedTopup?.id ?? null,
    match_status: matchedReg || matchedTopup ? 'matched' : 'unmatched',
    processed_by: adminCtx?.adminId ?? null,
  });

  if (matchedTopup) {
    if (extracted.amountInr && extracted.amountInr !== matchedTopup.amount_inr) {
      return NextResponse.json(
        {
          error: `Amount mismatch: payment order is ₹${matchedTopup.amount_inr} but email alert reported ₹${extracted.amountInr}.`,
          matched: false,
          extracted,
        },
        { status: 422 }
      );
    }

    const treasuryCheck = await assertTreasuryCanIssue(supabase, 'A', matchedTopup.amount_inr);
    if (!treasuryCheck.allowed) {
      return NextResponse.json(
        { error: treasuryCheck.message, code: treasuryCheck.code },
        { status: 400 }
      );
    }

    const { error: topupErr } = await supabase.rpc('process_wallet_topup_request', {
      p_topup_id: matchedTopup.id,
      p_status: 'approved',
      p_admin_note: `Auto-verified via Email Reader (UTR: ${extracted.utrReference || matchedTopup.utr_number})`,
      p_email_verified: true,
      p_verified_amount_inr: extracted.amountInr ?? matchedTopup.amount_inr,
    });
    if (topupErr) {
      return NextResponse.json({ error: topupErr.message }, { status: 400 });
    }

    if (webhookEventId) {
      await supabase
        .from('wallet_topup_requests')
        .update({ webhook_event_id: webhookEventId })
        .eq('id', matchedTopup.id);
    }

    await sendWebPushToUsers([matchedTopup.user_id], {
      title: `+${matchedTopup.amount_inr} A Tokens Credited!`,
      body: `Add Cash payment ₹${matchedTopup.amount_inr} confirmed automatically via Email Reader.`,
      url: '/en/dashboard/wallet',
      tag: `topup-${matchedTopup.id}`,
    });

    return NextResponse.json({
      matched: true,
      matchType: 'wallet_topup',
      extracted,
      topupId: matchedTopup.id,
      amountInr: matchedTopup.amount_inr,
    });
  }

  if (!matchedReg) {
    return NextResponse.json({
      matched: false,
      extracted,
      message:
        amountRegCandidates.length + amountTopupCandidates.length > 1
          ? 'Multiple pending payments match that ₹ amount. Include exact 12-digit UTR to auto-approve.'
          : 'No matching pending registration or wallet Add Cash request found for this email payment alert.',
    });
  }

  const { error: updateErr } = await supabase
    .from('registrations')
    .update({
      status: 'approved',
      payment_status: 'verified',
      payment_email_verified: true,
      payment_email_excerpt: parsed.data.bodyText.slice(0, 300),
      payment_verified_at: new Date().toISOString(),
      payment_verified_by: adminCtx?.adminId ?? null,
      approved_at: new Date().toISOString(),
      approved_by: adminCtx?.adminId ?? null,
      rejection_reason: null,
    })
    .eq('id', matchedReg.id);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 400 });
  }

  await supabase.rpc('issue_tickets_for_registration', { p_registration_id: matchedReg.id });

  const team = Array.isArray(matchedReg.teams) ? matchedReg.teams[0] : matchedReg.teams;
  const tournament = Array.isArray(matchedReg.tournaments) ? matchedReg.tournaments[0] : matchedReg.tournaments;

  if (team?.captain_id) {
    await supabase.from('notifications').upsert(
      {
        user_id: team.captain_id,
        type: 'registration_approved',
        title_en: 'Payment Confirmed & Ticket Issued!',
        title_hi: 'भुगतान सत्यापित और टिकट जारी!',
        message_en: `Auto-verified payment (Ref: ${extracted.utrReference || `₹${extracted.amountInr}`}) for ${tournament?.title_en ?? 'tournament'}. Open Match Tickets!`,
        message_hi: `${tournament?.title_hi ?? 'टूर्नामेंट'} के लिए भुगतान सत्यापित हो गया है। अपने मैच टिकट देखें!`,
        reference_id: matchedReg.id,
        dedupe_key: `email_verified_${matchedReg.id}`,
      },
      { onConflict: 'dedupe_key', ignoreDuplicates: true }
    );

    await sendWebPushToUsers([team.captain_id], {
      title: 'Payment Verified — Ticket Ready!',
      body: `Entry for ${tournament?.title_en ?? 'tournament'} confirmed via email payment verification.`,
      url: '/en/dashboard/tickets',
      tag: `ticket-${matchedReg.id}`,
    });
  }

  return NextResponse.json({
    matched: true,
    matchType: 'registration',
    extracted,
    registrationId: matchedReg.id,
    teamName: team?.team_name ?? 'Player',
    ffIgn: matchedReg.submitted_ff_ign,
    ffUid: matchedReg.submitted_ff_uid,
  });
}
