import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { CONFIG } from './_config.js';
import { assertConfigured, cleanStr } from './_utils.js';

export const SIGNUP_BONUS_PKR = 20;
export const TRIAL_DAYS = 3;

const CLIENT_OPTIONS = { auth: { autoRefreshToken: false, persistSession: false } };

export function anonClient() {
  assertConfigured('SUPABASE_URL', CONFIG.SUPABASE_URL);
  assertConfigured('SUPABASE_ANON_KEY', CONFIG.SUPABASE_ANON_KEY);
  return createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, CLIENT_OPTIONS);
}

export function adminClient() {
  assertConfigured('SUPABASE_URL', CONFIG.SUPABASE_URL);
  assertConfigured('SUPABASE_SERVICE_ROLE_KEY', CONFIG.SUPABASE_SERVICE_ROLE_KEY);
  return createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_SERVICE_ROLE_KEY, CLIENT_OPTIONS);
}

export function bearerToken(req) {
  const header = cleanStr(req.headers?.authorization || '', 500);
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    const err = new Error('Sign in again to continue.');
    err.status = 401;
    err.code = 'UNAUTHORIZED';
    err.expose = true;
    throw err;
  }
  return match[1];
}

export async function requireUser(req) {
  const token = bearerToken(req);
  const { data, error } = await anonClient().auth.getUser(token);
  if (error || !data?.user) {
    const err = new Error('Your session has expired. Please log in again.');
    err.status = 401;
    err.code = 'UNAUTHORIZED';
    err.expose = true;
    throw err;
  }
  return data.user;
}

export function appBaseUrl(req) {
  const configured = cleanStr(CONFIG.APP_URL || '', 300).replace(/\/+$/, '');
  if (/^https?:\/\//i.test(configured) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(configured)) {
    return configured;
  }
  const protoRaw = cleanStr(String(req.headers?.['x-forwarded-proto'] || 'https').split(',')[0], 12);
  const proto = protoRaw.replace(/[^a-z]/gi, '').toLowerCase() || 'https';
  const host = cleanStr(String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0], 200);
  if (host && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) return `${proto}://${host}`;
  return 'https://merakhana.site';
}

export function referralLink(code, req) {
  if (!code) return '';
  return `${appBaseUrl(req)}/signup.html?ref=${encodeURIComponent(code)}`;
}

export function makeReferralCode(email, userId) {
  const fromEmail = String(email || '').split('@')[0].replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 8);
  const fromId = String(userId || '').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 8);
  const base = fromEmail || fromId || 'MK';
  return `${base}${randomBytes(4).toString('hex').toUpperCase()}`;
}

export async function ensureAffiliateProfile(sb, user) {
  const existing = await sb.from('affiliate_profiles').select('*').eq('user_id', user.id).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return existing.data;

  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const code = makeReferralCode(user.email, user.id);
    const inserted = await sb.from('affiliate_profiles').insert({
      user_id: user.id,
      referral_code: code,
      commission_rate: 10.00
    }).select().maybeSingle();

    if (!inserted.error && inserted.data) return inserted.data;
    lastError = inserted.error;

    if (inserted.error?.code === '23505') {
      const retry = await sb.from('affiliate_profiles').select('*').eq('user_id', user.id).maybeSingle();
      if (!retry.error && retry.data) return retry.data;
    }
  }
  throw lastError || new Error('Could not create affiliate profile.');
}

function normalizeWallet(row, transactions, profile, req) {
  const rules = { signup_bonus_pkr: SIGNUP_BONUS_PKR, trial_days: TRIAL_DAYS };
  const code = cleanStr(profile?.referral_code || '', 40).toUpperCase();
  return {
    balance_pkr: Number(row?.balance_pkr) || 0,
    transactions: (Array.isArray(transactions) ? transactions : []).map(tx => ({
      id: tx.id,
      type: tx.type || 'credit',
      amount_pkr: Number(tx.amount_pkr) || 0,
      title: tx.title || 'Wallet transaction',
      note: tx.note || '',
      status: tx.status || 'completed',
      created_at: tx.created_at || null,
      meta: tx.meta && typeof tx.meta === 'object' ? tx.meta : {}
    })),
    trial: row?.trial_ends_at ? {
      started_at: row.trial_started_at || null,
      ends_at: row.trial_ends_at,
      days: TRIAL_DAYS
    } : null,
    referral_bonus_claimed: !!row?.referral_bonus_claimed,
    referral_code_used: row?.referral_code_used || null,
    first_paid_plan_free_available: !!row?.first_paid_plan_free_available,
    first_paid_plan_free_claimed: !!row?.first_paid_plan_free_claimed,
    referral_code: code,
    referral_link: referralLink(code, req),
    rules,
    source: 'database'
  };
}

export async function buildWalletView(sb, user, req) {
  const ensured = await sb.from('wallets').upsert(
    { user_id: user.id },
    { onConflict: 'user_id', ignoreDuplicates: true }
  );
  if (ensured.error) throw ensured.error;

  const [walletRes, txRes, profileRes] = await Promise.all([
    sb.from('wallets').select('*').eq('user_id', user.id).maybeSingle(),
    sb.from('wallet_transactions').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(100),
    sb.from('affiliate_profiles').select('*').eq('user_id', user.id).maybeSingle()
  ]);

  if (walletRes.error) throw walletRes.error;
  if (txRes.error) throw txRes.error;
  if (profileRes.error) throw profileRes.error;

  const profile = profileRes.data || await ensureAffiliateProfile(sb, user);
  return normalizeWallet(walletRes.data || {}, txRes.data || [], profile, req);
}
