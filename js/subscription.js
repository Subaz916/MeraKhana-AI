// js/subscription.js
// Local plan cache + account-synced activation history.
import { PLANS, BILLING_CYCLES, formatPKR } from './plans.js';
import { fmtDate, escapeHtml, showToast } from './app.js';
import { getTrialStatus, getWallet, ensureTrialForUser, walletApiRequest, walletDbMode } from './wallet.js';

const REQUESTS_KEY = 'merakhana_plan_requests';
const ORDERS_KEY = 'merakhana_orders';
const CANCELLATIONS_KEY = 'merakhana_plan_cancellations';
const ACTIVE_ORDER_KEY = 'merakhana_active_order';
const REMOTE_PLAN_CACHE_KEY = 'merakhana_remote_plans';

const remoteTransactionsByUser = new Map();
const remoteLoadedFor = new Set();

function accountKey(session = null) {
  return String(session?.user?.id || session?.user?.email || session?.email || getUserEmail(session) || 'guest').toLowerCase();
}

function readRemoteCache(session = null) {
  const key = accountKey(session);
  if (remoteTransactionsByUser.has(key)) return remoteTransactionsByUser.get(key);
  try {
    const list = JSON.parse(localStorage.getItem(`${REMOTE_PLAN_CACHE_KEY}_${key}`) || '[]');
    if (Array.isArray(list)) {
      remoteTransactionsByUser.set(key, list);
      return list;
    }
  } catch {}
  remoteTransactionsByUser.set(key, []);
  return [];
}

function writeRemoteCache(session, list) {
  const key = accountKey(session);
  remoteTransactionsByUser.set(key, list);
  try { localStorage.setItem(`${REMOTE_PLAN_CACHE_KEY}_${key}`, JSON.stringify(list)); } catch {}
}

export async function loadRemotePlans(session = null, { force = false, syncLocal = true } = {}) {
  const key = accountKey(session);
  if (!walletDbMode() || !session?.user?.id) {
    writeRemoteCache(session, []);
    return [];
  }
  if (!force && remoteLoadedFor.has(key)) return readRemoteCache(session);
  remoteLoadedFor.add(key);

  let transactions = [];
  try {
    const payload = await walletApiRequest('/api/plan-status');
    transactions = Array.isArray(payload.transactions) ? payload.transactions : [];
    writeRemoteCache(session, transactions);
  } catch (err) {
    transactions = readRemoteCache(session);
    if (err?.code !== 'PLAN_SQL_NOT_APPLIED') console.warn('Account plan load failed:', err?.message || err);
  }

  if (syncLocal) {
    const synced = await syncLocalVerifiedOrders(session, transactions);
    if (synced) {
      remoteLoadedFor.delete(key);
      return loadRemotePlans(session, { force: true, syncLocal: false });
    }
  }
  return transactions;
}

async function syncLocalVerifiedOrders(session, remoteTransactions) {
  if (!walletDbMode() || !session?.user?.id) return false;
  const email = getUserEmail(session);
  const knownIds = new Set(remoteTransactions.map(t => String(t?.id || '').toLowerCase()).filter(Boolean));
  const local = readList(ORDERS_KEY).filter(order => {
    const id = String(order?.id || '').toLowerCase();
    if (!id || knownIds.has(id) || statusOf(order) !== 'verified') return false;
    const recordEmail = String(order?.email || '').toLowerCase();
    const recordUserId = String(order?.user_id || '');
    if (recordEmail && recordEmail !== email) return false;
    if (recordUserId && recordUserId !== session.user.id) return false;
    return PLANS.some(p => p.id === order.plan_id) && BILLING_CYCLES.some(c => c.id === (order.cycle || 'monthly'));
  });
  if (!local.length) return false;

  for (const order of local) {
    try {
      await walletApiRequest('/api/plan-activate', {
        method: 'POST',
        body: JSON.stringify({
          order_ref: order.id,
          plan_id: order.plan_id,
          cycle: order.cycle || 'monthly',
          amount_pkr: Number(order.price_pkr) || 0,
          source: order.source === 'wallet' ? 'wallet' : 'screenshot',
          method: order.transaction?.payment_app || order.account?.name || 'Payment',
          transaction_id: order.transaction?.transaction_id || null,
          created_at: order.created_at || null,
          verified_at: order.verified_at || new Date().toISOString()
        })
      });
    } catch (err) {
      if (err?.code === 'PLAN_SQL_NOT_APPLIED') return false;
      console.warn('Local plan sync failed:', err?.message || err);
    }
  }
  return true;
}

