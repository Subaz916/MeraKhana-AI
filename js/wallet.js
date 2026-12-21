import { fmtDate, escapeHtml } from './app.js';
import { PUBLIC_CONFIG } from './config.js';
import { supabase, isSupabaseConfigured } from './supabase-client.js';

const WALLET_KEY = 'merakhana_wallets';
const PENDING_REF_KEY = 'merakhana_pending_referral';
const DEPOSITS_KEY = 'merakhana_wallet_deposits';
export const TRIAL_DAYS = 3;
export const SIGNUP_BONUS_PKR = 20;
export const DEPOSIT_MIN_PKR = 100;
export const DEPOSIT_MAX_PKR = 1500;
export const WALLET_PAYMENT_METHOD = 'MeraKhana Wallet';

const DEFAULT_RULES = { signup_bonus_pkr: SIGNUP_BONUS_PKR, trial_days: TRIAL_DAYS };

function dbMode() {
  return Boolean(isSupabaseConfigured && !PUBLIC_CONFIG.DEMO_MODE);
}

function readStore() {
  try { return JSON.parse(localStorage.getItem(WALLET_KEY) || '{}') || {}; } catch { return {}; }
}

function writeStore(store) {
  try { localStorage.setItem(WALLET_KEY, JSON.stringify(store)); } catch {}
}

function readJsonKey(key, fallback) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '');
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch { return fallback; }
}

function writeJsonKey(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

function keyFor(sessionOrEmail) {
  const email = String(sessionOrEmail?.user?.email || sessionOrEmail?.email || sessionOrEmail || 'guest').toLowerCase().trim();
  return email || 'guest';
}

function ensureWallet(store, key) {
  if (!store[key]) store[key] = { balance_pkr: 0, transactions: [], trial: null, referral_bonus_claimed: false, first_paid_plan_free_claimed: false, referral_code_used: null };
  const w = store[key];
  if (!Array.isArray(w.transactions)) w.transactions = [];
  if (!Number.isFinite(Number(w.balance_pkr))) w.balance_pkr = 0;
  return w;
}

function uid(prefix = 'wtx') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function apiUrl(path) {
  const base = String(PUBLIC_CONFIG.API_BASE || '').replace(/\/+$/, '');
  return `${base}${path}`;
}

async function apiRequest(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (dbMode() && supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
    else {
      const err = new Error('Your session has expired. Please log in again.');
      err.status = 401;
      err.code = 'UNAUTHORIZED';
      throw err;
    }
  }
  const response = await fetch(apiUrl(path), { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(payload.error || payload.message || `Request failed (${response.status}).`);
    err.status = response.status;
    err.code = payload.code;
    throw err;
  }
  return payload;
}

export function walletDbMode() {
  return dbMode();
}

export async function walletApiRequest(path, options = {}) {
  return apiRequest(path, options);
}

function roundPkr(value) {
  return Math.max(0, Math.round((Number(value) || 0) * 100) / 100);
}

function normalizeState(input, fallback = {}) {
  const w = input?.wallet || input || {};
  const rules = w.rules && typeof w.rules === 'object' ? w.rules : DEFAULT_RULES;
  const transactions = Array.isArray(w.transactions) ? w.transactions : (Array.isArray(fallback.transactions) ? fallback.transactions : []);
  return {
    balance_pkr: Number(w.balance_pkr ?? fallback.balance_pkr) || 0,
    transactions: transactions.map(tx => ({
      id: tx.id || uid(),
      type: tx.type || 'credit',
      amount_pkr: Number(tx.amount_pkr) || 0,
      title: tx.title || 'Wallet transaction',
      note: tx.note || '',
      status: tx.status || 'completed',
      created_at: tx.created_at || null,
      meta: tx.meta && typeof tx.meta === 'object' ? tx.meta : {}
    })),
    trial: w.trial || fallback.trial || null,
    referral_bonus_claimed: Boolean(w.referral_bonus_claimed ?? fallback.referral_bonus_claimed),
    referral_code_used: w.referral_code_used || fallback.referral_code_used || null,
    first_paid_plan_free_available: Boolean(w.first_paid_plan_free_available ?? fallback.first_paid_plan_free_available),
    first_paid_plan_free_claimed: Boolean(w.first_paid_plan_free_claimed ?? fallback.first_paid_plan_free_claimed),
    referral_code: w.referral_code || fallback.referral_code || '',
    referral_link: w.referral_link || fallback.referral_link || '',
    rules,
    source: w.source || fallback.source || 'database'
  };
}

function cacheState(sessionOrEmail, state) {
  const store = readStore();
  const k = keyFor(sessionOrEmail);
  const w = ensureWallet(store, k);
  w.balance_pkr = Number(state.balance_pkr) || 0;
  w.transactions = Array.isArray(state.transactions) ? state.transactions : [];
  w.trial = state.trial || null;
  w.referral_bonus_claimed = !!state.referral_bonus_claimed;
  w.referral_code_used = state.referral_code_used || null;
  w.first_paid_plan_free_available = !!state.first_paid_plan_free_available;
  w.first_paid_plan_free_claimed = !!state.first_paid_plan_free_claimed;
  store[k] = w;
  writeStore(store);
}

function localState(sessionOrEmail, warning = '') {
  const state = normalizeState(getWallet(sessionOrEmail), { source: 'device', rules: DEFAULT_RULES });
  state.source = 'device';
  if (warning) state.warning = warning;
  return state;
}

export function getPendingReferralCode(sessionOrEmail) {
  const store = readJsonKey(PENDING_REF_KEY, {});
  return store[keyFor(sessionOrEmail)]?.code || null;
}

export function setPendingReferralCode(sessionOrEmail, code) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) return;
  const store = readJsonKey(PENDING_REF_KEY, {});
  store[keyFor(sessionOrEmail)] = { code: normalized, saved_at: new Date().toISOString() };
  writeJsonKey(PENDING_REF_KEY, store);
}

