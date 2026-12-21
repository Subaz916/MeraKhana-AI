import { requireAuth, applyUserToShell, wireLogoutButtons, getSession, getDisplayName, getUserInitials } from './auth.js';
import { initShell, showToast, qs, qsa, escapeHtml, setButtonLoading, readFileAsDataURL, compressImage, validateImageFile, uid } from './app.js';
import { PUBLIC_CONFIG } from './config.js';
import { loadWalletState, claimReferralReward, getPendingReferralCode, clearPendingReferralCode, getTrialStatus, formatPKR, renderWalletCard, ensureTrialForUser, walletDbMode, walletApiRequest, createWalletDeposit, listWalletDeposits, updateWalletDeposit, creditWalletDeposit, DEPOSIT_MIN_PKR, DEPOSIT_MAX_PKR } from './wallet.js';
import { getReferralLink } from './affiliate.js';
import { PAYMENT_ACCOUNTS, PAYMENT_TITLE, getAccount, paymentLogoHTML } from './payment-accounts.js';

initShell();

const VERIFY_URL = `${PUBLIC_CONFIG.API_BASE || ''}/api/verify-payment`;
const DEPOSIT_WINDOW_MS = 30 * 60 * 1000;
const QUICK_AMOUNTS = [100, 250, 500, 1000, 1500];
let session = null;
let state = null;
let renderAll = () => {};
const depositState = {
  account: null,
  record: null,
  screenshot: null,
  verifying: false,
  timerId: null,
  failure: ''
};

setInterval(() => {
  document.querySelectorAll('[data-trial-ends]').forEach(el => {
    const end = Date.parse(el.getAttribute('data-trial-ends') || '');
    if (Number.isNaN(end)) return;
    const ms = Math.max(0, end - Date.now());
    const t = Math.floor(ms / 1000);
    const d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    el.textContent = d > 0 ? `${d}d ${h}h ${m}m left` : `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} left`;
  });
}, 1000);

function roundPkr(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function currentEmail() {
  return String(session?.user?.email || 'guest@local').toLowerCase();
}

function statusBadge(status) {
  const s = String(status || 'pending').toLowerCase();
  const cls = ['verified', 'completed'].includes(s) ? 'verified' : (['expired', 'cancelled', 'rejected', 'failed'].includes(s) ? 'expired' : 'pending');
  const label = s.charAt(0).toUpperCase() + s.slice(1);
  return `<span class="tx-status ${cls}">${escapeHtml(label)}</span>`;
}

function clearDepositTimer() {
  if (depositState.timerId) {
    clearInterval(depositState.timerId);
    depositState.timerId = null;
  }
}

function updateDepositTimer() {
  const record = depositState.record;
  const el = qs('#depositCountdown');
  if (!record || !el) return;
  const end = Date.parse(record.window_end || '');
  const left = Math.max(0, end - Date.now());
  const totalSec = Math.ceil(left / 1000);
  el.textContent = `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`;
  qs('#depositTimerBox')?.classList.toggle('warn', left <= 5 * 60 * 1000);
  if (left <= 0 && record.status === 'pending') {
    updateWalletDeposit(session, record.id, { status: 'expired' });
    record.status = 'expired';
    const error = qs('#depositError');
    if (error) error.textContent = 'Payment window expired. Start a new deposit.';
    clearDepositTimer();
  }
}

function startDepositTimer() {
  clearDepositTimer();
  updateDepositTimer();
  if (depositState.record?.status === 'pending') {
    depositState.timerId = setInterval(updateDepositTimer, 1000);
  }
}

function depositAmount() {
  const raw = Number(qs('#depositAmount')?.value);
  return Number.isFinite(raw) ? Math.round(raw) : 0;
}

function updateDepositContinue() {
  const btn = qs('#depositContinueBtn');
  if (!btn) return;
  const amountValid = depositAmount() >= DEPOSIT_MIN_PKR && depositAmount() <= DEPOSIT_MAX_PKR;
  const valid = amountValid && Boolean(depositState.account);
  btn.disabled = !valid;
  btn.textContent = amountValid ? 'Continue to deposit' : `Enter ${formatPKR(DEPOSIT_MIN_PKR)} - ${formatPKR(DEPOSIT_MAX_PKR)}`;
}

function selectDepositAccount(id) {
  depositState.account = getAccount(id);
  for (const tile of qsa('#depositMethodGrid [data-deposit-account]')) {
    const active = tile.dataset.depositAccount === id;
    tile.classList.toggle('active', active);
    tile.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  const box = qs('#depositAccountBox');
  if (box && depositState.account) {
    const acc = depositState.account;
    box.hidden = false;
    box.innerHTML = `
      <div class="pay-account-head">
        ${paymentLogoHTML(acc)}
        <div><div class="pay-account-title">Send to ${escapeHtml(acc.title)}</div><div class="pay-account-kind">${escapeHtml(acc.name)} · ${escapeHtml(acc.kind)}</div></div>
      </div>
      <div class="pay-account-row"><span class="pay-account-label">Account number</span><strong class="pay-account-number">${escapeHtml(acc.numberDisplay)}</strong><button type="button" class="btn btn-ghost btn-sm" id="depositCopyBtn">Copy</button></div>
      <div class="pay-account-row"><span class="pay-account-label">Account title</span><strong>${escapeHtml(acc.title)}</strong></div>
      <p class="muted small">${escapeHtml(acc.hint)}</p>`;
    qs('#depositCopyBtn')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(acc.number || acc.numberDisplay);
        showToast('Account number copied.', 'success');
      } catch {
        showToast('Could not copy. Please enter the number manually.', 'error');
      }
    });
  }
  updateDepositContinue();
}