export async function syncPlanActivation(session = null, order = {}) {
  if (!walletDbMode() || !session?.user?.id) return { ok: false, skipped: true, reason: 'local-mode' };
  try {
    const payload = await walletApiRequest('/api/plan-activate', {
      method: 'POST',
      body: JSON.stringify({
        order_ref: order.id,
        plan_id: order.plan_id,
        cycle: order.cycle || 'monthly',
        amount_pkr: Number(order.price_pkr ?? order.amount_pkr) || 0,
        source: order.source === 'wallet' ? 'wallet' : 'screenshot',
        method: order.transaction?.payment_app || order.account?.name || 'Payment',
        transaction_id: order.transaction?.transaction_id || null,
        created_at: order.created_at || null,
        verified_at: order.verified_at || new Date().toISOString()
      })
    });
    await loadRemotePlans(session, { force: true, syncLocal: false });
    return { ok: true, skipped: false, ...payload };
  } catch (err) {
    return {
      ok: false,
      skipped: false,
      error: err?.message || 'Account sync failed.',
      code: err?.code || 'PLAN_SYNC_FAILED',
      needsSetup: err?.code === 'PLAN_SQL_NOT_APPLIED'
    };
  }
}

function readList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeList(key, list, max = 50) {
  try {
    localStorage.setItem(key, JSON.stringify(list.slice(0, max)));
  } catch {}
}

export function getCancellation(session = null) {
  const email = getUserEmail(session) || 'guest';
  const list = readList(CANCELLATIONS_KEY)
    .filter(item => String(item?.email || 'guest').toLowerCase() === email)
    .sort((a, b) => (Date.parse(b.cancelled_at || '') || 0) - (Date.parse(a.cancelled_at || '') || 0));
  return list[0] || null;
}

export function cancelActivePlan(session = null) {
  const active = getActivePlan(session);
  const record = {
    email: getUserEmail(session) || 'guest',
    plan_id: active?.plan_id || null,
    plan_name: active?.plan_name || null,
    cycle: active?.cycle || null,
    order_ref: active?.id || null,
    cancelled_at: new Date().toISOString()
  };
  const list = readList(CANCELLATIONS_KEY);
  list.unshift(record);
  writeList(CANCELLATIONS_KEY, list);
  const remote = readRemoteCache(session).map(tx => (
    tx.id && tx.id === active?.id ? { ...tx, status: 'cancelled' } : tx
  ));
  writeRemoteCache(session, remote);
  try { localStorage.removeItem(ACTIVE_ORDER_KEY); } catch {}
  if (walletDbMode() && session?.user?.id && active?.id) {
    walletApiRequest('/api/plan-cancel', {
      method: 'POST',
      body: JSON.stringify({ order_ref: active.id })
    }).then(() => loadRemotePlans(session, { force: true, syncLocal: false })).catch(() => {});
  }
  return record;
}

export function wireCancelPlan(session, onChange) {
  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-cancel-plan]');
    if (!btn) return;
    const ok = window.confirm(
      'Cancel your subscription now? Access ends immediately and this cannot be undone. You can subscribe again later.'
    );
    if (!ok) return;
    cancelActivePlan(session);
    renderSidebarPlanTag(session);
    showToast('Subscription cancelled instantly.', 'success', 3800);
    if (typeof onChange === 'function') onChange();
  });
}

export function getUserEmail(session) {
  return String(session?.user?.email || session?.email || '').toLowerCase();
}

