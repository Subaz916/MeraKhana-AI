// js/pay-timer-bar.js
// Full-width payment timer strip shown above the navbar on every page while a
// manual payment window is open. Click it to resume payment.
const ACTIVE_KEY = 'merakhana_active_order';
const BAR_ID = 'payTimerBar';
let bar = null;
let barShown = null;

function readActive() {
  try {
    const value = JSON.parse(localStorage.getItem(ACTIVE_KEY) || 'null');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function onPricingPage() {
  return /(^|\/)pricing\.html$/i.test(location.pathname);
}

function openPayment() {
  if (onPricingPage()) {
    document.dispatchEvent(new CustomEvent('merakhana:resume-payment'));
  } else {
    location.href = 'pricing.html?resume=1';
  }
}

function ensureBar() {
  if (bar && document.body.contains(bar)) return bar;
  bar = document.getElementById(BAR_ID);
  if (bar) return bar;

  bar = document.createElement('div');
  bar.id = BAR_ID;
  bar.className = 'pay-timer-bar';
  bar.hidden = true;
  bar.setAttribute('role', 'button');
  bar.setAttribute('tabindex', '0');
  bar.setAttribute('aria-label', 'Continue pending payment');
  bar.innerHTML = `
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
    <span class="pay-timer-bar-label">Payment pending</span>
    <strong class="pay-timer-bar-count">30:00</strong>
    <span class="pay-timer-bar-cta">Continue payment</span>`;
  document.body.prepend(bar);

  bar.addEventListener('click', openPayment);
  bar.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPayment();
    }
  });
  return bar;
}

function applyOffset(visible) {
  if (visible === barShown) return;
  barShown = visible;
  document.body.classList.toggle('has-pay-timer', visible);
  if (!visible) {
    document.body.style.removeProperty('--paybar-h');
    return;
  }
  requestAnimationFrame(() => {
    if (bar) document.body.style.setProperty('--paybar-h', `${bar.offsetHeight}px`);
  });
}

function tick() {
  const el = ensureBar();
  const order = readActive();

  if (!order || order.status === 'verified' || order.status === 'failed') {
    if (!el.hidden) {
      el.hidden = true;
      applyOffset(false);
    }
    return;
  }

  const end = Date.parse(order.expires_at);
  const left = Number.isNaN(end) ? 0 : Math.max(0, end - Date.now());
  const expired = left <= 0;
  const totalSec = Math.ceil(left / 1000);
  const clock = `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`;

  el.classList.toggle('warn', !expired && left <= 5 * 60 * 1000);
  el.classList.toggle('expired', expired);
  el.querySelector('.pay-timer-bar-label').textContent = expired ? 'Payment window expired' : 'Payment pending';
  el.querySelector('.pay-timer-bar-count').textContent = clock;
  el.querySelector('.pay-timer-bar-cta').textContent = expired ? 'Start new payment' : 'Continue payment';
  el.setAttribute('aria-label', expired ? 'Payment window expired. Start a new payment.' : `Payment pending. ${clock} left. Continue payment.`);

  if (el.hidden) {
    el.hidden = false;
    applyOffset(true);
  } else {
    applyOffset(true);
  }
}

function boot() {
  if (!document.body) return;
  tick();
  setInterval(tick, 1000);
  window.addEventListener('resize', () => {
    barShown = null;
    applyOffset(!ensureBar().hidden);
  });
  window.addEventListener('pageshow', tick);
  window.addEventListener('storage', (e) => {
    if (e.key === ACTIVE_KEY) tick();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
