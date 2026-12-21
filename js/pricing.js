// js/pricing.js
import { qs, qsa, showToast, openModal, wireModalClosers, escapeHtml, uid, setButtonLoading, readFileAsDataURL, compressImage, validateImageFile } from './app.js';
import { PUBLIC_CONFIG } from './config.js';
import { getSession } from './auth.js';
import { PLANS, BILLING_CYCLES, formatPKR, priceFor, priceNote, savingsPct, WALLET_DISCOUNT_PCT, walletPriceFor, walletSavingsFor } from './plans.js';
import { PAYMENT_ACCOUNTS, PAYMENT_TITLE, getAccount, paymentLogoHTML } from './payment-accounts.js';
import { getTransactions, getActivePlan, renderPlanStatusCard, renderTransactionsCard, wireCancelPlan } from './subscription.js';
import { recordAffiliateConversion, getSavedReferral } from './affiliate.js';
import { getWallet, loadWalletState, walletDbMode, walletApiRequest, spendWalletBalance, formatPKR as formatWalletPKR, WALLET_PAYMENT_METHOD } from './wallet.js';

const REQUESTS_KEY = 'merakhana_plan_requests';
const ORDERS_KEY = 'merakhana_orders';
const ACTIVE_KEY = 'merakhana_active_order';
const PAYMENT_WINDOW_MS = 30 * 60 * 1000;
const VERIFY_URL = `${PUBLIC_CONFIG.API_BASE || ''}/api/verify-payment`;

const state = {
  cycle: 'monthly',
  selected: null,
  session: null,
  account: null,
  order: null,
  active: null,
  activePlan: null,
  screenshot: null,
  timerId: null,
  expired: false,
  verifying: false,
  wallet: null
};

/* ---------------- pricing table ---------------- */

