// js/affiliate.js
// Affiliate program: referral codes, link tracking, conversions.
// Works with Supabase (affiliate_profiles, affiliate_clicks, affiliate_conversions)
// and falls back to localStorage in demo/local mode.

import { supabase, isSupabaseConfigured } from './supabase-client.js';
import { getCurrentUser, isDemoMode } from './auth.js';
import { fmtDate, escapeHtml } from './app.js';
import { PUBLIC_CONFIG } from './config.js';

const DEMO_AFFILIATES_KEY = 'merakhana_affiliates';
const DEMO_CLICKS_KEY = 'merakhana_affiliate_clicks';
const DEMO_CONVERSIONS_KEY = 'merakhana_affiliate_conversions';
const DEMO_REF_KEY = 'merakhana_referral';

const DEFAULT_COMMISSION_RATE = 10.00; // percent

function readList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function writeList(key, list, max = 500) {
  try { localStorage.setItem(key, JSON.stringify(list.slice(0, max))); } catch {}
}

function readDemoUsers() {
  try { return JSON.parse(localStorage.getItem('nutriscan_demo_users') || '[]'); } catch { return []; }
}

export function generateReferralCode(userId, email) {
  const base = String(email || userId || 'user').split('@')[0].replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 8) || 'MK';
  const suffix = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `${base}${suffix}`;
}

export function getAppBaseUrl() {
  const configured = String(PUBLIC_CONFIG.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const origin = location.origin && location.origin !== 'null' ? location.origin : 'https://merakhana.site';
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return 'https://merakhana.site';
  const path = location.pathname.replace(/[^/]*$/, '');
  return `${origin}${path}`.replace(/\/+$/, '');
}

export function getReferralLink(code) {
  return `${getAppBaseUrl()}/signup.html?ref=${encodeURIComponent(code)}`;
}

export function captureReferralFromUrl() {
  const ref = new URLSearchParams(location.search).get('ref');
  if (!ref) return null;
  const record = { code: String(ref).trim().toUpperCase(), captured_at: new Date().toISOString(), landing: location.pathname.split('/').pop() || 'index.html' };
  try { localStorage.setItem(DEMO_REF_KEY, JSON.stringify(record)); } catch {}
  return record;
}

export function getSavedReferral() {
  try { return JSON.parse(localStorage.getItem(DEMO_REF_KEY) || 'null'); } catch { return null; }
}

export function clearSavedReferral() {
  try { localStorage.removeItem(DEMO_REF_KEY); } catch {}
}

function sb() {
  return isSupabaseConfigured ? supabase : null;
}

async function apiFetch(path, options = {}) {
  const base = String(PUBLIC_CONFIG.API_BASE || '').replace(/\/+$/, '');
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${base}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || payload.message || `Request failed (${response.status}).`);
  return payload;
}

function findLocalAffiliateByUser(userId) {
  const list = readList(DEMO_AFFILIATES_KEY);
  return list.find(a => String(a.user_id) === String(userId)) || null;
}

function upsertLocalAffiliateProfile(profile) {
  const list = readList(DEMO_AFFILIATES_KEY);
  const idx = list.findIndex(a => String(a.user_id) === String(profile.user_id));
  if (idx >= 0) list[idx] = { ...list[idx], ...profile };
  else list.push(profile);
  writeList(DEMO_AFFILIATES_KEY, list);
  return list.find(a => String(a.user_id) === String(profile.user_id)) || profile;
}