export function clearPendingReferralCode(sessionOrEmail) {
  const store = readJsonKey(PENDING_REF_KEY, {});
  delete store[keyFor(sessionOrEmail)];
  writeJsonKey(PENDING_REF_KEY, store);
}

export function getWallet(sessionOrEmail) {
  const store = readStore();
  const w = ensureWallet(store, keyFor(sessionOrEmail));
  writeStore(store);
  return w;
}

export function addWalletTransaction(sessionOrEmail, tx) {
  const store = readStore();
  const k = keyFor(sessionOrEmail);
  const w = ensureWallet(store, k);
  const amount = Number(tx.amount_pkr) || 0;
  const record = {
    id: uid('wtx'),
    type: tx.type || 'credit',
    amount_pkr: amount,
    title: tx.title || 'Wallet transaction',
    note: tx.note || '',
    status: tx.status || 'completed',
    created_at: new Date().toISOString(),
    meta: tx.meta || {}
  };
  w.transactions.unshift(record);
  w.balance_pkr = Math.max(0, Math.round((Number(w.balance_pkr) + amount) * 100) / 100);
  store[k] = w;
  writeStore(store);
  return record;
}

export function getWalletBalance(sessionOrEmail, state = null) {
  const w = state || getWallet(sessionOrEmail);
  return roundPkr(w.balance_pkr);
}