function renderToggle() {
  for (const btn of qsa('#billingToggle [data-cycle]')) {
    const active = btn.dataset.cycle === state.cycle;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function renderPlans() {
  const grid = qs('#planGrid');
  if (!grid) return;
  grid.innerHTML = PLANS.map(plan => {
    const price = priceFor(plan, state.cycle);
    const note = priceNote(plan, state.cycle);
    const save = savingsPct(plan, state.cycle);
    const isActive = state.activePlan?.plan_id === plan.id;
    const saveBadge = save > 0
      ? `<span class="plan-save">Save ${save}%</span>`
      : (state.cycle === 'lifetime' ? `<span class="plan-save">Best value</span>` : '');
    const period = state.cycle === 'lifetime'
      ? '<span class="plan-period">one-time</span>'
      : `<span class="plan-period">${state.cycle === 'weekly' ? '/week' : state.cycle === 'yearly' ? '/year' : '/month'}</span>`;
    return `
      <article class="plan-card${plan.popular ? ' popular' : ''}${isActive ? ' active-plan' : ''}">
        ${plan.popular ? '<span class="plan-badge">Most popular</span>' : ''}
        ${isActive ? '<span class="plan-active-badge">Active plan</span>' : ''}
        <div class="plan-head">
          <h3 class="plan-name">${escapeHtml(plan.name)}</h3>
          <p class="plan-tagline">${escapeHtml(plan.tagline)}</p>
        </div>
        <div class="plan-price-row">
          <span class="plan-price">${escapeHtml(formatPKR(price))}</span>
          ${period}
        </div>
        <div class="plan-note">${escapeHtml(note)} ${saveBadge}<span class="plan-wallet-price">Wallet ${escapeHtml(formatPKR(walletPriceFor(plan, state.cycle)))} · ${WALLET_DISCOUNT_PCT}% off</span></div>
        <ul class="plan-features">
          ${plan.features.map(f => `
            <li>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>
              <span>${escapeHtml(f)}</span>
            </li>`).join('')}
        </ul>
        <button class="btn ${plan.popular ? 'btn-primary' : 'btn-outline'} plan-cta" data-plan="${plan.id}">
          Choose ${escapeHtml(plan.name)}
        </button>
      </article>`;
  }).join('');

  for (const btn of qsa('#planGrid [data-plan]')) {
    btn.addEventListener('click', () => openCheckout(btn.dataset.plan));
  }
}

/* ---------------- checkout ---------------- */

function cycleLabel(id) {
  return BILLING_CYCLES.find(c => c.id === id)?.label || 'Monthly';
}

function selectedWalletPrice() {
  return state.selected ? walletPriceFor(state.selected.plan, state.selected.cycle) : 0;
}

function selectedPayablePrice() {
  if (!state.selected) return 0;
  return state.account?.id === 'wallet' ? selectedWalletPrice() : Number(state.selected.price) || 0;
}

function openCheckout(planId) {
  if (!state.session) {
    showToast('Your session has expired. Please log in again.', 'error', 5000);
    return;
  }
  const plan = PLANS.find(p => p.id === planId);
  if (!plan) return;

  state.selected = { plan, cycle: state.cycle, price: priceFor(plan, state.cycle) };
  state.account = null;
  state.order = null;
  state.screenshot = null;
  state.expired = false;
  state.verifying = false;

  qs('#checkoutPlanLabel').textContent = `${plan.name} plan · ${cycleLabel(state.cycle)}`;
  renderCheckoutSummary();

  renderPayMethods();
  selectAccount('wallet');
  showStep('method');
  openModal('checkoutModal');
}

function renderCheckoutSummary() {
  if (!state.selected) return;
  const isWallet = state.account?.id === 'wallet';
  const base = Number(state.selected.price) || 0;
  const payable = selectedPayablePrice();
  qs('#checkoutSummary').innerHTML = `
    <div class="checkout-row"><span>Plan</span><strong>${escapeHtml(state.selected.plan.name)}</strong></div>
    <div class="checkout-row"><span>Billing</span><strong>${escapeHtml(cycleLabel(state.selected.cycle))}</strong></div>
    ${isWallet ? `<div class="checkout-row"><span>Base price</span><strong>${escapeHtml(formatPKR(base))}</strong></div>
    <div class="checkout-row discount"><span>Wallet discount (${WALLET_DISCOUNT_PCT}%)</span><strong>- ${escapeHtml(formatPKR(walletSavingsFor(state.selected.plan, state.selected.cycle)))}</strong></div>` : ''}
    <div class="checkout-row total"><span>Total (PKR)</span><strong>${escapeHtml(formatPKR(payable))}</strong></div>`;
}

function renderPayMethods() {
  const grid = qs('#payMethodGrid');
  if (!grid) return;
  const balance = Number(state.wallet?.balance_pkr) || 0;
  const walletTile = `
    <button type="button" class="pay-method pay-method-wallet" data-account="wallet" aria-pressed="false">
      <span class="pay-logo" style="background:#0f766e;color:#fff;">WALLET</span>
      <span class="pay-method-name">${escapeHtml(WALLET_PAYMENT_METHOD)}</span>
      <span class="pay-method-kind">Wallet discount (${WALLET_DISCOUNT_PCT}%) · Balance ${escapeHtml(formatWalletPKR(balance))}</span>
    </button>`;
  grid.innerHTML = walletTile + PAYMENT_ACCOUNTS.map(acc => `
    <button type="button" class="pay-method pay-method-logo-only" data-account="${acc.id}" aria-pressed="false" aria-label="${escapeHtml(acc.name)}" title="${escapeHtml(acc.name)}">
      ${paymentLogoHTML(acc)}
    </button>`).join('');
}

function selectAccount(id) {
  if (id === 'wallet') {
    state.account = {
      id: 'wallet',
      name: WALLET_PAYMENT_METHOD,
      kind: 'Instant wallet payment',
      title: 'MeraKhana Wallet',
      numberDisplay: 'Balance'
    };
  } else {
    state.account = getAccount(id);
  }

  for (const tile of qsa('#payMethodGrid [data-account]')) {
    const active = tile.dataset.account === id;
    tile.classList.toggle('active', active);
    tile.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  renderCheckoutSummary();

  const box = qs('#payAccountBox');
  const cont = qs('#payContinueBtn');
  const methodError = qs('#payMethodError');
  if (methodError) methodError.textContent = '';
  if (cont) cont.textContent = 'Continue to payment';

  if (!state.account) {
    box.hidden = true;
    box.innerHTML = '';
    if (cont) cont.disabled = true;
    return;
  }

  if (state.account.id === 'wallet') {
    const base = Number(state.selected?.price) || 0;
    const price = selectedWalletPrice();
    const savings = walletSavingsFor(state.selected.plan, state.selected.cycle);
    const balance = Number(state.wallet?.balance_pkr) || 0;
    const short = Math.max(0, Math.round((price - balance) * 100) / 100);
    box.hidden = false;
    box.innerHTML = `
      <div class="pay-account-head">
        <span class="pay-logo" style="background:#0f766e;color:#fff;">WALLET</span>
        <div>
          <div class="pay-account-title">Pay from MeraKhana Wallet</div>
          <div class="pay-account-kind">No screenshot needed. ${WALLET_DISCOUNT_PCT}% wallet discount applied.</div>
        </div>
      </div>
      <div class="pay-account-row"><span class="pay-account-label">Available</span><strong>${escapeHtml(formatWalletPKR(balance))}</strong></div>
      <div class="pay-account-row"><span class="pay-account-label">Base price</span><strong>${escapeHtml(formatWalletPKR(base))}</strong></div>
      <div class="pay-account-row discount"><span class="pay-account-label">Wallet discount (${WALLET_DISCOUNT_PCT}%)</span><strong>- ${escapeHtml(formatWalletPKR(savings))}</strong></div>
      <div class="pay-account-row"><span class="pay-account-label">You pay</span><strong>${escapeHtml(formatWalletPKR(price))}</strong></div>
      <div class="pay-account-row"><span class="pay-account-label">After payment</span><strong>${escapeHtml(formatWalletPKR(Math.max(0, balance - price)))}</strong></div>
      ${short > 0 ? `<div class="notice notice-warn" style="margin-top:10px;"><span class="notice-icon">!</span><div>Short by <strong>${escapeHtml(formatWalletPKR(short))}</strong>. <a href="wallet.html?deposit=1">Deposit to wallet</a> first, or use a manual payment method.</div></div>` : ''}`;
    if (cont) {
      cont.disabled = short > 0 || !state.selected;
      cont.textContent = short > 0 ? 'Deposit wallet balance' : `Pay ${formatWalletPKR(price)} from wallet`;
    }
    return;
  }

  box.hidden = false;
  box.innerHTML = `
    <div class="pay-account-head">
      ${paymentLogoHTML(state.account)}
      <div>
        <div class="pay-account-title">Send to ${escapeHtml(state.account.title)}</div>
        <div class="pay-account-kind">${escapeHtml(state.account.name)} · ${escapeHtml(state.account.kind)}</div>
      </div>
    </div>
    <div class="pay-account-row">
      <span class="pay-account-label">Account number</span>
      <strong class="pay-account-number">${escapeHtml(state.account.numberDisplay)}</strong>
      <button type="button" class="btn btn-ghost btn-sm" id="copyAccountBtn">Copy</button>
    </div>
    <div class="pay-account-row">
      <span class="pay-account-label">Account title</span>
      <strong>${escapeHtml(state.account.title)}</strong>
    </div>
    <p class="muted small">${escapeHtml(state.account.hint)}</p>`;
  if (cont) cont.disabled = false;

  qs('#copyAccountBtn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(state.account.number || state.account.numberDisplay);
      showToast('Account number copied.', 'success');
    } catch {
      showToast('Could not copy. Please enter the number manually.', 'error');
    }
  });
}

function showStep(step) {
  qs('#payStepMethod').hidden = step !== 'method';
  qs('#payStepPay').hidden = step !== 'pay';
  qs('#payStepResult').hidden = step !== 'result';
}

function startPaymentWindow() {
  if (!state.selected || !state.account) return;

  const now = Date.now();
  const order = {
    id: 'MK-' + uid().toUpperCase().slice(0, 8),
    plan_id: state.selected.plan.id,
    plan_name: state.selected.plan.name,
    cycle: state.selected.cycle,
    price_pkr: state.selected.price,
    account: {
      id: state.account.id,
      name: state.account.name,
      number: state.account.number,
      title: state.account.title
    },
    status: 'pending',
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + PAYMENT_WINDOW_MS).toISOString(),
    user_id: state.session?.user?.id || null
  };
  state.active = order;
  state.order = order;
  state.expired = false;
  state.screenshot = null;

  persistActive(order);
  saveRequest(order);
  fillPayStep();
  showStep('pay');
  startTimer();
}