function cycleLabel(cycle) {
  return BILLING_CYCLES.find(c => c.id === cycle)?.label || 'Monthly';
}

function planName(planId, fallback) {
  return PLANS.find(p => p.id === planId)?.name || fallback || 'Plan';
}

function expiryFrom(startIso, cycle) {
  if (!startIso || cycle === 'lifetime') return null;
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start);
  if (cycle === 'weekly') end.setDate(end.getDate() + 7);
  else if (cycle === 'yearly') end.setDate(end.getDate() + 365);
  else end.setDate(end.getDate() + 30);
  return end.toISOString();
}

function statusOf(record) {
  const status = String(record.status || '').toLowerCase();
  if (status === 'verified') return 'verified';
  if (status === 'failed') return 'failed';
  if (status === 'expired') return 'expired';
  if (status === 'cancelled') return 'cancelled';
  const expires = Date.parse(record.expires_at || '');
  if (status === 'pending' && !Number.isNaN(expires) && expires < Date.now()) return 'expired';
  return status === 'pending' ? 'pending' : 'pending';
}

function trialTransaction(session = null) {
  const email = getUserEmail(session) || 'guest';
  const w = getWallet(email);
  const t = getTrialStatus(email);
  if (!w?.trial?.ends_at) return null;
  return {
    id: `TRIAL-${email}`,
    plan_id: 'trial',
    plan_name: '3-Day Trial',
    cycle: 'trial',
    cycle_label: '3-Day Trial',
    amount_pkr: 0,
    method: 'Referral trial',
    transaction_id: null,
    status: t.active ? 'verified' : 'expired',
    source: 'trial',
    created_at: w.trial.started_at || w.trial.ends_at,
    expires_at: w.trial.ends_at,
    email,
    user_id: session?.user?.id || null,
    note: t.active
      ? `Trial active. ${t.days_left} day(s) left. First paid plan free eligibility: ${w.first_paid_plan_free_available ? 'available' : (w.first_paid_plan_free_claimed ? 'used' : 'locked')}.`
      : 'Trial ended.'
  };
}

export function getTransactions(session = null) {
  try { ensureTrialForUser(session || getUserEmail(session) || 'guest'); } catch {}
  const byId = new Map();

  for (const order of readList(ORDERS_KEY)) {
    if (!order?.id) continue;
    byId.set(order.id, order);
  }
  for (const request of readList(REQUESTS_KEY)) {
    if (!request?.id) continue;
    byId.set(request.id, { ...(byId.get(request.id) || {}), ...request });
  }
  for (const tx of readRemoteCache(session)) {
    if (!tx?.id) continue;
    byId.set(tx.id, { ...(byId.get(tx.id) || {}), ...tx });
  }

  const list = [...byId.values()].map(record => {
    const cycle = record.cycle || 'monthly';
    const start = record.verified_at || record.created_at || null;
    return {
      id: record.id,
      plan_id: record.plan_id,
      plan_name: planName(record.plan_id, record.plan_name),
      cycle,
      cycle_label: cycleLabel(cycle),
      amount_pkr: Number.isFinite(Number(record.price_pkr ?? record.amount_pkr))
        ? Number(record.price_pkr ?? record.amount_pkr)
        : null,
      method: record.method || record.transaction?.payment_app || record.account?.name || 'Wallet',
      transaction_id: record.transaction_id || record.transaction?.transaction_id || null,
      status: statusOf(record),
      source: record.source || 'payment',
      created_at: start,
      expires_at: record.expires_at || expiryFrom(start, cycle),
      email: String(record.email || '').toLowerCase(),
      user_id: record.user_id || null,
      note: record.note || null
    };
  });

  const email = getUserEmail(session);
  const userId = session?.user?.id || null;
  const visible = email
    ? list.filter(t => {
      if (t.email) return t.email === email;
      if (userId && t.user_id) return t.user_id === userId;
      return true;
    })
    : list;

  const cancellation = getCancellation(session);
  const cancelAt = cancellation ? Date.parse(cancellation.cancelled_at) : null;
  const cancelledBefore = (tx) => {
    if (cancellation?.order_ref && tx.id === cancellation.order_ref) return true;
    if (!cancelAt || !tx.created_at) return false;
    const createdAt = Date.parse(tx.created_at);
    return !Number.isNaN(createdAt) && createdAt <= cancelAt;
  };

  if (cancelAt) {
    for (const tx of visible) {
      if (tx.status === 'verified' && cancelledBefore(tx)) tx.status = 'cancelled';
    }
  }



  const trialTx = trialTransaction(session);
  if (trialTx) {
    const hasPaid = visible.some(tx => tx.status === 'verified' && tx.plan_id !== 'trial' && (!tx.expires_at || Date.parse(tx.expires_at) > Date.now()));
    if (!hasPaid) visible.unshift(trialTx);
    else visible.push({ ...trialTx, status: 'expired', note: 'Trial recorded. Paid plan is active.' });
  }
  return visible.sort((a, b) => {
    const ta = Date.parse(a.created_at || '') || 0;
    const tb = Date.parse(b.created_at || '') || 0;
    return tb - ta;
  });
}

