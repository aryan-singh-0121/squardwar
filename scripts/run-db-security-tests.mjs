#!/usr/bin/env node

/**
 * File: scripts/run-db-security-tests.mjs
 * Kya Kam Hai (Job): Deployment / PostgreSQL RLS audit automation script (run-db-security-tests).
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Symbols: loadEnvLocal, url, anonKey, serviceKey, service, anon (+8 more).
 * Tables: token_wallets, staff_admins, email_payment_logs, shared_rate_limits | RPCs: release_due_match_rooms, consume_rate_limit, admin_adjust_wallet, reconcile_wallets_with_ledger (+1 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import fs from 'node:fs';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function loadEnvLocal() {
  const raw = fs.readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const idx = trimmed.indexOf('=');
    const k = trimmed.slice(0, idx).trim();
    const v = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    if (!(k in process.env)) process.env[k] = v;
  }
}

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.error('Missing Supabase URL / keys in .env.local');
  process.exit(1);
}

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const anon = createClient(url, anonKey, { auth: { persistSession: false } });

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

const suffix = crypto.randomBytes(4).toString('hex');
const testEmail = `sec_test_${suffix}@gmail.com`;
const testPassword = `Test!${suffix}Aa99`;
let createdUserId = null;
const testRateKey = `test_rl_${suffix}`;
const testEventId = `evt_${suffix}`;

async function main() {
  try {
    // 1. Create real isolated test auth user (trigger grants profile + 9 AR wallet)
    const { data: created, error: createErr } = await service.auth.admin.createUser({
      email: testEmail,
      password: testPassword,
      email_confirm: true,
      user_metadata: { username: `sec_${suffix}`, full_name: 'Security Test User' },
    });
    assert(!createErr && created.user, `Create test user failed: ${createErr?.message}`);
    createdUserId = created.user.id;
    console.log('✓ 1. Created isolated Supabase test user:', createdUserId);

    // Wait briefly for auth trigger profile/wallet creation
    await new Promise((r) => setTimeout(r, 400));

    // Sign in as real authenticated user to test strict RLS enforcement
    const userClient = createClient(url, anonKey, { auth: { persistSession: false } });
    const { error: signInErr } = await userClient.auth.signInWithPassword({
      email: testEmail,
      password: testPassword,
    });
    assert(!signInErr, `User sign-in failed: ${signInErr?.message}`);

    // 2. Direct client wallet update must fail / update 0 rows under RLS
    const { data: hackedWallet, error: rlsErr } = await userClient
      .from('token_wallets')
      .update({ balance: 9999 })
      .eq('user_id', createdUserId)
      .select();
    assert(!hackedWallet || hackedWallet.length === 0, 'SECURITY BREACH: Player modified own wallet balance directly!');
    const { data: realWalletAfterHack } = await service
      .from('token_wallets')
      .select('balance, ar_balance')
      .eq('user_id', createdUserId)
      .single();
    assert(realWalletAfterHack.balance === 0, 'Wallet A balance remained untouched after direct RLS write attempt');
    console.log('✓ 2. Direct wallet write by authenticated user denied cleanly by RLS', rlsErr ? `(${rlsErr.message})` : '(0 rows)');

    // Anon user must not read private wallets or staff_admins
    const { data: anonWallets } = await anon.from('token_wallets').select('user_id, balance').limit(5);
    assert(!anonWallets || anonWallets.length === 0, 'Anon key must not read token_wallets!');
    const { data: staffData, error: staffErr } = await userClient.from('staff_admins').select('id').limit(1);
    assert(
      Boolean(staffErr) || !staffData || staffData.length === 0,
      'staff_admins must not be readable by regular users'
    );
    const { data: anonStaffData, error: anonStaffErr } = await anon.from('staff_admins').select('id').limit(1);
    assert(
      Boolean(anonStaffErr) || !anonStaffData || anonStaffData.length === 0,
      'staff_admins must not be readable anonymously'
    );
    const { error: releaseRpcErr } = await userClient.rpc('release_due_match_rooms');
    assert(
      Boolean(releaseRpcErr),
      'release_due_match_rooms RPC must be denied to regular authenticated users'
    );
    console.log('✓ 3. Anon/player read & global RPC isolation verified cleanly');

    // 3. Shared Postgres rate limiter check (consume_rate_limit)
    const r1 = await service.rpc('consume_rate_limit', { p_key: testRateKey, p_max: 2, p_window_ms: 10000 });
    const r2 = await service.rpc('consume_rate_limit', { p_key: testRateKey, p_max: 2, p_window_ms: 10000 });
    const r3 = await service.rpc('consume_rate_limit', { p_key: testRateKey, p_max: 2, p_window_ms: 10000 });
    assert(r1.data?.allowed === true && r2.data?.allowed === true && r3.data?.allowed === false, 'Shared rate limit failed to throttle 3rd request');
    console.log('✓ 4. Shared Postgres consume_rate_limit RPC throttled 3rd request cleanly');

    // 4. 10,000 Treasury hard cap check (trg_enforce_treasury_10000_cap)
    const { error: capErr } = await service.rpc('admin_adjust_wallet', {
      p_user_id: createdUserId,
      p_direction: 'credit',
      p_amount: 10001,
      p_reason: 'Security test cap check',
      p_token_currency: 'A',
      p_idempotency_key: `cap_${suffix}`,
    });
    assert(capErr && capErr.message.includes('TREASURY_A_CAP_EXCEEDED'), `Expected TREASURY_A_CAP_EXCEEDED, got: ${capErr?.message}`);
    console.log('✓ 5. Treasury 10,000 hard-cap trigger blocked 10,001 A Token credit cleanly');

    // 5. Negative balance prevention check
    const { error: negErr } = await service.rpc('admin_adjust_wallet', {
      p_user_id: createdUserId,
      p_direction: 'debit',
      p_amount: 50,
      p_reason: 'Security test negative check',
      p_token_currency: 'A',
      p_idempotency_key: `neg_${suffix}`,
    });
    assert(negErr && negErr.message.includes('INSUFFICIENT_BALANCE'), `Expected INSUFFICIENT_BALANCE, got: ${negErr?.message}`);
    console.log('✓ 6. Negative balance prevention blocked overdraft cleanly');

    // 6. Webhook event idempotency unique index check
    const { error: log1Err } = await service.from('email_payment_logs').insert({
      sender_email: 'amarmgr229@gmail.com',
      subject: 'Test replay check',
      parsed_amount: 100,
      parsed_utr: `UTR${suffix.toUpperCase()}99`,
      raw_excerpt: 'test',
      match_status: 'unmatched',
      webhook_event_id: testEventId,
    });
    assert(!log1Err, `Webhook log insert failed: ${log1Err?.message}`);
    const { error: log2Err } = await service.from('email_payment_logs').insert({
      sender_email: 'amarmgr229@gmail.com',
      subject: 'Test replay check',
      parsed_amount: 100,
      parsed_utr: `UTR${suffix.toUpperCase()}99`,
      raw_excerpt: 'test',
      match_status: 'unmatched',
      webhook_event_id: testEventId,
    });
    assert(log2Err && log2Err.code === '23505', `Duplicate webhook event should fail 23505, got: ${log2Err?.code} ${log2Err?.message}`);
    console.log('✓ 7. Duplicate webhook event_id rejected cleanly (23505 unique constraint)');

    // 7. Reconcile wallets with ledger & 5 GB storage telemetry
    const { data: reconData, error: reconErr } = await service.rpc('reconcile_wallets_with_ledger');
    assert(!reconErr && reconData?.mismatch_count === 0, `Reconciliation mismatch or error: ${reconErr?.message || JSON.stringify(reconData)}`);
    console.log(`✓ 8. Wallet-to-ledger reconciliation passed (0 mismatches across ${reconData.checked_wallets} wallets)`);

    const { data: storageData, error: storageErr } = await service.rpc('get_database_storage_telemetry');
    assert(!storageErr && storageData?.quota_pretty === '5 GB', 'Storage telemetry failed');
    console.log(`✓ 9. Database storage telemetry verified: ${storageData.db_pretty} / ${storageData.quota_pretty} (${storageData.percent_used}%)`);
  } finally {
    // Cleanup temporary test data
    await service.from('email_payment_logs').delete().eq('webhook_event_id', testEventId);
    await service.from('shared_rate_limits').delete().eq('rate_key', testRateKey);
    if (createdUserId) {
      const { error: delUserErr } = await service.auth.admin.deleteUser(createdUserId);
      assert(!delUserErr, `Cleanup deleteUser failed: ${delUserErr?.message}`);
    }
    console.log('✓ Cleaned up isolated test records cleanly.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