async function payFromWallet() {
  if (!state.session || !state.selected || state.verifying) return;
  const price = roundPkr(selectedWalletPrice());
  const basePrice = roundPkr(state.selected.price);
  const savings = roundPkr(walletSavingsFor(state.selected.plan, state.selected.cycle));
  const balance = roundPkr(state.wallet?.balance_pkr);
  if (balance < price) {
    showToast('Not enough wallet balance. Deposit more first.', 'error');
    selectAccount('wallet');
    return;
  }

  const referral = getSavedReferral();
  const orderRef = 'MK-' + uid().toUpperCase().slice(0, 8);
  const order = {
    id: orderRef,
    plan_id: state.selected.plan.id,
    plan_name: state.selected.plan.name,
    cycle: state.selected.cycle,
    price_pkr: price,
    base_price_pkr: basePrice,
    wallet_discount_pct: WALLET_DISCOUNT_PCT,
    wallet_discount_pkr: savings,
    account: {
      id: 'wallet',
      name: WALLET_PAYMENT_METHOD,
      number: '',
      title: 'MeraKhana Wallet'
    },
    status: 'pending',
    created_at: new Date().toISOString(),
    user_id: state.session?.user?.id || null
  };

  state.verifying = true;
  const btn = qs('#payContinueBtn');
  const methodError = qs('#payMethodError');
  if (methodError) methodError.textContent = '';
  setButtonLoading(btn, true, 'Paying from wallet...');

  try {
    let spend = null;
    const localWalletPayment = () => {
      spend = spendWalletBalance(state.session, {
        amount: price,
        order_ref: orderRef,
        plan_id: order.plan_id,
        plan_name: order.plan_name,
        cycle: order.cycle,
        meta: { referral_code: referral?.code || '', base_price_pkr: basePrice, wallet_discount_pct: WALLET_DISCOUNT_PCT, wallet_discount_pkr: savings }
      });
      state.wallet = getWallet(state.session);
    };

    if (walletDbMode()) {
      try {
        const payload = await walletApiRequest('/api/wallet-pay', {
          method: 'POST',
          body: JSON.stringify({
            order_ref: orderRef,
            amount_pkr: price,
            base_price_pkr: basePrice,
            wallet_discount_pct: WALLET_DISCOUNT_PCT,
            plan_id: order.plan_id,
            plan_name: order.plan_name,
            cycle: order.cycle,
            user_id: order.user_id,
            email: state.session?.user?.email || null,
            referral_code: referral?.code || ''
          })
        });
        spend = payload.spend || {};
        state.wallet = payload.wallet || await loadWalletState(state.session).catch(() => state.wallet);
      } catch (err) {
        if (err.status !== 401 && err.code !== 'WALLET_SQL_NOT_APPLIED') throw err;
        localWalletPayment();
      }
    } else {
      localWalletPayment();
    }

    if (spend?.ok === false) throw new Error(spend.error || 'Wallet payment failed.');

    const paidOrder = {
      ...order,
      status: 'verified',
      verified_at: new Date().toISOString(),
      verified_by: 'wallet_balance',
      transaction: {
        amount_pkr: price,
        payment_app: WALLET_PAYMENT_METHOD,
        transaction_id: spend?.transaction_reference || null,
        status_text: 'Paid from wallet',
        note: `${WALLET_DISCOUNT_PCT}% wallet discount applied`,
        balance_after_pkr: roundPkr(spend?.balance_pkr)
      }
    };
    state.order = paidOrder;
    clearTimer();
    clearActive();
    saveOrder(paidOrder);
    updateRequest(paidOrder);
    refreshPlanUI();
    recordAffiliateConversion(paidOrder).catch(() => {});
    renderWalletPaymentResult(paidOrder, spend);
    showStep('result');
    showToast('Plan paid from wallet.', 'success', 4500);
  } catch (err) {
    if (methodError) methodError.textContent = err.message || 'Wallet payment failed.';
    showToast(err.message || 'Wallet payment failed.', 'error', 5000);
  } finally {
    state.verifying = false;
    setButtonLoading(btn, false);
    if (state.account?.id === 'wallet') selectAccount('wallet');
  }
}