async function startDeposit() {
  if (depositState.verifying) return;
  const amount = depositAmount();
  const error = qs('#depositError');
  if (amount < DEPOSIT_MIN_PKR || amount > DEPOSIT_MAX_PKR) {
    if (error) error.textContent = `Deposit amount must be between ${formatPKR(DEPOSIT_MIN_PKR)} and ${formatPKR(DEPOSIT_MAX_PKR)}.`;
    return;
  }
  const acc = depositState.account;
  if (!acc) {
    if (error) error.textContent = 'Choose a payment method first.';
    return;
  }

  const now = Date.now();
  const record = {
    id: uid('dep'),
    deposit_id: '',
    order_ref: `WD-${uid().toUpperCase().slice(0, 10)}`,
    email: currentEmail(),
    amount_pkr: amount,
    payment_method: acc.name,
    account_id: acc.id,
    account_number: acc.number,
    account_title: acc.title,
    status: 'pending',
    window_start: new Date(now).toISOString(),
    window_end: new Date(now + DEPOSIT_WINDOW_MS).toISOString(),
    created_at: new Date(now).toISOString(),
    source: 'device'
  };

  depositState.verifying = true;
  const btn = qs('#depositContinueBtn');
  setButtonLoading(btn, true, 'Creating request...');
  if (error) error.textContent = '';

  try {
    if (walletDbMode()) {
      try {
        const payload = await walletApiRequest('/api/wallet-deposit', {
          method: 'POST',
          body: JSON.stringify(record)
        });
        record.id = payload.deposit?.id || record.id;
        record.deposit_id = payload.deposit?.id || '';
        record.order_ref = payload.deposit?.order_ref || record.order_ref;
        record.status = payload.deposit?.status || 'pending';
        record.source = 'database';
      } catch (err) {
        if (err.status !== 401 && err.code !== 'WALLET_SQL_NOT_APPLIED') throw err;
        record.source = 'device-offline';
      }
    }
    createWalletDeposit(session, record);
    depositState.record = record;
    depositState.screenshot = null;
    depositState.failure = '';
    renderDepositSection();
    startDepositTimer();
    showToast('Deposit request created. Send the exact amount, then upload the screenshot.', 'info', 5000);
  } catch (err) {
    if (error) error.textContent = err.message || 'Could not create deposit request.';
    showToast(err.message || 'Could not create deposit request.', 'error');
  } finally {
    depositState.verifying = false;
    setButtonLoading(btn, false);
    updateDepositContinue();
  }
}

async function handleDepositScreenshot(file) {
  if (!file) return;
  const error = qs('#depositError');
  const invalid = validateImageFile(file);
  if (invalid) {
    if (error) error.textContent = invalid;
    return;
  }
  try {
    const raw = await readFileAsDataURL(file);
    depositState.screenshot = await compressImage(raw, 1280, 0.82);
    const preview = qs('#depositPreview');
    if (preview) {
      preview.src = depositState.screenshot;
      preview.hidden = false;
    }
    if (error) error.textContent = '';
    const btn = qs('#depositVerifyBtn');
    if (btn) btn.disabled = false;
  } catch {
    if (error) error.textContent = 'Could not read that image. Please try another screenshot.';
  }
}