function makeLocalAffiliateProfile(u, code, referredBy = null) {
  return {
    id: 'local_aff_' + String(u.id),
    user_id: u.id,
    email: u.email || '',
    full_name: (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || '',
    referral_code: code,
    referred_by: referredBy,
    commission_rate: DEFAULT_COMMISSION_RATE,
    total_earned: 0,
    total_paid: 0,
    total_referrals: 0,
    active_referrals: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
}

export async function getAffiliateProfile(user) {
  const u = user || await getCurrentUser();
  if (!u) return null;

  const local = findLocalAffiliateByUser(u.id);

  if (isDemoMode()) return local;

  if (supabase) {
    try {
      const payload = await apiFetch('/api/affiliate');
      if (payload.profile) {
        upsertLocalAffiliateProfile({ ...payload.profile, email: u.email || payload.profile.email || '', full_name: (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || payload.profile.full_name || '' });
        return { ...local, ...payload.profile };
      }
    } catch {}
  }

  const client = sb();
  if (!client) return local;
  try {
    const { data, error } = await client.from('affiliate_profiles').select('*').eq('user_id', u.id).maybeSingle();
    if (!error && data) {
      upsertLocalAffiliateProfile({ ...data, email: u.email || data.email || '', full_name: (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || data.full_name || '' });
      return { ...local, ...data };
    }
  } catch {}
  return local;
}

function findDemoAffiliateByCode(code) {
  const list = readList(DEMO_AFFILIATES_KEY);
  return list.find(a => String(a.referral_code).toUpperCase() === String(code).toUpperCase()) || null;
}

export async function resolveReferralCode(code) {
  if (!code) return null;
  const local = findDemoAffiliateByCode(code);
  if (isDemoMode() || local) return local;
  const client = sb();
  if (!client) return null;
  try {
    const { data } = await client.from('affiliate_profiles').select('user_id, referral_code').eq('referral_code', String(code).toUpperCase()).maybeSingle();
    return data || local;
  } catch { return local; }
}

export async function ensureAffiliateProfile(user, referredByCode = null) {
  const u = user || await getCurrentUser();
  if (!u) return null;
  const existing = await getAffiliateProfile(u);
  if (existing?.referral_code) return existing;

  let referredBy = null;
  if (referredByCode) {
    const ref = await resolveReferralCode(referredByCode);
    if (ref && String(ref.user_id) !== String(u.id)) referredBy = ref.user_id;
  }

  if (isDemoMode()) {
    const code = generateReferralCode(u.id, u.email);
    return upsertLocalAffiliateProfile(makeLocalAffiliateProfile(u, code, referredBy));
  }

  if (supabase) {
    try {
      const payload = await apiFetch('/api/affiliate');
      if (payload.profile) {
        return upsertLocalAffiliateProfile({ ...payload.profile, email: u.email || payload.profile.email || '', full_name: (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || payload.profile.full_name || '' });
      }
    } catch {}
  }


  const code = generateReferralCode(u.id, u.email);
  return upsertLocalAffiliateProfile(makeLocalAffiliateProfile(u, code, referredBy));
}

export async function trackReferralClick(code) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) return;

  if (isDemoMode()) {
    const ref = findDemoAffiliateByCode(normalized);
    if (!ref) return;
    const clicks = readList(DEMO_CLICKS_KEY);
    const recent = clicks.find(c => c.referral_code === normalized && (Date.now() - Date.parse(c.clicked_at || 0)) < 30 * 60 * 1000);
    if (recent) return;
    clicks.push({
      id: 'demo_click_' + Date.now(),
      affiliate_user_id: ref.user_id,
      referred_user_id: null,
      referral_code: normalized,
      clicked_at: new Date().toISOString(),
      converted: false,
      landing: location.pathname.split('/').pop() || ''
    });
    writeList(DEMO_CLICKS_KEY, clicks);
    return;
  }

  const base = String(PUBLIC_CONFIG.API_BASE || '').replace(/\/+$/, '');
  try {
    await fetch(`${base}/api/affiliate-click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referral_code: normalized })
    });
  } catch {}
}

export async function recordAffiliateConversion(order) {
  const saved = getSavedReferral();
  if (!saved?.code || !order?.id) return null;
  const ref = await resolveReferralCode(saved.code);
  if (!ref) return null;

  const referredUserId = order.user_id || order.email || 'guest';
  const amount = Number(order.price_pkr) || 0;
  const commissionAmount = Math.round((amount * DEFAULT_COMMISSION_RATE) / 100);

  if (isDemoMode()) {
    const conversions = readList(DEMO_CONVERSIONS_KEY);
    if (conversions.some(c => c.order_id === order.id)) return conversions.find(c => c.order_id === order.id);
    const record = {
      id: 'demo_conv_' + Date.now(),
      order_id: order.id,
      affiliate_user_id: ref.user_id,
      referred_user_id: referredUserId,
      referred_email: order.email || '',
      referral_code: String(saved.code).toUpperCase(),
      commission_amount: commissionAmount,
      order_amount: amount,
      plan_id: order.plan_id || null,
      plan_name: order.plan_name || null,
      cycle: order.cycle || null,
      status: 'verified',
      created_at: new Date().toISOString(),
      verified_at: order.verified_at || new Date().toISOString()
    };
    conversions.push(record);
    writeList(DEMO_CONVERSIONS_KEY, conversions);

    const affs = readList(DEMO_AFFILIATES_KEY);
    const idx = affs.findIndex(a => String(a.user_id) === String(ref.user_id));
    if (idx >= 0) {
      affs[idx].total_referrals = Number(affs[idx].total_referrals || 0) + 1;
      affs[idx].active_referrals = Number(affs[idx].active_referrals || 0) + 1;
      affs[idx].total_earned = Number(affs[idx].total_earned || 0) + commissionAmount;
      affs[idx].updated_at = new Date().toISOString();
      writeList(DEMO_AFFILIATES_KEY, affs);
    }

    // mark clicks converted
    const clicks = readList(DEMO_CLICKS_KEY);
    let marked = false;
    for (const c of clicks) {
      if (!marked && String(c.referral_code).toUpperCase() === String(saved.code).toUpperCase() && !c.converted) {
        c.converted = true; c.converted_at = new Date().toISOString(); c.referred_user_id = referredUserId; marked = true;
      }
    }
    if (marked) writeList(DEMO_CLICKS_KEY, clicks);

    clearSavedReferral();
    return record;
  }

  const client = sb();
  if (!client) return null;
  const { data } = await client.from('affiliate_conversions').insert({
    affiliate_user_id: ref.user_id,
    referred_user_id: referredUserId,
    referral_code: String(saved.code).toUpperCase(),
    commission_amount: commissionAmount,
    order_amount: amount,
    plan_id: order.plan_id || null,
    cycle: order.cycle || null,
    status: 'verified',
    verified_at: order.verified_at || new Date().toISOString()
  }).select().single();

  if (data) {
    // best-effort totals update
    const profile = await getAffiliateProfile({ id: ref.user_id });
    if (profile) {
      await client.from('affiliate_profiles').update({
        total_referrals: Number(profile.total_referrals || 0) + 1,
        active_referrals: Number(profile.active_referrals || 0) + 1,
        total_earned: Number(profile.total_earned || 0) + commissionAmount,
        updated_at: new Date().toISOString()
      }).eq('user_id', ref.user_id);
    }
    clearSavedReferral();
  }
  return data || null;
}

export async function getMyAffiliateStats(user) {
  const profile = await getAffiliateProfile(user);
  if (!profile) return null;

  if (isDemoMode()) {
    const clicks = readList(DEMO_CLICKS_KEY).filter(c => String(c.affiliate_user_id) === String(profile.user_id));
    const conversions = readList(DEMO_CONVERSIONS_KEY).filter(c => String(c.affiliate_user_id) === String(profile.user_id));
    const pending = conversions.filter(c => c.status === 'pending').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
    const verified = conversions.filter(c => c.status === 'verified' || c.status === 'paid').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
    return {
      ...profile,
      total_clicks: clicks.length,
      total_conversions: conversions.length,
      pending_commission: pending,
      verified_commission: verified,
      conversion_rate: clicks.length > 0 ? Math.round((conversions.length / clicks.length) * 100) : 0,
      conversions
    };
  }

  const client = sb();
  if (!client) return profile;
  const [{ count: clickCount }, { data: conversions }] = await Promise.all([
    client.from('affiliate_clicks').select('id', { count: 'exact', head: true }).eq('affiliate_user_id', profile.user_id),
    client.from('affiliate_conversions').select('*').eq('affiliate_user_id', profile.user_id).order('created_at', { ascending: false })
  ]);
  const convs = conversions || [];
  const pending = convs.filter(c => c.status === 'pending').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
  const verified = convs.filter(c => c.status === 'verified' || c.status === 'paid').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
  return {
    ...profile,
    total_clicks: clickCount || 0,
    total_conversions: convs.length,
    pending_commission: pending,
    verified_commission: verified,
    conversion_rate: (clickCount || 0) > 0 ? Math.round((convs.length / (clickCount || 0)) * 100) : 0,
    conversions: convs
  };
}

export async function getAllAffiliates() {
  if (isDemoMode()) {
    const affs = readList(DEMO_AFFILIATES_KEY);
    const clicks = readList(DEMO_CLICKS_KEY);
    const convs = readList(DEMO_CONVERSIONS_KEY);
    return affs.map(a => {
      const aClicks = clicks.filter(c => String(c.affiliate_user_id) === String(a.user_id));
      const aConvs = convs.filter(c => String(c.affiliate_user_id) === String(a.user_id));
      return {
        ...a,
        total_clicks: aClicks.length,
        total_conversions: aConvs.length,
        verified_commission: aConvs.filter(c => c.status === 'verified' || c.status === 'paid').reduce((s,c)=>s+(Number(c.commission_amount)||0),0)
      };
    }).sort((a,b)=> (Date.parse(b.created_at||0)||0)-(Date.parse(a.created_at||0)||0));
  }
  const client = sb();
  if (!client) return [];
  const { data } = await client.from('affiliate_profiles').select('*, profiles(email, full_name, created_at)').order('created_at', { ascending: false });
  return data || [];
}

export async function getAllUsers() {
  if (isDemoMode()) {
    const users = readDemoUsers();
    return users.map(u => ({
      id: u.id,
      email: u.email,
      full_name: (u.user_metadata && u.user_metadata.full_name) || '',
      created_at: u.created_at || '',
      role: 'user'
    }));
  }
  const client = sb();
  if (!client) return [];
  const { data } = await client.from('profiles').select('id, email, full_name, role, created_at').order('created_at', { ascending: false });
  return data || [];
}

function readOrders() {
  try { return JSON.parse(localStorage.getItem('merakhana_orders') || '[]'); } catch { return []; }
}
function readRequests() {
  try { return JSON.parse(localStorage.getItem('merakhana_plan_requests') || '[]'); } catch { return []; }
}

export function getAllPaymentsLocal() {
  const byId = new Map();
  for (const o of readOrders()) if (o?.id) byId.set(o.id, o);
  for (const r of readRequests()) if (r?.id) byId.set(r.id, { ...(byId.get(r.id) || {}), ...r });
  return [...byId.values()].sort((a,b)=>(Date.parse(b.verified_at||b.created_at||0)||0)-(Date.parse(a.verified_at||a.created_at||0)||0));
}

export async function getAdminStats() {
  const users = await getAllUsers();
  const affs = await getAllAffiliates();
  const payments = getAllPaymentsLocal();
  const verified = payments.filter(p => p.status === 'verified');
  const totalRevenue = verified.reduce((s, p) => s + (Number(p.price_pkr) || 0), 0);
  const clicks = readList(DEMO_CLICKS_KEY);
  const convs = readList(DEMO_CONVERSIONS_KEY);
  const pendingCommission = convs.filter(c => c.status === 'pending').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);
  const paidCommission = convs.filter(c => c.status === 'verified' || c.status === 'paid').reduce((s, c) => s + (Number(c.commission_amount) || 0), 0);

  const activeIds = new Set();
  for (const p of payments) {
    const status = String(p.status || '').toLowerCase();
    if (status !== 'verified' && status !== 'pending') continue;
    if (p.user_id) activeIds.add(`id:${String(p.user_id)}`);
    else if (p.email) activeIds.add(`email:${String(p.email).toLowerCase()}`);
  }
  // fallback: if no payment signals, count registered users as active
  const activeUsers = activeIds.size > 0 ? activeIds.size : users.length;

  return {
    total_users: users.length,
    active_users: activeUsers,
    total_affiliates: affs.length,
    total_clicks: clicks.length,
    total_conversions: convs.length,
    total_payments: payments.length,
    verified_payments: verified.length,
    total_revenue_pkr: totalRevenue,
    total_commission_pkr: paidCommission,
    pending_commission_pkr: pendingCommission,
    users,
    affiliates: affs,
    payments
  };
}

export function formatPKR(amount) {
  const n = Number(amount) || 0;
  return `Rs ${n.toLocaleString('en-PK')}`;
}

export function maskEmail(email) {
  const e = String(email || '');
  const [name, domain] = e.split('@');
  if (!domain) return e;
  const head = name.slice(0, 2);
  return `${head}${'*'.repeat(Math.max(2, name.length - 2))}@${domain}`;
}
