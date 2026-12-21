import { getActivePlan } from './subscription.js';
import { showToast } from './app.js';

export function hasAppAccess(session = null) {
  return !!getActivePlan(session);
}

export function canUseCsvExport(session = null) {
  const active = getActivePlan(session);
  if (!active) return false;
  if (active.plan_id === 'trial' || active.source === 'trial') return true;
  return ['plus', 'pro'].includes(String(active.plan_id || '').toLowerCase());
}

export function enforceAppAccess(session = null, { allow = false } = {}) {
  if (allow || hasAppAccess(session)) return true;
  const path = (location.pathname.split('/').pop() || '').toLowerCase();
  const allowed = new Set(['pricing.html', 'wallet.html', 'login.html', 'signup.html', 'index.html', 'admin.html']);
  if (allowed.has(path)) return true;
  showToast('Please buy plan first to start.', 'error', 5000);
  showBuyPlanBlock();
  return false;
}

function showBuyPlanBlock() {
  if (document.getElementById('mkPlanGate')) return;
  const el = document.createElement('div');
  el.id = 'mkPlanGate';
  el.className = 'mk-plan-gate';
  el.innerHTML = `
    <div class="mk-plan-gate-card" role="dialog" aria-modal="true" aria-label="Plan required">
      <div class="mk-plan-gate-lock" aria-hidden="true">
        <span class="mk-plan-gate-ring"></span>
        <span class="mk-plan-gate-ring ring2"></span>
        <div class="mk-plan-gate-lock-badge">
          <svg class="mk-plan-gate-lock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path class="mk-lock-shackle" d="M7 11V7a5 5 0 0 1 10 0v4"/>
            <rect class="mk-lock-body" x="5" y="11" width="14" height="10" rx="2.4"/>
            <circle class="mk-lock-dot" cx="12" cy="16" r="1.2" fill="currentColor" stroke="none"/>
          </svg>
        </div>
      </div>
      <div class="mk-plan-gate-kicker">Access locked</div>
      <h2 class="mk-plan-gate-title">Plan required</h2>
      <p class="mk-plan-gate-msg">Please buy plan first to start.</p>
      <a href="pricing.html" class="btn btn-primary mk-plan-gate-btn">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2 4 6v6c0 5 3.4 8.7 8 10 4.6-1.3 8-5 8-10V6l-8-4Z"/><path d="m9 12 2 2 4-5"/></svg>
        <span>Buy plan</span>
      </a>
      <p class="mk-plan-gate-note">Your trial ended. Pick a plan to unlock dashboard, scan, diary, and AI coach.</p>
    </div>`;
  document.body.appendChild(el);
  document.body.classList.add('mk-plan-gate-open');
}