function buildDepositNote(data) {
  const extracted = data?.extracted || {};
  return [
    extracted.transaction_id ? `Txn ${extracted.transaction_id}` : '',
    extracted.transaction_time ? `Paid ${extracted.transaction_time}` : '',
    'AI verified screenshot'
  ].filter(Boolean).join(' · ');
}

async function settleDepositLocal(result) {
  const record = depositState.record;
  creditWalletDeposit(session, {
    id: record.id,
    deposit_id: record.deposit_id || record.id,
    order_ref: record.order_ref,
    amount: record.amount_pkr,
    method: record.payment_method,
    note: result.note || 'Deposit verified by screenshot',
    meta: { verified_by: result.verified_by || 'local' }
  });
}

async function verifyDeposit() {
  const record = depositState.record;
  if (!record || !depositState.screenshot || depositState.verifying) return;
  if (Date.now() > Date.parse(record.window_end || '')) {
    updateDepositTimer();
    return;
  }

  depositState.verifying = true;
  const btn = qs('#depositVerifyBtn');
  const error = qs('#depositError');
  setButtonLoading(btn, true, 'Checking screenshot...');
  if (error) error.textContent = '';

  try {
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUrl: depositState.screenshot,
        expected_amount_pkr: record.amount_pkr,
        recipient_name: PAYMENT_TITLE,
        window_start: record.window_start,
        window_end: record.window_end,
        payment_app: record.payment_method,
        order_ref: record.order_ref,
        user_id: session?.user?.id || null,
        email: currentEmail()
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Deposit check failed (${res.status}).`);

    if (!data.verified) {
      const failures = Array.isArray(data.failures) && data.failures.length ? data.failures : ['Screenshot does not match this deposit.'];
      updateWalletDeposit(session, record.id, { status: 'failed', note: failures.join('; ') });
      record.status = 'failed';
      depositState.failure = failures.join(' · ');
      if (walletDbMode() && record.source === 'database') {
        try {
          await walletApiRequest('/api/wallet-deposit', {
            method: 'POST',
            body: JSON.stringify({ action: 'confirm', deposit_id: record.deposit_id || record.id, order_ref: record.order_ref, status: 'rejected', note: failures.join('; ') })
          });
        } catch {}
      }
      clearDepositTimer();
      renderDepositSection();
      const detail = qs('#depositError');
      if (detail) detail.textContent = depositState.failure;
      showToast(`Deposit not verified: ${failures[0] || 'Check screenshot details.'}`, 'error', 6000);
      return;
    }

    const note = buildDepositNote(data);
    let credited = false;
    if (walletDbMode() && record.source === 'database') {
      try {
        await walletApiRequest('/api/wallet-deposit', {
          method: 'POST',
          body: JSON.stringify({
            action: 'confirm',
            deposit_id: record.deposit_id || record.id,
            order_ref: record.order_ref,
            status: 'verified',
            verified_by: 'ai_screenshot',
            note
          })
        });
        credited = true;
      } catch (err) {
        if (err.code === 'ALREADY_PROCESSED' || err.code === 'DEPOSIT_FAILED') credited = true;
        else if (err.status === 401 || err.code === 'WALLET_SQL_NOT_APPLIED' || err.code === 'DEPOSIT_NOT_FOUND' || err.code === 'BAD_REQUEST' || /not found/i.test(err.message || '')) credited = false;
        else throw err;
      }
    }
    if (!credited) {
      await settleDepositLocal({ note, verified_by: 'ai_screenshot' });
    }

    state = await loadWalletState(session);
    clearDepositTimer();
    depositState.record = null;
    depositState.screenshot = null;
    renderAll();
    showToast(`Deposit credited: ${formatPKR(record.amount_pkr)}.`, 'success', 5000);
  } catch (err) {
    if (error) error.textContent = err.message || 'Could not verify deposit.';
    showToast(err.message || 'Could not verify deposit.', 'error', 5000);
  } finally {
    depositState.verifying = false;
    setButtonLoading(btn, false);
  }
}

function startNewDeposit() {
  clearDepositTimer();
  depositState.record = null;
  depositState.account = null;
  depositState.screenshot = null;
  depositState.failure = '';
  renderDepositSection();
}

function renderDepositSection() {
  const root = qs('#walletDepositBox');
  if (!root) return;
  const record = depositState.record;

  if (record) {
    const acc = getAccount(record.account_id) || { name: record.payment_method, title: record.account_title, numberDisplay: record.account_number, kind: 'Manual payment' };
    root.innerHTML = `
      <div class="card card-pad wallet-deposit-card" style="margin-bottom:20px;">
        <div class="card-header">
          <div><h2 class="card-title">Complete your deposit</h2><p class="card-sub">Send the exact amount, then upload the payment screenshot.</p></div>
          <span class="plan-status-badge">${escapeHtml(formatPKR(record.amount_pkr))}</span>
        </div>
        <div class="pay-timer" id="depositTimerBox"><span class="pay-timer-label">Time left to complete deposit</span><strong id="depositCountdown">30:00</strong></div>
        <div class="pay-account">
          <div class="pay-account-row"><span class="pay-account-label">Order</span><strong>${escapeHtml(record.order_ref)}</strong></div>
          <div class="pay-account-row"><span class="pay-account-label">Amount</span><strong>${escapeHtml(formatPKR(record.amount_pkr))}</strong></div>
          <div class="pay-account-row"><span class="pay-account-label">Send to</span><strong>${escapeHtml(acc.title)} · ${escapeHtml(acc.numberDisplay)}</strong></div>
          <p class="muted small">Use order ${escapeHtml(record.order_ref)} as payment reference if your app allows it.</p>
        </div>
        <h3 class="checkout-step-title">Upload payment screenshot</h3>
        <div class="pay-upload" id="depositUploadBox">
          <input type="file" id="depositScreenshot" accept="image/*" hidden>
          <button type="button" class="pay-upload-btn" id="depositPickBtn"><span>Choose screenshot</span><small>JPG, PNG or WEBP</small></button>
          <img id="depositPreview" alt="Deposit screenshot preview" hidden>
        </div>
        <p class="form-error" id="depositError" role="alert"></p>
        <p class="checkout-pay-note">AI checks amount, recipient, and payment time. Credit is added once the screenshot matches.</p>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" id="depositNewBtn">Start new deposit</button>
          <button type="button" class="btn btn-primary" id="depositVerifyBtn" disabled>Verify and credit</button>
        </div>
      </div>`;

    qs('#depositPickBtn')?.addEventListener('click', () => qs('#depositScreenshot')?.click());
    qs('#depositScreenshot')?.addEventListener('change', (e) => handleDepositScreenshot(e.target.files?.[0]));
    qs('#depositVerifyBtn')?.addEventListener('click', verifyDeposit);
    qs('#depositNewBtn')?.addEventListener('click', startNewDeposit);
    startDepositTimer();
    return;
  }

  const deposits = listWalletDeposits(session).slice(0, 10);
  const rows = deposits.map(d => `
    <tr>
      <td>${d.created_at ? new Date(d.created_at).toLocaleString() : '—'}<span class="tx-meta">${escapeHtml(d.order_ref || d.id)}</span></td>
      <td>${escapeHtml(d.payment_method || 'Manual payment')}</td>
      <td>${escapeHtml(formatPKR(d.amount_pkr))}</td>
      <td>${statusBadge(d.status)}</td>
    </tr>`).join('') || `<tr><td colspan="4" class="wallet-empty">No deposit requests yet.</td></tr>`;

  root.innerHTML = `
    <div class="card card-pad wallet-deposit-card" style="margin-bottom:20px;">
      <div class="card-header">
        <div><h2 class="card-title">Deposit wallet balance</h2><p class="card-sub">Pay with an existing method, verify screenshot, then use balance on plans.</p></div>
        <span class="plan-status-badge">${escapeHtml(formatPKR(DEPOSIT_MIN_PKR))} - ${escapeHtml(formatPKR(DEPOSIT_MAX_PKR))}</span>
      </div>
      <div class="wallet-deposit-grid">
        <div>
          <label class="field-label" for="depositAmount" style="margin-bottom:6px;">Deposit amount (PKR)</label>
          <input id="depositAmount" class="form-input" type="number" min="${DEPOSIT_MIN_PKR}" max="${DEPOSIT_MAX_PKR}" step="1" value="${DEPOSIT_MIN_PKR}">
          <div class="deposit-quick">${QUICK_AMOUNTS.map(v => `<button type="button" class="btn btn-ghost btn-sm" data-deposit-amount="${v}">${escapeHtml(formatPKR(v))}</button>`).join('')}</div>
          <p class="form-error" id="depositError" role="alert">${escapeHtml(depositState.failure)}</p>
          <label class="field-label" style="margin-bottom:6px;">Payment method</label>
          <div class="deposit-methods" id="depositMethodGrid">${PAYMENT_ACCOUNTS.map(acc => `
            <button type="button" class="pay-method pay-method-logo-only" data-deposit-account="${acc.id}" aria-pressed="false" aria-label="${escapeHtml(acc.name)}" title="${escapeHtml(acc.name)}">
              ${paymentLogoHTML(acc)}
            </button>`).join('')}</div>
          <div class="deposit-account" id="depositAccountBox" hidden></div>
          <button type="button" class="btn btn-primary" id="depositContinueBtn" disabled>Continue to deposit</button>
        </div>
        <div class="wallet-deposit-help">
          <strong>Deposit limits</strong>
          <p>Minimum ${escapeHtml(formatPKR(DEPOSIT_MIN_PKR))}. Maximum ${escapeHtml(formatPKR(DEPOSIT_MAX_PKR))} per deposit.</p>
          <strong>How it works</strong>
          <p>1. Choose JazzCash, SadaPay, ZindigiPay, or Easypaisa.<br>2. Send the exact amount to the shown account.<br>3. Upload the screenshot.<br>4. Balance credits after AI verification.</p>
          <p class="muted small">Screenshot checks are a convenience, not a bank guarantee.</p>
        </div>
      </div>
    </div>
    <div class="card card-pad">
      <div class="card-header"><div><h2 class="card-title">Deposit requests</h2><p class="card-sub">Recent deposits on this device.</p></div><span class="tx-count">${deposits.length}</span></div>
      <div class="tx-wrap"><table class="tx-table"><thead><tr><th>Date / Order</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;

  qs('#depositAmount')?.addEventListener('input', updateDepositContinue);
  qsa('[data-deposit-amount]').forEach(btn => btn.addEventListener('click', () => {
    const input = qs('#depositAmount');
    if (input) input.value = String(btn.dataset.depositAmount);
    updateDepositContinue();
  }));
  qsa('#depositMethodGrid [data-deposit-account]').forEach(btn => btn.addEventListener('click', () => selectDepositAccount(btn.dataset.depositAccount)));
  qs('#depositContinueBtn')?.addEventListener('click', startDeposit);
  updateDepositContinue();
}

renderAll = function renderWalletViews() {
  const rules = state.rules || {};
  const bonusLabel = formatPKR(rules.signup_bonus_pkr || 20);
  const trialDays = Number(rules.trial_days) || 3;
  const trial = getTrialStatus(session, state);
  const user = session.user || session;
  const code = state.referral_code || '';
  const link = state.referral_link || (code ? getReferralLink(code) : '');
  const voucherText = state.first_paid_plan_free_available ? 'Available' : (state.first_paid_plan_free_claimed ? 'Used' : 'Locked');
  const sourceText = state.source === 'database' ? 'Synced with your account.' : 'Offline fallback. Reconnect to sync account values.';

  const hero = qs('#walletHero');
  if (hero) {
    const trialText = trial.active ? `<span data-trial-ends="${escapeHtml(trial.ends_at || state.trial?.ends_at || '')}">${trial.days_left} day(s) left</span>` : (state.trial?.ends_at ? 'Trial ended' : 'No trial yet');
    const trialDetail = trial.active
      ? `Ends on ${new Date(trial.ends_at).toLocaleDateString()}. Use it before it expires.`
      : (state.trial?.ends_at ? `Ended on ${new Date(state.trial.ends_at).toLocaleDateString()}.` : `New accounts receive a ${trialDays}-day trial.`);
    hero.innerHTML = `
      <div class="wallet-hero">
        <div class="wallet-hero-grid">
          <div>
            <div class="wallet-kicker">MeraKhana Wallet</div>
            <div class="wallet-balance">${formatPKR(state.balance_pkr)}</div>
            <div class="wallet-balance-sub">Referral rewards, deposits, signup bonus, and trial status for <strong>${escapeHtml(user.email || 'this account')}</strong>. ${sourceText}</div>
            <div class="wallet-hero-pills">
              <span class="wallet-pill">Bonus: ${bonusLabel}</span>
              <span class="wallet-pill">${trialDays}-Day Trial</span>
              <span class="wallet-pill">First Paid Plan Free: ${voucherText}</span>
            </div>
          </div>
          <div class="wallet-hero-side">
            <div class="label">Trial status</div>
            <div class="value">${trialText}</div>
            <div class="small">${trialDetail}</div>
          </div>
        </div>
      </div>`;
  }

  const summary = qs('#walletSummary');
  if (summary) {
    summary.innerHTML = `
      <div class="stat-card"><div class="stat-icon green"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-1"/><path d="M16 12h6v4h-6a2 2 0 1 1 0-4Z"/></svg></div><div><div class="stat-label">Wallet balance</div><div class="stat-value">${formatPKR(state.balance_pkr)}</div></div></div>
      <div class="stat-card"><div class="stat-icon blue"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg></div><div><div class="stat-label">Trial status</div><div class="stat-value">${trial.active ? trial.days_left + ' day(s) left' : (state.trial?.ends_at ? 'Ended' : 'Not started')}</div></div></div>
      <div class="stat-card"><div class="stat-icon amber"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></div><div><div class="stat-label">Referral bonus</div><div class="stat-value">${state.referral_bonus_claimed ? `${bonusLabel} claimed` : 'Not claimed'}</div></div></div>
      <div class="stat-card"><div class="stat-icon purple"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12V8H6a2 2 0 0 1-2-2c0-1.1.9-2 2-2h12v4"/><path d="M4 6v12c0 1.1.9 2 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/></svg></div><div><div class="stat-label">Free plan voucher</div><div class="stat-value">${voucherText}</div></div></div>`;
  }

  const refBox = qs('#walletReferral');
  if (refBox) {
    refBox.innerHTML = `
      <div class="card card-pad" style="margin-bottom:20px;">
        <div class="card-header"><div><h2 class="card-title">Your referral code</h2><p class="card-sub">Share this code/link. When a new user signs up with it, both accounts get ${bonusLabel} bonus and the new user gets a ${trialDays}-day trial.</p></div></div>
        <div class="wallet-ref-grid">
          <div><label class="field-label" for="walletRefCode" style="margin-bottom:6px;font-size:12px;color:var(--muted);font-weight:700;">Referral code</label><input id="walletRefCode" class="form-input" readonly value="${escapeHtml(code || 'Generating...')}"></div>
          <div><label class="field-label" for="walletRefLink" style="margin-bottom:6px;font-size:12px;color:var(--muted);font-weight:700;">Referral link</label><input id="walletRefLink" class="form-input" readonly value="${escapeHtml(link || 'Generating...')}"></div>
          <button class="btn btn-primary" id="walletCopyBtn" type="button">Copy link</button>
        </div>
        <div class="wallet-action-row">
          <a class="btn btn-outline" href="affiliate.html">Open affiliate dashboard</a>
          <a class="btn btn-outline" href="pricing.html">View plans</a>
        </div>
        <p class="wallet-note">New users can also type this code manually on the signup page.</p>
      </div>`;
    qs('#walletCopyBtn')?.addEventListener('click', async () => {
      const val = qs('#walletRefLink')?.value || '';
      if (!val || val === 'Generating...') return showToast('Referral link not ready yet.', 'error');
      try { await navigator.clipboard.writeText(val); showToast('Referral link copied.', 'success'); }
      catch { const input = qs('#walletRefLink'); input?.select(); document.execCommand('copy'); showToast('Referral link copied.', 'success'); }
    });
  }

  const root = qs('#walletRoot');
  if (root) root.innerHTML = renderWalletCard(session, state);
  renderDepositSection();
};

async function boot() {
  let found = null;
  try { found = await getSession(); } catch {}
  if (!found) {
    let local = null;
    try { local = JSON.parse(localStorage.getItem('nutriscan_demo_user') || 'null'); } catch {}
    const email = local?.email || localStorage.getItem('merakhana_last_email') || 'guest@local';
    found = local ? { user: local } : { user: { id: 'guest', email, user_metadata: { full_name: 'Guest' } } };
  }
  session = found;

  const user = session.user || session;
  try { localStorage.setItem('merakhana_last_email', String(user.email || '').toLowerCase()); } catch {}
  state = await loadWalletState(session);
  let bonusMessage = '';
  const pendingCode = getPendingReferralCode(user.email);

  const tryClaim = async (code, isPending) => {
    const result = await claimReferralReward({ code: code || '', sessionOrEmail: user.email });
    if (result.wallet) state = result.wallet;
    else state = await loadWalletState(session);
    const granted = result.granted || result.reason === 'already_rewarded' || result.reason === 'welcome_bonus' || result.reason === 'already_claimed';
    if (isPending) {
      if (granted) {
        clearPendingReferralCode(user.email);
        bonusMessage = result.granted
          ? (code ? 'Referral bonus and 3-day trial applied to your account.' : 'Welcome bonus and 3-day trial applied to your account.')
          : 'Bonus and 3-day trial are already active on your account.';
      } else if (code && (result.reason === 'invalid_code' || result.reason === 'self_referral')) {
        clearPendingReferralCode(user.email);
        try {
          const w = await claimReferralReward({ code: '', sessionOrEmail: user.email });
          if (w.wallet) state = w.wallet;
          bonusMessage = result.reason === 'self_referral'
            ? 'Own referral code not allowed. Welcome bonus and 3-day trial applied instead.'
            : 'Referral code invalid. Welcome bonus and 3-day trial applied instead.';
        } catch {
          bonusMessage = 'Referral code invalid, but welcome bonus will be retried.';
        }
      } else {
        bonusMessage = 'Bonus could not be applied yet. It will be retried when you open this page again.';
      }
    }
    return result;
  };

  if (pendingCode) {
    try {
      await tryClaim(pendingCode, true);
    } catch (err) {
      console.warn('Referral claim warning:', err.message);
      bonusMessage = 'Bonus could not be applied yet. It will be retried when you open this page again.';
      state = await loadWalletState(session);
    }
  } else if (!state.referral_bonus_claimed && !state.trial?.ends_at) {
    try {
      await tryClaim('', false);
    } catch (err) {
      console.warn('Welcome bonus warning:', err.message);
      state = await loadWalletState(session);
    }
  }

  const localTrial = ensureTrialForUser(session, state);
  if (localTrial && !state.trial?.ends_at) {
    state = { ...state, trial: localTrial, referral_bonus_claimed: true, first_paid_plan_free_available: state.first_paid_plan_free_available || !state.first_paid_plan_free_claimed, balance_pkr: Number(state.balance_pkr || 0) || 20, source: state.source || 'device' };
  }

  const displayName = getDisplayName(user) || 'User';
  const initials = getUserInitials(user) || 'U';
  const nameEl = document.getElementById('userName');
  const avatarEl = document.getElementById('userAvatar');
  if (nameEl) nameEl.textContent = displayName;
  if (avatarEl) avatarEl.textContent = initials;
  applyUserToShell(user);
  wireLogoutButtons();

  renderAll();

  const params = new URLSearchParams(location.search);
  if (params.get('deposit') === '1') {
    qs('#depositAmount')?.focus();
    showToast('Enter an amount between Rs 100 and Rs 1,500.', 'info', 4500);
  }
  if (params.get('bonus') === '1') {
    const fallback = state.referral_bonus_claimed
      ? `Referral bonus and ${Number(state.rules?.trial_days) || 3}-day trial are active on your account.`
      : 'Signup complete. Open your wallet any time to sync rewards.';
    showToast(bonusMessage || fallback, bonusMessage.includes('could not') || bonusMessage.includes('not valid') || bonusMessage.includes('own referral') ? 'error' : 'success', 5000);
    history.replaceState({}, '', 'wallet.html');
  }
}

boot().catch((err) => {
  console.error('Wallet boot error:', err);
  const root = qs('#walletRoot');
  if (root) root.innerHTML = '<div class="notice notice-error"><span class="notice-icon">!</span><div><strong>Wallet could not load.</strong><br>Reason: ' + escapeHtml(err?.message || 'Unknown error') + '<br>Please refresh the page. If this continues, check the browser console.</div></div>';
  showToast('Wallet load failed: ' + (err?.message || 'Unknown error'), 'error', 6000);
});