function roundPkr(value) {
  return Math.max(0, Math.round((Number(value) || 0) * 100) / 100);
}

function renderWalletPaymentResult(order, spend) {
  const remaining = roundPkr(spend?.balance_pkr ?? state.wallet?.balance_pkr);
  qs('#payResultBox').innerHTML = `
    <div class="pay-result success">
      <div class="pay-result-icon" aria-hidden="true">✓</div>
      <h3>Paid from MeraKhana Wallet</h3>
      <p class="muted">Your plan is active. Wallet balance was deducted instantly.</p>
      <div class="checkout-summary" style="background:transparent;border:none;padding:0;margin-top:14px;">
        <div class="checkout-row"><span>Order</span><strong>${escapeHtml(order.id)}</strong></div>
        <div class="checkout-row"><span>Plan</span><strong>${escapeHtml(order.plan_name)} · ${escapeHtml(cycleLabel(order.cycle))}</strong></div>
        <div class="checkout-row"><span>Base price</span><strong>${escapeHtml(formatWalletPKR(order.base_price_pkr ?? order.price_pkr))}</strong></div>
        <div class="checkout-row discount"><span>Wallet discount (${WALLET_DISCOUNT_PCT}%)</span><strong>- ${escapeHtml(formatWalletPKR(order.wallet_discount_pkr ?? 0))}</strong></div>
        <div class="checkout-row"><span>Amount paid</span><strong>${escapeHtml(formatWalletPKR(order.price_pkr))}</strong></div>
        <div class="checkout-row"><span>Method</span><strong>${escapeHtml(WALLET_PAYMENT_METHOD)}</strong></div>
        <div class="checkout-row"><span>Balance left</span><strong>${escapeHtml(formatWalletPKR(remaining))}</strong></div>
      </div>
      <p class="checkout-pay-note">Wallet payment receipt saved on this device.</p>
    </div>`;
  qs('#payResultActions').innerHTML = `
    <button type="button" class="btn btn-outline" data-close-modal="checkoutModal">Close</button>
    <button type="button" class="btn btn-primary" id="payCopyReceiptBtn">Copy receipt</button>`;
  qs('#payCopyReceiptBtn')?.addEventListener('click', () => {
    const lines = [
      'MeraKhana AI payment',
      `Order: ${order.id}`,
      `Plan: ${order.plan_name} (${cycleLabel(order.cycle)})`,
      `Base price: ${formatWalletPKR(order.base_price_pkr ?? order.price_pkr)}`,
      `Wallet discount: - ${formatWalletPKR(order.wallet_discount_pkr ?? 0)}`,
      `Amount: ${formatWalletPKR(order.price_pkr)}`,
      `Method: ${WALLET_PAYMENT_METHOD}`,
      `Balance left: ${formatWalletPKR(remaining)}`,
      `Verified: ${order.verified_at}`,
      'Status: Paid from wallet'
    ].filter(Boolean);
    navigator.clipboard.writeText(lines.join('\n'))
      .then(() => showToast('Receipt copied.', 'success'))
      .catch(() => showToast('Could not copy. Please select the text manually.', 'error'));
  });
}