export function getActivePlan(session = null) {
  const transactions = getTransactions(session);
  const verified = transactions
    .filter(t => t.status === 'verified')
    .sort((a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0));

  for (const tx of verified) {
    const expires = tx.expires_at ? Date.parse(tx.expires_at) : null;
    if (expires && expires < Date.now()) continue;
    return {
      ...tx,
      cycle_label: tx.cycle === 'lifetime' ? 'Lifetime' : tx.cycle_label,
      expires_at: expires ? new Date(expires).toISOString() : null
    };
  }
  return null;
}

export function renderSidebarPlanTag(userOrSession) {
  const session = userOrSession?.user ? userOrSession : { user: userOrSession };
  const active = getActivePlan(session);
  document.querySelectorAll('[data-plan-chip]').forEach(el => {
    if (active) {
      el.textContent = `${active.plan_name} · Active`;
      el.title = `${active.plan_name} plan, ${active.cycle_label}`;
      el.classList.remove('inactive');
    } else {
      el.textContent = 'No active plan';
      el.removeAttribute('title');
      el.classList.add('inactive');
    }
  });
}

function trialCountdownText(expiresAt) {
  const end = Date.parse(expiresAt || '');
  if (Number.isNaN(end)) return '';
  const ms = Math.max(0, end - Date.now());
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}d ${h}h ${m}m left`;
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')} left`;
}

