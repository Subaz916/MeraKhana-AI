import { initShell, showToast, escapeHtml, fmtDate, setButtonLoading } from './app.js';
import { getSession, applyUserToShell, wireLogoutButtons, setDemoUser } from './auth.js';
import { getAllWalletDeposits, creditWalletDeposit, updateWalletDeposit } from './wallet.js';
import { PUBLIC_CONFIG } from './config.js';

initShell();

const TOKEN_KEY = 'merakhana_admin_token';
let adminToken = '';
let unlocked = false;

function readJson(key, fallback) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '');
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

function emailOf(item) {
  return String(item?.email || item?.referred_email || '').toLowerCase();
}

function formatPKR(amount) {
  const n = Number(amount) || 0;
  return `Rs ${n.toLocaleString('en-PK')}`;
}

function getLocalUsers() {
  return readJson('nutriscan_demo_users', []).map(u => ({
    id: u.id,
    email: u.email,
    full_name: (u.user_metadata && u.user_metadata.full_name) || '',
    created_at: u.created_at || '',
    role: (u.email || '').toLowerCase() === 'subhandaraz90@gmail.com' ? 'admin' : 'user'
  }));
}

function getLocalPayments() {
  const byId = new Map();
  for (const order of readJson('merakhana_orders', [])) if (order?.id) byId.set(order.id, order);
  for (const request of readJson('merakhana_plan_requests', [])) {
    if (!request?.id) continue;
    byId.set(request.id, { ...(byId.get(request.id) || {}), ...request });
  }
  return [...byId.values()].sort((a, b) => (Date.parse(b.verified_at || b.created_at || 0) || 0) - (Date.parse(a.verified_at || a.created_at || 0) || 0));
}

function getLocalAffiliates() {
  const clicks = readJson('merakhana_affiliate_clicks', []);
  const conversions = readJson('merakhana_affiliate_conversions', []);
  return readJson('merakhana_affiliates', []).map(a => {
    const ownClicks = clicks.filter(c => String(c.affiliate_user_id) === String(a.user_id));
    const ownConversions = conversions.filter(c => String(c.affiliate_user_id) === String(a.user_id));
    return {
      ...a,
      total_clicks: ownClicks.length,
      total_conversions: ownConversions.length,
      verified_commission: ownConversions.filter(c => ['verified', 'paid'].includes(String(c.status || ''))).reduce((sum, c) => sum + (Number(c.commission_amount) || 0), 0)
    };
  });
}

