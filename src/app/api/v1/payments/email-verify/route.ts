/**
 * File: src/app/api/v1/payments/email-verify/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/payments/email-verify requests.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Automated match reminders & Web Push delivery, Fixed-email 6-digit OTP emails (SMTP/Resend).
 * Additional Controls: Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow.
 * Exports: isTrustedPaymentSenderEmail, isValidBankUtrReference, POST.
 * Tables: email_payment_logs, wallet_topup_requests, registrations, notifications | RPCs: process_wallet_topup_request, issue_tickets_for_registration.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { emailPaymentVerifySchema } from '@/lib/validation/schemas';
import { parseUpiPaymentEmailText, verifyWebhookSecret } from '@/lib/utilities/token-security';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { assertTreasuryCanIssue } from '@/features/wallet/treasury';
import { ensureFirstDepositReferralReward } from '@/features/wallet/referral-deposit-reward';
import {
  isManualArTopupRequestEnabled,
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

const DEFAULT_BANK_SENDER_DOMAINS = [
  'hdfcbank.net',
  'hdfcbank.com',
  'icicibank.com',
  'sbi.co.in',
  'onlinesbi.sbi',
  'axisbank.com',
  'kotak.com',
  'yesbank.in',
  'okaxis.com',
  'paytm.com',
];

export function isTrustedPaymentSenderEmail(senderEmail: string | undefined | null): boolean {
  const email = (senderEmail ?? '').trim().toLowerCase();
  if (!email || !email.includes('@')) return false;

  const explicitAllowed = [
    process.env.BANK_ALERT_GMAIL,
    process.env.GMAIL_SMTP_USER,
    ...(process.env.TRUSTED_PAYMENT_SENDER_EMAILS?.split(',') ?? []),
  ]
    .map((s) => (s ?? '').trim().toLowerCase())
    .filter(Boolean);

  if (explicitAllowed.includes(email)) return true;

  const domain = email.split('@')[1] ?? '';
  return DEFAULT_BANK_SENDER_DOMAINS.some((allowedDomain) => domain === allowedDomain || domain.endsWith(`.${allowedDomain}`));
}

export function isValidBankUtrReference(utr: string | undefined | null): utr is string {
  if (!utr) return false;
  return /^[A-Z0-9]{10,24}$/.test(utr.trim().toUpperCase());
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
    if (!extracted.utrReference && typeof upiAgentData.utr === 'string' && upiAgentData.utr.trim().length >= 10) {
      extracted.utrReference = upiAgentData.utr.trim().toUpperCase();
    }
  }

  if (isDryRun) {
    return NextResponse.json({
      dryRun: true,
      extracted,
      trustedSender: isTrustedPaymentSenderEmail(parsed.data.senderEmail),
      validUtr: isValidBankUtrReference(extracted.utrReference),
      realInrEnabled: isRealInrMovementEnabled(),
      manualTopupAutoVerifyEnabled: isManualArTopupRequestEnabled(),
      valid: Boolean(
        isTrustedPaymentSenderEmail(parsed.data.senderEmail) &&
          isValidBankUtrReference(extracted.utrReference) &&
          extracted.amountInr &&
          extracted.amountInr > 0
      ),
    });
  }

  const realInrEnabled = isRealInrMovementEnabled();
  const manualTopupAutoVerifyEnabled = isManualArTopupRequestEnabled();
  if (!realInrEnabled && !manualTopupAutoVerifyEnabled) {
    return NextResponse.json(
      { error: REAL_INR_DISABLED_MESSAGE, code: REAL_INR_DISABLED_CODE },
      { status: 403 }
    );
  }

  const supabase = webhookAuthorized ? createServiceRoleSupabaseClient() : adminCtx?.client;
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });
  }

  // Strictly enforce: Trusted Sender + Bank UTR + Exact Positive Amount + Unique Event ID
  if (!isTrustedPaymentSenderEmail(parsed.data.senderEmail)) {
    return NextResponse.json(
      { error: 'Untrusted email sender. Auto-credit requires a verified bank/alert sender address.' },
      { status: 403 }
    );
  }

  if (!isValidBankUtrReference(extracted.utrReference) || !extracted.amountInr || extracted.amountInr <= 0) {
    return NextResponse.json(
      {
        error: 'Strict payment verification requires both a valid bank UTR (10-24 chars) and exact INR amount. Sent to manual review.',
        requiresManualReview: true,
        extracted,
      },
      { status: 422 }
    );
  }

  const normalizedUtr = extracted.utrReference.trim().toUpperCase();
  const explicitEventId =
    request.headers.get('x-webhook-event-id')?.trim() ||
    (typeof upiAgentData?.eventId === 'string' ? upiAgentData.eventId.trim() : '') ||
    (typeof bodyJson?.eventId === 'string' ? bodyJson.eventId.trim() : '');

  const webhookEventId =
    explicitEventId ||
    crypto
      .createHash('sha256')
      .update(`${parsed.data.senderEmail.toLowerCase()}|${normalizedUtr}|${extracted.amountInr}|${parsed.data.subject}`)
      .digest('hex');

  // Atomic Event-ID replay check across BOTH email_payment_logs and wallet_topup_requests
  // Only short-circuit as duplicate if the event actually finished crediting ('matched' + settled order)
  const [{ data: existingEventLog }, { data: existingEventTopup }] = await Promise.all([
    supabase
      .from('email_payment_logs')
      .select('id, match_status, matched_topup_id, matched_registration_id')
      .eq('webhook_event_id', webhookEventId)
      .maybeSingle(),
    supabase
      .from('wallet_topup_requests')
      .select('id, status')
      .eq('webhook_event_id', webhookEventId)
      .maybeSingle(),
  ]);

  if (existingEventTopup && existingEventTopup.status === 'approved') {
    return NextResponse.json({
      matched: true,
      duplicate: true,
      eventId: webhookEventId,
      topupId: existingEventTopup.id,
      status: existingEventTopup.status,
    });
  }

  if (existingEventLog?.match_status === 'processing') {
    return NextResponse.json(
      {
        error: 'Webhook event is currently being processed. Retry shortly.',
        retryable: true,
        eventId: webhookEventId,
      },
      { status: 409 }
    );
  }

  if (existingEventLog?.match_status === 'matched') {
    let downstreamSettled = true;
    if (existingEventLog.matched_topup_id) {
      const { data: linkedTopup } = await supabase
        .from('wallet_topup_requests')
        .select('status')
        .eq('id', existingEventLog.matched_topup_id)
        .maybeSingle();
      if (linkedTopup?.status === 'pending') {
        downstreamSettled = false;
      }
    }
    if (downstreamSettled) {
      return NextResponse.json({
        matched: true,
        duplicate: true,
        eventId: webhookEventId,
        topupId: existingEventTopup?.id ?? existingEventLog.matched_topup_id ?? null,
        status: existingEventTopup?.status ?? existingEventLog.match_status,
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

  // NEVER auto-match on amount alone: match strictly by bank-generated UTR first, then verify exact INR amount
  const utrRegCandidates = pendingList.filter(
    (r) => r.payment_reference && r.payment_reference.trim().toUpperCase() === normalizedUtr
  );
  const utrTopupCandidates = topupList.filter(
    (t) => t.utr_number && t.utr_number.trim().toUpperCase() === normalizedUtr
  );

  const persistEventLogStatus = async (
    nextStatus: 'processing' | 'matched' | 'unmatched' | 'manual_review' | 'failed',
    extras?: { matched_topup_id?: string | null; matched_registration_id?: string | null }
  ): Promise<{ conflict?: boolean }> => {
    const payload = {
      sender_email: parsed.data.senderEmail || '',
      subject: parsed.data.subject || 'Email Payment Alert',
      parsed_amount: extracted.amountInr,
      parsed_utr: normalizedUtr,
      raw_excerpt: parsed.data.bodyText.slice(0, 800),
      matched_registration_id: extras?.matched_registration_id ?? null,
      matched_topup_id: extras?.matched_topup_id ?? null,
      match_status: nextStatus,
      processed_by: adminCtx?.adminId ?? null,
    };

    if (existingEventLog) {
      const updateQuery = supabase
        .from('email_payment_logs')
        .update(payload)
        .eq('webhook_event_id', webhookEventId);
      if (
        nextStatus === 'processing' &&
        typeof (updateQuery as unknown as { neq?: unknown }).neq === 'function'
      ) {
        const casQuery = (updateQuery as unknown as {
          neq: (c: string, v: string) => { select: (cols: string) => Promise<{ data: unknown[] | null; error: unknown }> };
        }).neq('match_status', 'processing');
        const { data: casRows, error: casErr } =
          typeof casQuery?.select === 'function'
            ? await casQuery.select('id')
            : { data: [{}], error: null };
        if (casErr || !casRows || casRows.length === 0) {
          return { conflict: true };
        }
      } else {
        await updateQuery;
      }
      return {};
    }

    const { error: insertErr } = await supabase.from('email_payment_logs').insert({
      ...payload,
      webhook_event_id: webhookEventId,
    });
    if (insertErr && insertErr.code === '23505') {
      return { conflict: true };
    }
    return {};
  };

  if (utrTopupCandidates.length === 1 && utrRegCandidates.length === 0) {
    const candidateTopup = utrTopupCandidates[0];
    if (Number(candidateTopup.amount_inr) !== extracted.amountInr) {
      await persistEventLogStatus('manual_review', { matched_topup_id: candidateTopup.id });
      return NextResponse.json(
        {
          error: `Amount mismatch: payment order is ₹${candidateTopup.amount_inr} but bank alert reported ₹${extracted.amountInr}.`,
          matched: false,
          requiresManualReview: true,
          extracted,
        },
        { status: 422 }
      );
    }
  }

  const utrRegMatches = utrRegCandidates.filter((r) => Number(r.payment_amount ?? 0) === extracted.amountInr);
  const utrTopupMatches = utrTopupCandidates.filter((t) => Number(t.amount_inr) === extracted.amountInr);

  const totalMatches = utrRegMatches.length + utrTopupMatches.length;
  const isAmbiguous = totalMatches > 1;
  const matchedTopup = totalMatches === 1 && utrTopupMatches.length === 1 ? utrTopupMatches[0] : undefined;
  const matchedReg = totalMatches === 1 && utrRegMatches.length === 1 ? utrRegMatches[0] : undefined;

  if (!matchedTopup && !matchedReg) {
    const unresolvedStatus = isAmbiguous ? 'manual_review' : 'unmatched';
    const res = await persistEventLogStatus(unresolvedStatus);
    if (res.conflict) {
      return NextResponse.json(
        { error: 'Concurrent webhook event conflict; retry shortly.', retryable: true, eventId: webhookEventId },
        { status: 409 }
      );
    }
    return NextResponse.json({
      matched: false,
      requiresManualReview: isAmbiguous || totalMatches === 0,
      extracted,
      message: isAmbiguous
        ? 'Ambiguous match: multiple pending orders match this UTR & amount. Flagged for manual review.'
        : 'No exact UTR + amount + trusted sender match found. Held for manual review.',
    });
  }

  // Acquire processing lease BEFORE running RPCs; only mark 'matched' after downstream state succeeds
  const claimRes = await persistEventLogStatus('processing', {
    matched_topup_id: matchedTopup?.id ?? null,
    matched_registration_id: matchedReg?.id ?? null,
  });
  if (claimRes.conflict) {
    return NextResponse.json(
      { error: 'Webhook event is already being processed. Retry shortly.', retryable: true, eventId: webhookEventId },
      { status: 409 }
    );
  }

  if (matchedTopup) {
    const treasuryCheck = await assertTreasuryCanIssue(supabase, 'AR', matchedTopup.amount_inr);
    if (!treasuryCheck.allowed) {
      await supabase
        .from('email_payment_logs')
        .update({ match_status: 'failed' })
        .eq('webhook_event_id', webhookEventId);
      return NextResponse.json(
        { error: treasuryCheck.message, code: treasuryCheck.code, retryable: false },
        { status: 400 }
      );
    }

    const { error: topupErr } = await supabase.rpc('process_wallet_topup_request', {
      p_topup_id: matchedTopup.id,
      p_status: 'approved',
      p_admin_note: `Auto-verified via Email Reader (UTR: ${normalizedUtr}, Event: ${webhookEventId.slice(0, 12)})`,
      p_email_verified: true,
      p_verified_amount_inr: extracted.amountInr,
    });
    if (topupErr) {
      await supabase
        .from('email_payment_logs')
        .update({ match_status: 'failed' })
        .eq('webhook_event_id', webhookEventId);
      return NextResponse.json(
        { error: topupErr.message, retryable: true, eventId: webhookEventId },
        { status: 503 }
      );
    }

    await supabase
      .from('wallet_topup_requests')
      .update({ webhook_event_id: webhookEventId })
      .eq('id', matchedTopup.id);

    await supabase
      .from('email_payment_logs')
      .update({ match_status: 'matched', matched_topup_id: matchedTopup.id })
      .eq('webhook_event_id', webhookEventId);

    const refReward = await ensureFirstDepositReferralReward({
      client: supabase,
      topupId: matchedTopup.id,
      depositorUserId: matchedTopup.user_id,
      amountInr: Number(matchedTopup.amount_inr ?? 0),
      utrNumber: normalizedUtr,
    });

    await sendWebPushToUsers([matchedTopup.user_id], {
      title: `+${matchedTopup.amount_inr} AR Tokens Credited!`,
      body: `Add Money payment ₹${matchedTopup.amount_inr} (UTR ${normalizedUtr}) confirmed. AR Tokens credited for match play.`,
      url: '/en/dashboard/wallet',
      tag: `topup-${matchedTopup.id}`,
    });

    return NextResponse.json({
      matched: true,
      matchType: 'wallet_topup',
      eventId: webhookEventId,
      extracted,
      topupId: matchedTopup.id,
      amountInr: matchedTopup.amount_inr,
      referralRewardAr: refReward.rewardAr,
    });
  }

  if (!matchedReg) {
    return NextResponse.json({ matched: false, requiresManualReview: true, extracted });
  }

  if (!realInrEnabled) {
    await supabase
      .from('email_payment_logs')
      .update({ match_status: 'failed' })
      .eq('webhook_event_id', webhookEventId);
    return NextResponse.json(
      { error: REAL_INR_DISABLED_MESSAGE, code: REAL_INR_DISABLED_CODE },
      { status: 403 }
    );
  }

  const regUpdateBase = supabase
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

  let updateErr: { message: string } | null = null;
  let updatedRegMissing = false;
  if (typeof (regUpdateBase as unknown as { eq?: unknown }).eq === 'function') {
    const casReg = (regUpdateBase as unknown as {
      eq: (c: string, v: string) => {
        select: (cols: string) => { maybeSingle: () => Promise<{ data: { id: string } | null; error: { message: string } | null }> };
      };
    }).eq('status', 'pending');
    if (typeof casReg?.select === 'function') {
      const res = await casReg.select('id').maybeSingle();
      updateErr = res.error;
      if (!res.error && !res.data) updatedRegMissing = true;
    } else {
      const res = await (casReg as unknown as Promise<{ error: { message: string } | null }>);
      updateErr = res.error;
    }
  } else {
    const res = await regUpdateBase;
    updateErr = res.error;
  }

  if (updatedRegMissing) {
    return NextResponse.json(
      { error: 'Registration already processed concurrently.', conflict: true, eventId: webhookEventId },
      { status: 409 }
    );
  }

  if (updateErr) {
    await supabase
      .from('email_payment_logs')
      .update({ match_status: 'failed' })
      .eq('webhook_event_id', webhookEventId);
    return NextResponse.json(
      { error: updateErr.message, retryable: true, eventId: webhookEventId },
      { status: 503 }
    );
  }

  await supabase
    .from('email_payment_logs')
    .update({ match_status: 'matched', matched_registration_id: matchedReg.id })
    .eq('webhook_event_id', webhookEventId);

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
        message_en: `Auto-verified payment (UTR: ${normalizedUtr}, ₹${extracted.amountInr}) for ${tournament?.title_en ?? 'tournament'}. Open Match Tickets!`,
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
    eventId: webhookEventId,
    extracted,
    registrationId: matchedReg.id,
    teamName: team?.team_name ?? 'Player',
    ffIgn: matchedReg.submitted_ff_ign,
    ffUid: matchedReg.submitted_ff_uid,
  });
}