function fillPayStep() {
  if (!state.order || !state.account) return;
  qs('#payAmount').textContent = formatPKR(state.order.price_pkr);
  qs('#payOrderRef').textContent = state.order.id;
  qs('#payAccountSummary').innerHTML = `
    <div class="pay-mini">
      ${paymentLogoHTML(state.account)}
      <div>
        <strong>${escapeHtml(state.account.name)}</strong>
        <span>${escapeHtml(state.account.numberDisplay)} · ${escapeHtml(state.account.title)}</span>
      </div>
    </div>`;

  qs('#payPreview').hidden = true;
  qs('#payPreview').removeAttribute('src');
  qs('#payScreenshot').value = '';
  qs('#payError').textContent = '';
  qs('#paySubmitBtn').disabled = true;
  qs('#payRestartBtn').hidden = true;
  state.screenshot = null;
}

function startTimer() {
  clearTimer();
  updateTimer();
  if (state.active && Date.now() < Date.parse(state.active.expires_at) && state.active.status !== 'expired') {
    state.timerId = setInterval(updateTimer, 1000);
  }
}

function clearTimer() {
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
}

function updateTimer() {
  const order = state.active;
  if (!order) return;

  const end = Date.parse(order.expires_at);
  const left = Math.max(0, end - Date.now());
  const totalSec = Math.ceil(left / 1000);
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  const clock = `${mm}:${ss}`;
  const expired = left <= 0;

  const isOpen = state.order && state.order.id === order.id;
  if (isOpen) {
    qs('#payCountdown').textContent = clock;
    qs('#payTimerBox').classList.toggle('warn', left <= 5 * 60 * 1000);
  }

  if (expired) {
    if (order.status !== 'expired') {
      order.status = 'expired';
      persistActive(order);
      updateRequest(order);
    }
    if (isOpen) applyExpiredUI();
    clearTimer();
  }
}

function applyExpiredUI() {
  state.expired = true;
  qs('#paySubmitBtn').disabled = true;
  qs('#payRestartBtn').hidden = false;
  qs('#payError').textContent = 'The 30-minute payment window has expired. Start a new window if you still want to pay.';
}

function persistActive(order) {
  state.active = order;
  try { localStorage.setItem(ACTIVE_KEY, JSON.stringify(order)); } catch {}
}

function clearActive() {
  state.active = null;
  try { localStorage.removeItem(ACTIVE_KEY); } catch {}
}