function getLocalStats() {
  const users = getLocalUsers();
  const payments = getLocalPayments();
  const affiliates = getLocalAffiliates();
  const conversions = readJson('merakhana_affiliate_conversions', []);
  const clicks = readJson('merakhana_affiliate_clicks', []);
  const verified = payments.filter(p => String(p.status || '').toLowerCase() === 'verified');
  const activeIds = new Set();
  for (const payment of payments) {
    const status = String(payment.status || '').toLowerCase();
    if (!['verified', 'pending'].includes(status)) continue;
    if (payment.user_id) activeIds.add(`id:${String(payment.user_id)}`);
    else if (payment.email) activeIds.add(`email:${String(payment.email).toLowerCase()}`);
  }
  return {
    total_users: users.length,
    active_users: activeIds.size || users.length,
    total_affiliates: affiliates.length,
    total_clicks: clicks.length,
    total_conversions: conversions.length,
    verified_payments: verified.length,
    total_revenue_pkr: verified.reduce((sum, p) => sum + (Number(p.price_pkr) || 0), 0),
    total_commission_pkr: conversions.filter(c => ['verified', 'paid'].includes(String(c.status || ''))).reduce((sum, c) => sum + (Number(c.commission_amount) || 0), 0),
    users,
    payments,
    affiliates
  };
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

async function adminApi(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
  const base = String(PUBLIC_CONFIG.API_BASE || '').replace(/\/+$/, '');
  const response = await fetch(`${base}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || payload.message || `Admin request failed (${response.status}).`);
    error.status = response.status;
    error.code = payload.code;
    throw error;
  }
  return payload;
}

function statusLabel(status) {
  const s = String(status || 'pending').toLowerCase();
  const cls = ['verified', 'completed'].includes(s) ? 'verified' : (['expired', 'cancelled', 'rejected', 'failed'].includes(s) ? 'expired' : 'pending');
  return `<span class="tx-status ${cls}">${escapeHtml(s.charAt(0).toUpperCase() + s.slice(1))}</span>`;
}

function renderLogin() {
  const box = document.getElementById('adminLogin');
  const content = document.getElementById('adminContent');
  if (!box || !content) return;
  box.hidden = false;
  content.hidden = true;
  box.innerHTML = `
    <div class="card-header"><div><h2 class="card-title">Admin login</h2><p class="card-sub">Enter admin password to open this panel.</p></div></div>
    <div class="admin-login-box">
      <label class="field-label" for="adminPassword" style="margin-bottom:6px;">Admin password</label>
      <input class="form-input" id="adminPassword" type="password" autocomplete="current-password" placeholder="Enter admin password">
      <p class="form-error" id="adminLoginError" role="alert"></p>
      <button class="btn btn-primary" id="adminLoginBtn" type="button">Unlock admin panel</button>
    </div>`;

  const submit = async () => {
    const btn = document.getElementById('adminLoginBtn');
    const error = document.getElementById('adminLoginError');
    const password = document.getElementById('adminPassword')?.value || '';
    if (error) error.textContent = '';
    setButtonLoading(btn, true, 'Checking...');
    try {
      const payload = await adminApi('/api/admin-auth', { method: 'POST', body: JSON.stringify({ password }) });
      adminToken = String(payload.token || '');
      try { sessionStorage.setItem(TOKEN_KEY, adminToken); } catch {}
      unlock();
      showToast('Admin panel unlocked.', 'success');
    } catch (err) {
      if (error) error.textContent = err.message || 'Admin login failed.';
      showToast(err.message || 'Admin login failed.', 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  };

  document.getElementById('adminLoginBtn')?.addEventListener('click', submit);
  document.getElementById('adminPassword')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit();
  });
}

async function verifyAdminSession() {
  adminToken = sessionStorage.getItem(TOKEN_KEY) || '';
  if (!adminToken) return false;
  try {
    await adminApi('/api/admin-auth', { method: 'GET' });
    return true;
  } catch {
    adminToken = '';
    try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
    return false;
  }
}

function unlock() {
  unlocked = true;
  const box = document.getElementById('adminLogin');
  const content = document.getElementById('adminContent');
  if (box) box.hidden = true;
  if (content) content.hidden = false;
  load().catch((err) => {
    const guard = document.getElementById('adminGuard');
    if (guard) {
      guard.style.display = 'block';
      guard.textContent = err.message || 'Admin data could not load.';
    }
  });
}

function renderUsers(users) {
  const body = document.getElementById('usersTableBody');
  const rows = (users || []).map(u => `
    <tr>
      <td>${escapeHtml(u.full_name || '—')}</td>
      <td>${escapeHtml(u.email || '—')}</td>
      <td><span class="tx-status ${u.role === 'admin' ? 'verified' : 'pending'}">${escapeHtml(u.role || 'user')}</span></td>
      <td>${u.created_at ? fmtDate(u.created_at) : '—'}</td>
      <td><div class="admin-actions"><button class="btn btn-outline btn-sm" type="button" data-terminate-user="${escapeHtml(u.email || '')}" data-user-id="${escapeHtml(u.id || '')}">Terminate</button></div></td>
    </tr>`).join('');
  body.innerHTML = rows || '<tr><td colspan="5" class="tx-empty">No users found.</td></tr>';
  setText('usersCount', String((users || []).length));
}

function renderPayments(payments) {
  const body = document.getElementById('paymentsTableBody');
  const rows = (payments || []).map(p => {
    const when = p.verified_at || p.created_at;
    const user = p.email || p.name || 'Guest';
    const amount = Number.isFinite(Number(p.price_pkr)) ? formatPKR(p.price_pkr) : '—';
    const method = p?.transaction?.payment_app || p?.account?.name || 'Wallet';
    return `
      <tr>
        <td>${when ? fmtDate(when) : '—'}<span class="tx-meta">${escapeHtml(p.id || '')}</span></td>
        <td>${escapeHtml(user)}</td>
        <td>${escapeHtml(p.plan_name || p.plan_id || 'Plan')}<span class="tx-meta">${escapeHtml(p.cycle || 'monthly')}</span></td>
        <td>${escapeHtml(amount)}</td>
        <td>${escapeHtml(method)}</td>
        <td>${statusLabel(p.status)}</td>
      </tr>`;
  }).join('');
  body.innerHTML = rows || '<tr><td colspan="6" class="tx-empty">No payments yet.</td></tr>';
  setText('paymentsCount', String((payments || []).length));
}

function renderAffiliates(affiliates) {
  const body = document.getElementById('affiliatesTableBody');
  const rows = (affiliates || []).map(a => {
    const who = a.full_name || a.email || a.user_id || 'Affiliate';
    const email = a.email ? `<span class="tx-meta">${escapeHtml(a.email)}</span>` : '';
    return `
      <tr>
        <td>${escapeHtml(who)}${email}</td>
        <td><code>${escapeHtml(a.referral_code || '—')}</code></td>
        <td>${Number(a.total_clicks || 0)}</td>
        <td>${Number(a.total_conversions || a.total_referrals || 0)}</td>
        <td>${escapeHtml(formatPKR(a.verified_commission || a.total_earned || 0))}</td>
        <td>${a.created_at ? fmtDate(a.created_at) : '—'}</td>
      </tr>`;
  }).join('');
  body.innerHTML = rows || '<tr><td colspan="6" class="tx-empty">No affiliates yet.</td></tr>';
  setText('affiliatesCount', String((affiliates || []).length));
}

function renderDeposits(deposits) {
  const body = document.getElementById('depositsTableBody');
  const rows = (deposits || []).map(d => {
    const when = d.created_at;
    const user = d.email || d.key || 'Guest';
    const action = ['verified', 'completed'].includes(String(d.status || '').toLowerCase())
      ? '<span class="muted">Done</span>'
      : `<div class="admin-actions"><button class="btn btn-outline btn-sm" type="button" data-deposit-action="credit" data-deposit-id="${escapeHtml(d.id || '')}">Credit</button><button class="btn btn-ghost btn-sm" type="button" data-deposit-action="reject" data-deposit-id="${escapeHtml(d.id || '')}">Reject</button></div>`;
    return `
      <tr>
        <td>${when ? fmtDate(when) : '—'}<span class="tx-meta">${escapeHtml(d.order_ref || d.id || '')}</span></td>
        <td>${escapeHtml(user)}</td>
        <td>${escapeHtml(formatPKR(d.amount_pkr))}</td>
        <td>${escapeHtml(d.payment_method || 'Manual payment')}</td>
        <td>${statusLabel(d.status)}</td>
        <td>${action}</td>
      </tr>`;
  }).join('');
  body.innerHTML = rows || '<tr><td colspan="6" class="tx-empty">No deposit requests yet.</td></tr>';
  setText('depositsCount', String((deposits || []).length));
}

function terminateUser(email, id) {
  const key = String(email || '').toLowerCase();
  if (!key) return showToast('User email missing. Cannot terminate.', 'error');
  if (!confirm(`Terminate ${email}? This removes their local account and related local data on this device.`)) return;

  const users = readJson('nutriscan_demo_users', []);
  writeJson('nutriscan_demo_users', users.filter(u => String(u.email || '').toLowerCase() !== key));
  if (String(readJson('nutriscan_demo_user', {})?.email || '').toLowerCase() === key) setDemoUser(null);

  for (const storeKey of ['merakhana_orders', 'merakhana_plan_requests']) {
    writeJson(storeKey, readJson(storeKey, []).filter(o => emailOf(o) !== key && String(o.user_id || '') !== String(id || '')));
  }
  writeJson('merakhana_wallet_deposits', readJson('merakhana_wallet_deposits', []).filter(d => emailOf(d) !== key && String(d.key || '').toLowerCase() !== key));
  const wallets = readJson('merakhana_wallets', {});
  delete wallets[key];
  writeJson('merakhana_wallets', wallets);

  for (const storeKey of ['merakhana_affiliates', 'merakhana_affiliate_clicks', 'merakhana_affiliate_conversions']) {
    writeJson(storeKey, readJson(storeKey, []).filter(row => emailOf(row) !== key && String(row.user_id || row.referred_user_id || '') !== String(id || '')));
  }
  const pending = readJson('merakhana_pending_referral', {});
  delete pending[key];
  writeJson('merakhana_pending_referral', pending);

  try { localStorage.removeItem(`nutriscan_scans_${id}`); } catch {}
  try {
    const active = readJson('merakhana_active_order', null);
    if (active && (emailOf(active) === key || String(active.user_id || '') === String(id || ''))) localStorage.removeItem('merakhana_active_order');
  } catch {}

  showToast(`${email} terminated on this device.`, 'success');
  load();
}

async function loadGroqSettings() {
  const data = await adminApi('/api/admin-settings', { method: 'GET' });
  const model = document.getElementById('adminGroqModel');
  const status = document.getElementById('adminGroqStatus');
  if (model && data.groq_model) model.value = data.groq_model;
  if (status) status.textContent = `Current key: ${data.groq_api_key || 'not set'}`;
}

async function saveGroqSettings() {
  const btn = document.getElementById('adminGroqSaveBtn');
  const status = document.getElementById('adminGroqStatus');
  const key = document.getElementById('adminGroqKey')?.value.trim() || '';
  const model = document.getElementById('adminGroqModel')?.value.trim() || '';
  setButtonLoading(btn, true, 'Saving...');
  try {
    const data = await adminApi('/api/admin-settings', {
      method: 'POST',
      body: JSON.stringify({ groq_api_key: key, groq_model: model })
    });
    const input = document.getElementById('adminGroqKey');
    if (input) input.value = '';
    if (status) status.textContent = `Saved. Current key: ${data.groq_api_key || 'not set'}`;
    showToast('Groq settings saved on server.', 'success');
  } catch (err) {
    if (status) status.textContent = err.message || 'Could not save Groq settings.';
    showToast(err.message || 'Could not save Groq settings.', 'error');
  } finally {
    setButtonLoading(btn, false);
  }
}

async function load() {
  if (!unlocked) return;
  const stats = getLocalStats();
  setText('statUsers', String(stats.total_users || 0));
  setText('statActive', String(stats.active_users || 0));
  setText('statRevenue', formatPKR(stats.total_revenue_pkr || 0));
  setText('statAffiliates', String(stats.total_affiliates || 0));
  setText('statClicks', String(stats.total_clicks || 0));
  setText('statConversions', String(stats.total_conversions || 0));
  setText('statCommission', formatPKR(stats.total_commission_pkr || 0));
  setText('statVerified', String(stats.verified_payments || 0));
  renderUsers(stats.users || []);
  renderPayments(stats.payments || []);
  renderAffiliates(stats.affiliates || []);
  renderDeposits(getAllWalletDeposits());
  await loadGroqSettings();
}

document.getElementById('usersTableBody')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-terminate-user]');
  if (btn) terminateUser(btn.dataset.terminateUser, btn.dataset.userId);
});

document.getElementById('depositsTableBody')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-deposit-action]');
  if (!btn) return;
  const deposit = getAllWalletDeposits().find(d => String(d.id) === String(btn.dataset.depositId));
  if (!deposit) return showToast('Deposit not found.', 'error');
  const email = deposit.email || deposit.key || 'guest';
  if (btn.dataset.depositAction === 'credit') {
    creditWalletDeposit(email, {
      id: deposit.id,
      deposit_id: deposit.deposit_id || deposit.id,
      order_ref: deposit.order_ref,
      amount: deposit.amount_pkr,
      method: deposit.payment_method,
      note: 'Deposit credited from admin panel'
    });
    showToast('Deposit credited to local wallet.', 'success');
  } else {
    updateWalletDeposit(email, deposit.id, { status: 'rejected', note: 'Rejected from admin panel' });
    showToast('Deposit rejected.', 'success');
  }
  load();
});

document.getElementById('adminGroqSaveBtn')?.addEventListener('click', saveGroqSettings);
document.getElementById('adminRefreshBtn')?.addEventListener('click', () => load().catch(err => showToast(err.message || 'Refresh failed.', 'error')));

const session = await getSession().catch(() => null);
if (session) applyUserToShell(session.user);
wireLogoutButtons();

if (await verifyAdminSession()) {
  unlock();
} else {
  renderLogin();
}