function readDeposits() {
  try {
    const value = JSON.parse(localStorage.getItem(DEPOSITS_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function writeDeposits(list) {
  try { localStorage.setItem(DEPOSITS_KEY, JSON.stringify(list.slice(0, 100))); } catch {}
}

export function getAllWalletDeposits() {
  return readDeposits().sort((a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0));
}

export function listWalletDeposits(sessionOrEmail) {
  const k = keyFor(sessionOrEmail);
  return readDeposits()
    .filter(d => String(d.email || d.key || '').toLowerCase() === k)
    .sort((a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0));
}

export function createWalletDeposit(sessionOrEmail, input = {}) {
  const k = keyFor(sessionOrEmail);
  const list = readDeposits();
  const record = {
    id: String(input.id || input.deposit_id || uid('dep')),
    deposit_id: String(input.deposit_id || input.id || ''),
    order_ref: String(input.order_ref || `WD-${uid('WD').toUpperCase()}`),
    email: k,
    key: k,
    amount_pkr: roundPkr(input.amount_pkr),
    payment_method: String(input.payment_method || 'Manual wallet'),
    account_id: String(input.account_id || ''),
    account_number: String(input.account_number || ''),
    account_title: String(input.account_title || ''),
    status: String(input.status || 'pending'),
    window_start: input.window_start || null,
    window_end: input.window_end || null,
    created_at: input.created_at || new Date().toISOString(),
    updated_at: input.updated_at || input.created_at || new Date().toISOString(),
    verified_at: input.verified_at || null,
    verified_by: input.verified_by || null,
    note: input.note || ''
  };
  const idx = list.findIndex(d => String(d.id) === record.id || String(d.order_ref) === record.order_ref);
  if (idx >= 0) list[idx] = { ...list[idx], ...record };
  else list.unshift(record);
  writeDeposits(list);
  return record;
}

export function updateWalletDeposit(sessionOrEmail, id, patch = {}) {
  const k = keyFor(sessionOrEmail);
  const list = readDeposits();
  const idx = list.findIndex(d => String(d.id) === String(id) || String(d.deposit_id) === String(id) || String(d.order_ref) === String(id));
  if (idx < 0) return null;
  list[idx] = { ...list[idx], ...patch, updated_at: new Date().toISOString() };
  writeDeposits(list);
  return list[idx];
}

export function spendWalletBalance(sessionOrEmail, { amount, order_ref, plan_id, plan_name, cycle, meta = {} } = {}) {
  const value = roundPkr(amount);
  if (value <= 0) throw new Error('Invalid wallet payment amount.');
  const w = getWallet(sessionOrEmail);
  const reference = `wallet_plan_payment:${order_ref || uid('pay')}`;
  const existing = (w.transactions || []).find(tx => tx?.meta?.reference_key === reference || tx?.meta?.order_ref === order_ref);
  if (existing) {
    return { ok: true, status: 'already_paid', balance_pkr: roundPkr(w.balance_pkr), transaction_reference: reference };
  }
  if (roundPkr(w.balance_pkr) < value) {
    const err = new Error('Not enough wallet balance. Deposit more, then try again.');
    err.code = 'INSUFFICIENT_FUNDS';
    err.status = 400;
    throw err;
  }
  const record = addWalletTransaction(sessionOrEmail, {
    type: 'debit',
    amount_pkr: -value,
    title: 'Plan payment',
    note: `${plan_name || 'Plan'} (${cycle || 'monthly'}) paid from wallet`,
    status: 'completed',
    meta: { ...meta, reference_key: reference, order_ref: order_ref || null, plan_id: plan_id || null, plan_name: plan_name || null, cycle: cycle || null, source: 'wallet_payment' }
  });
  return { ok: true, status: 'verified', balance_pkr: roundPkr(getWallet(sessionOrEmail).balance_pkr), transaction_reference: record.id || reference };
}

export function creditWalletDeposit(sessionOrEmail, { id, deposit_id, order_ref, amount, method, note, meta = {} } = {}) {
  const key = String(deposit_id || id || order_ref || uid('dep'));
  const reference = `wallet_deposit:${order_ref || key}`;
  const w = getWallet(sessionOrEmail);
  const existing = (w.transactions || []).find(tx => tx?.meta?.reference_key === reference || tx?.meta?.deposit_id === key);
  if (existing) {
    updateWalletDeposit(sessionOrEmail, key, { status: 'verified', verified_at: existing.created_at || new Date().toISOString(), note: note || '' });
    return { ok: true, status: 'already_credited', balance_pkr: roundPkr(w.balance_pkr) };
  }
  const record = addWalletTransaction(sessionOrEmail, {
    type: 'credit',
    amount_pkr: roundPkr(amount),
    title: 'Wallet deposit',
    note: note || `Deposit via ${method || 'manual payment'}`,
    status: 'completed',
    meta: { ...meta, reference_key: reference, deposit_id: key, order_ref: order_ref || null, method: method || null, source: 'wallet_deposit' }
  });
  updateWalletDeposit(sessionOrEmail, key, {
    status: 'verified',
    verified_at: new Date().toISOString(),
    verified_by: meta.verified_by || 'local',
    note: note || ''
  });
  return { ok: true, status: 'verified', balance_pkr: roundPkr(getWallet(sessionOrEmail).balance_pkr), transaction_reference: record.id };
}

export async function loadWalletState(sessionOrEmail) {
  if (!dbMode()) return localState(sessionOrEmail);
  try {
    const payload = await apiRequest('/api/wallet');
    const state = normalizeState(payload, { source: 'database', rules: DEFAULT_RULES });
    cacheState(sessionOrEmail, state);
    return state;
  } catch (err) {
    // Session expired / API missing / offline: fallback to local so UI still works.
    return localState(sessionOrEmail, err.status === 401 ? '' : (err.message || 'Offline fallback. Database wallet could not be reached.'));
  }
}

export async function claimReferralReward({ code, sessionOrEmail } = {}) {
  const normalized = String(code || '').trim().toUpperCase();

  if (!dbMode()) {
    const result = grantSignupReferralBonus({ newUserEmail: sessionOrEmail, referralCode: normalized || null });
    const state = localState(sessionOrEmail);
    return { ...result, wallet: state, source: 'device' };
  }

  try {
    const payload = await apiRequest('/api/referral-reward', {
      method: 'POST',
      body: JSON.stringify({ referral_code: normalized || '' })
    });
    const state = normalizeState(payload, { source: 'database', rules: DEFAULT_RULES });
    cacheState(sessionOrEmail, state);
    return {
      granted: !!payload.granted,
      reason: payload.reward?.status || null,
      wallet: state,
      source: 'database'
    };
  } catch (err) {
    // No valid session/API: fallback to local welcome bonus so trial still works.
    const result = grantSignupReferralBonus({ newUserEmail: sessionOrEmail, referralCode: normalized || null });
    const state = localState(sessionOrEmail, err.status === 401 ? '' : (err.message || ''));
    return { ...result, wallet: state, source: 'device', warning: err.message || '' };
  }
}

export function hasReferralBonus(sessionOrEmail, state = null) {
  return Boolean((state || getWallet(sessionOrEmail)).referral_bonus_claimed);
}

export function getTrialStatus(sessionOrEmail, state = null) {
  const w = state || getWallet(sessionOrEmail);
  const t = w.trial;
  if (!t?.ends_at) return { active: false, days_left: 0, ends_at: null, started_at: null };
  const end = Date.parse(t.ends_at);
  const active = !Number.isNaN(end) && end > Date.now();
  const daysLeft = active ? Math.max(0, Math.ceil((end - Date.now()) / (24 * 60 * 60 * 1000))) : 0;
  return { active, days_left: daysLeft, ends_at: t.ends_at, started_at: t.started_at || null };
}

export function ensureTrialForUser(sessionOrEmail, state = null) {
  const store = readStore();
  const k = keyFor(sessionOrEmail);
  const w = ensureWallet(store, k);
  const existingTrial = w.trial;
  if (existingTrial?.ends_at) {
    const end = Date.parse(existingTrial.ends_at);
    const isActive = !Number.isNaN(end) && end > Date.now();
    if (isActive) return existingTrial;
    // Trial expired - clear it so new benefits can be offered later, but don't auto-restart
    existingTrial.active = false;
    existingTrial.note = 'Trial ended';
  }
  // Auto-create 3-day trial only for new users with no prior trial history.
  if (!w.trial) {
    const start = new Date();
    const end = new Date(start.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
    w.trial = { active: true, started_at: start.toISOString(), ends_at: end.toISOString(), days: TRIAL_DAYS, note: '3-day trial active.' };
    if (!w.referral_bonus_claimed) {
      w.referral_bonus_claimed = true;
      w.balance_pkr = Math.max(0, Math.round((Number(w.balance_pkr) + SIGNUP_BONUS_PKR) * 100) / 100);
      w.transactions.unshift({
        id: uid('wtx'),
        type: 'credit',
        amount_pkr: SIGNUP_BONUS_PKR,
        title: 'Welcome bonus',
        note: 'Signup bonus + 3-day trial activated.',
        status: 'completed',
        created_at: start.toISOString(),
        meta: { source: 'auto_trial' }
      });
      if (!w.first_paid_plan_free_claimed) w.first_paid_plan_free_available = true;
    }
  }
  store[k] = w;
  writeStore(store);
  return w.trial || existingTrial || { active: false, days_left: 0, ends_at: null, started_at: null };
}

export function formatPKR(amount) {
  return `Rs ${Number(amount || 0).toLocaleString('en-PK')}`;
}

export function grantSignupReferralBonus({ newUserEmail, referrerEmail, referralCode }) {
  const code = String(referralCode || '').trim().toUpperCase();
  const store = readStore();
  const newKey = keyFor(newUserEmail);
  const newW = ensureWallet(store, newKey);

  // No-code signup still gets welcome trial/bonus once.
  if (!code) {
    if (newW.referral_bonus_claimed) return { granted: false, reason: 'already_claimed' };
    newW.referral_bonus_claimed = true;
    newW.referral_code_used = null;
    newW.transactions.unshift({
      id: uid('wtx'),
      type: 'credit',
      amount_pkr: SIGNUP_BONUS_PKR,
      title: 'Welcome bonus',
      note: 'Signup bonus and 3-day trial activated.',
      status: 'completed',
      created_at: new Date().toISOString(),
      meta: { source: 'welcome' }
    });
    newW.balance_pkr = Math.max(0, Math.round((Number(newW.balance_pkr) + SIGNUP_BONUS_PKR) * 100) / 100);
    if (!newW.trial) {
      const start = new Date();
      const end = new Date(start.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
      newW.trial = { active: true, started_at: start.toISOString(), ends_at: end.toISOString(), days: TRIAL_DAYS, note: '3-day trial started.' };
    }
    if (!newW.first_paid_plan_free_claimed) newW.first_paid_plan_free_available = true;
    store[newKey] = newW;
    writeStore(store);
    return { granted: true, bonus_pkr: SIGNUP_BONUS_PKR, trial_days: TRIAL_DAYS, reason: 'welcome_bonus' };
  }

  if (newW.referral_bonus_claimed) return { granted: false, reason: 'already_claimed' };

  newW.referral_bonus_claimed = true;
  newW.referral_code_used = code;
  newW.transactions.unshift({
    id: uid('wtx'),
    type: 'credit',
    amount_pkr: SIGNUP_BONUS_PKR,
    title: 'Signup referral bonus',
    note: `Used referral code ${code}`,
    status: 'completed',
    created_at: new Date().toISOString(),
    meta: { referral_code: code, referrer_email: keyFor(referrerEmail || '') }
  });
  newW.balance_pkr = Math.max(0, Math.round((Number(newW.balance_pkr) + SIGNUP_BONUS_PKR) * 100) / 100);

  if (!newW.trial) {
    const start = new Date();
    const end = new Date(start.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
    newW.trial = {
      active: true,
      started_at: start.toISOString(),
      ends_at: end.toISOString(),
      days: TRIAL_DAYS,
      note: '3-day trial started. First paid plan free eligibility unlocked.'
    };
  }
  // mark free-plan voucher as available (one-time)
  if (newW.first_paid_plan_free_claimed === false && !newW.first_paid_plan_free_available) {
    newW.first_paid_plan_free_available = true;
  }
  store[newKey] = newW;

  const refKey = keyFor(referrerEmail || '');
  if (refKey && refKey !== 'guest' && refKey !== newKey) {
    const refW = ensureWallet(store, refKey);
    refW.transactions.unshift({
      id: uid('wtx'),
      type: 'credit',
      amount_pkr: SIGNUP_BONUS_PKR,
      title: 'Referral signup bonus',
      note: `New signup used your code: ${newKey}`,
      status: 'completed',
      created_at: new Date().toISOString(),
      meta: { referred_email: newKey, referral_code: code }
    });
    refW.balance_pkr = Math.max(0, Math.round((Number(refW.balance_pkr) + SIGNUP_BONUS_PKR) * 100) / 100);
    store[refKey] = refW;
  }

  writeStore(store);
  return { granted: true, bonus_pkr: SIGNUP_BONUS_PKR, trial_days: TRIAL_DAYS, reason: 'referral_bonus' };
}

export function markFirstPaidPlanFreeClaimed(sessionOrEmail, meta = {}) {
  const store = readStore();
  const k = keyFor(sessionOrEmail);
  const w = ensureWallet(store, k);
  if (!w.first_paid_plan_free_available || w.first_paid_plan_free_claimed) return false;
  w.first_paid_plan_free_available = false;
  w.first_paid_plan_free_claimed = true;
  w.transactions.unshift({
    id: uid('wtx'),
    type: 'debit',
    amount_pkr: 0,
    title: 'First paid plan free applied',
    note: meta.note || 'Free first paid plan voucher used.',
    status: 'completed',
    created_at: new Date().toISOString(),
    meta
  });
  store[k] = w;
  writeStore(store);
  return true;
}

export function renderWalletCard(sessionOrEmail, state = null) {
  const w = state || getWallet(sessionOrEmail);
  const trial = getTrialStatus(sessionOrEmail, w);
  const rules = w.rules || DEFAULT_RULES;
  const bonus = Number(rules.signup_bonus_pkr) || SIGNUP_BONUS_PKR;
  const trialDays = Number(rules.trial_days) || TRIAL_DAYS;
  const txRows = (w.transactions || []).slice(0, 30).map(tx => `
    <tr>
      <td>${fmtDate(tx.created_at)}<span class="tx-meta">${escapeHtml(tx.id)}</span></td>
      <td>${escapeHtml(tx.title)}${tx.note ? `<span class="tx-meta">${escapeHtml(tx.note)}</span>` : ''}</td>
      <td><span class="tx-status ${tx.type === 'credit' ? 'verified' : 'pending'}">${tx.type === 'credit' ? '+' : '-'} ${escapeHtml(formatPKR(Math.abs(Number(tx.amount_pkr) || 0)))}</span></td>
      <td><span class="tx-status ${escapeHtml(tx.status || 'completed')}">${escapeHtml(tx.status || 'completed')}</span></td>
    </tr>`).join('') || `<tr><td colspan="4" class="wallet-empty">No wallet transactions yet.</td></tr>`;

  const trialHtml = trial.active
    ? `<div class="notice notice-success" style="margin-top:14px;"><span class="notice-icon">??</span><div><strong>${trialDays}-day trial active:</strong> ${trial.days_left} day(s) left. Ends ${fmtDate(trial.ends_at)}. First paid plan free eligibility: <strong>${w.first_paid_plan_free_available ? 'Available' : (w.first_paid_plan_free_claimed ? 'Used' : 'Locked')}</strong>.</div></div>`
    : (w.trial?.ends_at
      ? `<div class="notice" style="margin-top:14px;"><span class="notice-icon">?</span><div>Trial ended on ${fmtDate(w.trial.ends_at)}. First paid plan free eligibility: <strong>${w.first_paid_plan_free_available ? 'Available' : (w.first_paid_plan_free_claimed ? 'Used' : 'Not available')}</strong>.</div></div>`
      : `<div class="notice" style="margin-top:14px;"><span class="notice-icon">??</span><div><strong>${escapeHtml(formatPKR(bonus))}</strong> signup bonus + <strong>${trialDays}-day trial</strong> available for all new users (with or without referral code). Enter a code to reward the referrer too.</div></div>`);

  const sourceNote = w.source === 'database'
    ? 'Referral bonus and rewards saved to your account.'
    : 'Offline fallback. Wallet values on this device may be out of date.';
  const warning = w.warning
    ? `<div class="notice notice-error" style="margin-bottom:14px;"><span class="notice-icon">!</span><div>${escapeHtml(w.warning)}</div></div>`
    : '';

  return `${warning}
    <div class="wallet-grid-2">
      <div class="card card-pad">
        <div class="card-header">
          <div><h2 class="card-title">Wallet balance</h2><p class="card-sub">${sourceNote}</p></div>
          <span class="plan-status-badge">${escapeHtml(formatPKR(w.balance_pkr))}</span>
        </div>
        <div class="wallet-balance-inline">${escapeHtml(formatPKR(w.balance_pkr))}</div>
        <p class="muted" style="margin-top:10px;">Use this balance to pay for plans on the pricing page. Deposit range: <strong>${escapeHtml(formatPKR(DEPOSIT_MIN_PKR))}</strong> to <strong>${escapeHtml(formatPKR(DEPOSIT_MAX_PKR))}</strong> per deposit.</p>
        ${trialHtml}
      </div>
      <div class="card card-pad">
        <div class="card-header"><div><h2 class="card-title">How wallet works</h2><p class="card-sub">Simple rules.</p></div></div>
        <div class="wallet-list">
          <div class="wallet-list-row"><div><strong>Deposit balance</strong><span class="meta">Pay any method, then verify screenshot. ${escapeHtml(formatPKR(DEPOSIT_MIN_PKR))} minimum, ${escapeHtml(formatPKR(DEPOSIT_MAX_PKR))} maximum.</span></div><span class="tx-status pending">Step 1</span></div>
          <div class="wallet-list-row"><div><strong>Share referral code</strong><span class="meta">Copy your code/link from this page.</span></div><span class="tx-status verified">Step 2</span></div>
          <div class="wallet-list-row"><div><strong>Friend signs up</strong><span class="meta">They enter code on signup (or use your invite link).</span></div><span class="tx-status pending">Step 3</span></div>
          <div class="wallet-list-row"><div><strong>Bonus credited</strong><span class="meta">Both accounts receive ${escapeHtml(formatPKR(bonus))} wallet bonus.</span></div><span class="tx-status verified">+${escapeHtml(formatPKR(bonus))}</span></div>
          <div class="wallet-list-row"><div><strong>${trialDays}-day trial starts</strong><span class="meta">New referred user gets ${trialDays}-day trial + first paid plan free eligibility.</span></div><span class="tx-status verified">${trialDays} days</span></div>
          <div class="wallet-list-row"><div><strong>Pay for a plan</strong><span class="meta">Choose MeraKhana Wallet at checkout. Full amount is deducted instantly.</span></div><span class="tx-status verified">Instant</span></div>
        </div>
      </div>
    </div>
    <div class="card card-pad">
      <div class="card-header"><div><h2 class="card-title">Wallet transactions</h2><p class="card-sub">Credits, bonuses, and wallet activity.</p></div><span class="tx-count">${(w.transactions || []).length}</span></div>
      <div class="tx-wrap"><table class="tx-table"><thead><tr><th>Date</th><th>Details</th><th>Amount</th><th>Status</th></tr></thead><tbody>${txRows}</tbody></table></div>
    </div>`;
}