function readActive() {
  try {
    const value = JSON.parse(localStorage.getItem(ACTIVE_KEY) || 'null');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function restoreActivePayment() {
  const saved = readActive();
  if (!saved) return;
  const plan = PLANS.find(p => p.id === saved.plan_id);
  const account = getAccount(saved.account?.id);
  if (!plan || !account) {
    clearActive();
    return;
  }
  saved.plan_name = plan.name;
  state.active = saved;
}

function openActivePayment() {
  if (!state.active) restoreActivePayment();
  const order = state.active;
  if (!order) return;

  const plan = PLANS.find(p => p.id === order.plan_id);
  const account = getAccount(order.account?.id);
  if (!plan || !account) {
    clearActive();
    showToast('Saved payment could not be restored. Please start again.', 'error');
    return;
  }

  state.selected = { plan, cycle: order.cycle, price: order.price_pkr };
  state.account = account;
  state.order = order;
  state.expired = Date.now() >= Date.parse(order.expires_at) || order.status === 'expired';
  state.verifying = false;

  qs('#checkoutPlanLabel').textContent = `${plan.name} plan · ${cycleLabel(order.cycle)}`;
  renderCheckoutSummary();
  fillPayStep();
  showStep('pay');
  openModal('checkoutModal');
  startTimer();
}

/* ---------------- screenshot + AI check ---------------- */

async function handleScreenshot(file) {
  if (!file) return;
  const invalid = validateImageFile(file);
  if (invalid) {
    qs('#payError').textContent = invalid;
    return;
  }
  try {
    const raw = await readFileAsDataURL(file);
    const compressed = await compressImage(raw, 1280, 0.82);
    state.screenshot = compressed;
    const preview = qs('#payPreview');
    preview.src = compressed;
    preview.hidden = false;
    qs('#payError').textContent = '';
    qs('#paySubmitBtn').disabled = state.expired;
  } catch {
    qs('#payError').textContent = 'Could not read that image. Please try another screenshot.';
  }
}

async function verifyPayment() {
  if (!state.order || !state.screenshot || state.verifying) return;
  if (Date.now() > Date.parse(state.order.expires_at)) {
    updateTimer();
    return;
  }

  state.verifying = true;
  const btn = qs('#paySubmitBtn');
  setButtonLoading(btn, true, 'Checking screenshot...');
  qs('#payError').textContent = '';

    try {
      const referral = getSavedReferral();
      const res = await fetch(VERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: state.screenshot,
          expected_amount_pkr: state.order.price_pkr,
          recipient_name: PAYMENT_TITLE,
          window_start: state.order.created_at,
          window_end: state.order.expires_at,
          payment_app: state.account?.name || '',
          order_ref: state.order.id,
          user_id: state.session?.user?.id || null,
          email: state.session?.user?.email || null,
          referral_code: referral?.code || '',
          plan_id: state.order.plan_id,
          plan_name: state.order.plan_name,
          cycle: state.order.cycle
        })
      });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Payment check failed (${res.status}).`);

    if (data.verified) {
      completeOrder(data);
    } else {
      showVerificationFailed(data);
    }
  } catch (err) {
    qs('#payError').textContent = err.message || 'Could not verify the payment. Please try again.';
  } finally {
    state.verifying = false;
    setButtonLoading(btn, false);
    if (state.expired) btn.disabled = true;
  }
}

function completeOrder(data) {
  const extracted = data.extracted || {};
  const order = {
    ...state.order,
    status: 'verified',
    verified_at: new Date().toISOString(),
    verified_by: data.verified_by || 'ai_screenshot',
    transaction: {
      amount_pkr: extracted.amount_pkr,
      recipient_name: extracted.recipient_name,
      payment_app: extracted.payment_app,
      transaction_time: extracted.transaction_time,
      transaction_id: extracted.transaction_id,
      status_text: extracted.status_text,
      confidence: extracted.confidence
    }
  };
  state.order = order;
  clearTimer();
  clearActive();
  saveOrder(order);
  updateRequest(order);
  refreshPlanUI();
  recordAffiliateConversion(order).catch(() => {});

  qs('#payResultBox').innerHTML = `
    <div class="pay-result success">
      <div class="pay-result-icon" aria-hidden="true">✓</div>
      <h3>Payment verified</h3>
      <p class="muted">Your payment screenshot matches the order amount, recipient and time window.</p>
      <div class="checkout-summary" style="background:transparent;border:none;padding:0;margin-top:14px;">
        <div class="checkout-row"><span>Order</span><strong>${escapeHtml(order.id)}</strong></div>
        <div class="checkout-row"><span>Plan</span><strong>${escapeHtml(order.plan_name)} · ${escapeHtml(cycleLabel(order.cycle))}</strong></div>
        <div class="checkout-row"><span>Amount paid</span><strong>${escapeHtml(formatPKR(extracted.amount_pkr ?? order.price_pkr))}</strong></div>
        <div class="checkout-row"><span>Paid to</span><strong>${escapeHtml(extracted.recipient_name || PAYMENT_TITLE)}</strong></div>
        <div class="checkout-row"><span>Method</span><strong>${escapeHtml(extracted.payment_app || order.account.name)}</strong></div>
        ${extracted.transaction_id ? `<div class="checkout-row"><span>Transaction ID</span><strong>${escapeHtml(extracted.transaction_id)}</strong></div>` : ''}
        ${extracted.transaction_time ? `<div class="checkout-row"><span>Paid at</span><strong>${escapeHtml(extracted.transaction_time)}</strong></div>` : ''}
      </div>
      <p class="checkout-pay-note">AI verified this screenshot automatically. Keep the original screenshot until your plan is active on your account.</p>
    </div>`;
  qs('#payResultActions').innerHTML = `
    <button type="button" class="btn btn-outline" data-close-modal="checkoutModal">Close</button>
    <button type="button" class="btn btn-primary" id="payCopyReceiptBtn">Copy receipt</button>`;
  qs('#payCopyReceiptBtn')?.addEventListener('click', () => copyReceipt(order, extracted));
  showStep('result');
  showToast('Payment verified. Order saved on this device.', 'success', 4500);
}

function copyReceipt(order, extracted) {
  const lines = [
    'MeraKhana AI payment',
    `Order: ${order.id}`,
    `Plan: ${order.plan_name} (${cycleLabel(order.cycle)})`,
    `Amount: ${formatPKR(extracted.amount_pkr ?? order.price_pkr)}`,
    `Paid to: ${extracted.recipient_name || PAYMENT_TITLE}`,
    `Method: ${extracted.payment_app || order.account.name}`,
    extracted.transaction_id ? `Transaction ID: ${extracted.transaction_id}` : '',
    extracted.transaction_time ? `Paid at: ${extracted.transaction_time}` : '',
    `Verified: ${order.verified_at}`,
    'Status: AI-verified screenshot'
  ].filter(Boolean);
  navigator.clipboard.writeText(lines.join('\n'))
    .then(() => showToast('Receipt copied.', 'success'))
    .catch(() => showToast('Could not copy. Please select the text manually.', 'error'));
}

function showVerificationFailed(data) {
  const extracted = data.extracted || {};
  const failures = Array.isArray(data.failures) && data.failures.length
    ? data.failures
    : ['The screenshot does not match this payment.'];
  qs('#payResultBox').innerHTML = `
    <div class="pay-result failed">
      <div class="pay-result-icon" aria-hidden="true">!</div>
      <h3>Payment not verified</h3>
      <p class="muted">AI checked the screenshot but could not confirm this payment.</p>
      <ul class="pay-failures">
        ${failures.map(f => `<li>${escapeHtml(f)}</li>`).join('')}
      </ul>
      <div class="pay-extracted">
        <div class="checkout-row"><span>Amount found</span><strong>${extracted.amount_pkr != null ? escapeHtml(formatPKR(extracted.amount_pkr)) : 'Not found'}</strong></div>
        <div class="checkout-row"><span>Recipient found</span><strong>${escapeHtml(extracted.recipient_name || 'Not found')}</strong></div>
        <div class="checkout-row"><span>Time found</span><strong>${escapeHtml(extracted.transaction_time || 'Not found')}</strong></div>
        <div class="checkout-row"><span>Status</span><strong>${escapeHtml(extracted.status_text || 'Not found')}</strong></div>
        <div class="checkout-row"><span>Expected amount</span><strong>${escapeHtml(formatPKR(state.order.price_pkr))}</strong></div>
        <div class="checkout-row"><span>Expected recipient</span><strong>${escapeHtml(PAYMENT_TITLE)}</strong></div>
      </div>
      <p class="checkout-pay-note">Upload a clear screenshot that shows the amount, the recipient name "${escapeHtml(PAYMENT_TITLE)}", and the date and time of payment.</p>
    </div>`;

  const failedPlanId = state.order?.plan_id;
  const failedCycle = state.order?.cycle || state.cycle;
  if (state.order) {
    state.order.status = 'failed';
    updateRequest(state.order);
  }
  clearTimer();
  clearActive();
  refreshPlanUI();

  qs('#payResultActions').innerHTML = `
    <button type="button" class="btn btn-outline" data-close-modal="checkoutModal">Close</button>
    <button type="button" class="btn btn-primary" id="payRetryBtn">Try again</button>`;
  qs('#payRetryBtn')?.addEventListener('click', () => {
    if (!failedPlanId) {
      showStep('method');
      return;
    }
    state.cycle = failedCycle;
    renderToggle();
    renderPlans();
    openCheckout(failedPlanId);
  });
  showStep('result');
}

/* ---------------- storage ---------------- */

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

function saveRequest(order) {
  const list = readList(REQUESTS_KEY).filter(r => r.id !== order.id);
  list.unshift({ ...order, name: state.session?.user?.user_metadata?.full_name || 'Guest', email: state.session?.user?.email || null });
  writeList(REQUESTS_KEY, list);
}

function updateRequest(order) {
  const list = readList(REQUESTS_KEY);
  const idx = list.findIndex(r => r.id === order.id);
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...order };
  } else {
    list.unshift(order);
  }
  writeList(REQUESTS_KEY, list);
}

function saveOrder(order) {
  const list = readList(ORDERS_KEY).filter(o => o.id !== order.id);
  list.unshift(order);
  writeList(ORDERS_KEY, list, 50);
}

/* ---------------- wiring ---------------- */

function wireCheckout() {
  qs('#payMethodGrid')?.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-account]');
    if (!tile) return;
    selectAccount(tile.dataset.account);
  });

  qs('#payContinueBtn')?.addEventListener('click', () => {
    if (!state.account) {
      showToast('Choose a payment method first.', 'error');
      return;
    }
    if (state.account.id === 'wallet') {
      payFromWallet();
      return;
    }
    startPaymentWindow();
  });

  qs('#payPickBtn')?.addEventListener('click', () => qs('#payScreenshot')?.click());
  qs('#payScreenshot')?.addEventListener('change', (e) => handleScreenshot(e.target.files?.[0]));
  qs('#paySubmitBtn')?.addEventListener('click', verifyPayment);

  qs('#payRestartBtn')?.addEventListener('click', () => {
    startPaymentWindow();
    showToast('New 30-minute payment window started. Send a new payment if needed.', 'info', 4200);
  });

  const navTimer = qs('#navPayTimer');
  navTimer?.addEventListener('click', openActivePayment);
  navTimer?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openActivePayment();
    }
  });

  document.addEventListener('merakhana:resume-payment', openActivePayment);
}

function refreshPlanUI() {
  state.activePlan = getActivePlan(state.session);
  const planSlot = qs('#pricingPlanCard');
  if (planSlot) planSlot.innerHTML = state.activePlan ? renderPlanStatusCard(state.activePlan, state.session) : '';
  const transactions = getTransactions(state.session);
  const txSlot = qs('#pricingTransactions');
  if (txSlot) txSlot.innerHTML = transactions.length ? renderTransactionsCard(transactions, 'Your transactions') : '';
  renderPlans();
}

async function init() {
  const locked = new URLSearchParams(location.search).get('locked') === '1';
  if (locked) showToast('Please buy plan first to start.', 'error', 5000);
  try { sessionStorage.removeItem('mk_buy_plan_msg'); } catch {}
  wireModalClosers();
  renderToggle();
  renderPlans();
  wireCheckout();
  restoreActivePayment();

  state.session = await getSession().catch(() => null);
  if (!state.session) showToast('Your session has expired. Please log in again.', 'error', 5000);

  if (new URLSearchParams(location.search).get('resume') === '1' && state.active) {
    openActivePayment();
  }

  for (const btn of qsa('#billingToggle [data-cycle]')) {
    btn.addEventListener('click', () => {
      state.cycle = btn.dataset.cycle;
      renderToggle();
      renderPlans();
    });
  }

  state.wallet = await loadWalletState(state.session).catch(() => getWallet(state.session));
  renderPayMethods();
  const authBox = qs('#navAuth');
  if (authBox && state.session) {
    authBox.innerHTML = `
      <a class="btn btn-ghost" href="dashboard.html">Dashboard</a>
      <a class="btn btn-primary" href="scanner.html?autocamera=1">Scan food</a>`;
  }

  state.activePlan = getActivePlan(state.session);
  refreshPlanUI();
  wireCancelPlan(state.session, () => {
    clearTimer();
    state.active = null;
    state.order = null;
    state.screenshot = null;
    state.expired = false;
    refreshPlanUI();
  });
}

init();