export function renderPlanStatusCard(active, session = null) {
  if (!active) {
    const sessionEmail = getUserEmail(session || (typeof window !== 'undefined' ? (window.__MK_SESSION__ || null) : null));
    const w = getWallet(sessionEmail || 'guest');
    const trialEnded = !!w?.trial?.ends_at && Date.parse(w.trial.ends_at) <= Date.now();
    return `
      <div class="plan-status card">
        <span class="plan-status-icon inactive" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 4 6v6c0 5 3.4 8.7 8 10 4.6-1.3 8-5 8-10V6l-8-4Z"/></svg>
        </span>
        <div class="plan-status-body">
          <span class="plan-status-badge inactive">${trialEnded ? 'Trial ended' : 'No active plan'}</span>
          <div class="plan-status-title">${trialEnded ? 'Please buy plan first to start' : 'Choose a plan to get started'}</div>
          <p class="plan-status-sub">${trialEnded ? 'Your trial has ended. Buy a plan to continue using MeraKhana AI.' : 'Weekly, monthly, yearly, and lifetime plans in PKR.'}</p>
        </div>
        <a class="btn btn-primary" href="pricing.html">Buy plan</a>
      </div>`;
  }

  const isTrial = active.plan_id === 'trial' || active.source === 'trial';
  const expiry = active.expires_at ? `Expires ${fmtDate(active.expires_at)}` : 'Lifetime access';
  const source = active.source === 'manual' ? (active.note || 'Activated manually') : `Paid via ${active.method}`;
  const countdown = isTrial && active.expires_at ? `<span class="trial-countdown" data-trial-ends="${escapeHtml(active.expires_at)}">${escapeHtml(trialCountdownText(active.expires_at))}</span>` : '';
  const title = isTrial
    ? `${escapeHtml(active.plan_name)} ${countdown}`
    : `${escapeHtml(active.plan_name)} plan <span class="plan-status-tier">${escapeHtml(active.cycle_label)}</span> is active`;
  const sub = isTrial
    ? escapeHtml(expiry)
    : `${escapeHtml(source)}${active.created_at ? ` · ${fmtDate(active.created_at)}` : ''} · ${escapeHtml(expiry)}`;

  return `
    <div class="plan-status card active ${isTrial ? 'trial-active' : ''}">
      <span class="plan-status-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 7"/></svg>
      </span>
      <div class="plan-status-body">
        <span class="plan-status-badge">${isTrial ? 'Trial active' : 'Plan activated'}</span>
        <div class="plan-status-title">${title}</div>
        <p class="plan-status-sub">${sub}</p>
      </div>
      <div class="plan-status-actions">
        <a class="btn ${isTrial ? 'btn-primary' : 'btn-outline'}" href="pricing.html">${isTrial ? 'Choose plan' : 'Manage plan'}</a>
        ${isTrial ? '' : '<button type="button" class="btn btn-cancel" data-cancel-plan>Cancel plan</button>'}
      </div>
    </div>`;
}

export function renderTransactionsCard(transactions, title = 'Payment transactions') {
  const rows = transactions.length
    ? transactions.map(tx => {
      const status = tx.status;
      const label = status.charAt(0).toUpperCase() + status.slice(1);
      const amount = tx.amount_pkr == null ? '—' : formatPKR(tx.amount_pkr);
      const meta = tx.transaction_id
        ? `<span class="tx-meta">${escapeHtml(tx.transaction_id)}</span>`
        : `<span class="tx-meta">${escapeHtml(tx.id)}</span>`;
      return `
        <tr>
          <td>${fmtDate(tx.created_at)}${meta}</td>
          <td>${escapeHtml(tx.plan_name)}<span class="tx-meta">${escapeHtml(tx.cycle_label || cycleLabel(tx.cycle))}</span></td>
          <td>${escapeHtml(amount)}</td>
          <td>${escapeHtml(tx.method)}</td>
          <td><span class="tx-status ${escapeHtml(status)}">${escapeHtml(label)}</span></td>
        </tr>`;
    }).join('')
    : `<tr><td colspan="5" class="tx-empty">No transactions yet. Complete a payment to see it here.</td></tr>`;

  return `
    <div class="card card-pad">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(title)}</h2>
          <p class="card-sub">Payments saved on this device. Wallet receipts are verified by screenshot.</p>
        </div>
        <span class="tx-count">${transactions.length}</span>
      </div>
      <div class="tx-wrap">
        <table class="tx-table">
          <thead>
            <tr><th>Date / Order</th><th>Plan</th><th>Amount</th><th>Method</th><th>Status</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;
}


let _trialTimerStarted = false;
export function startTrialCountdownTicker() {
  if (_trialTimerStarted) return;
  _trialTimerStarted = true;
  setInterval(() => {
    document.querySelectorAll('[data-trial-ends]').forEach(el => {
      const end = Date.parse(el.getAttribute('data-trial-ends') || '');
      if (Number.isNaN(end)) { el.textContent = ''; return; }
      const ms = Math.max(0, end - Date.now());
      const t = Math.floor(ms/1000);
      const d = Math.floor(t/86400), h=Math.floor((t%86400)/3600), m=Math.floor((t%3600)/60), s=t%60;
      el.textContent = d>0 ? `${d}d ${h}h ${m}m left` : `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')} left`;
      if (ms <= 0) el.textContent = 'Trial ended';
    });
  }, 1000);
}
startTrialCountdownTicker();
