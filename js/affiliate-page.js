import { requireAuth, applyUserToShell, wireLogoutButtons, getSession, isDemoMode } from './auth.js';
import { enforceAppAccess } from './plan-gate.js';
import { initShell, showToast, escapeHtml, fmtDate } from './app.js';
import { ensureAffiliateProfile, getMyAffiliateStats, getReferralLink, formatPKR } from './affiliate.js';

initShell();

const emailEl = document.getElementById('affAccountEmail');
const errEl = document.getElementById('affError');
const codeEl = document.getElementById('refCode');
const linkEl = document.getElementById('refLink');
const copyBtn = document.getElementById('copyRefBtn');

function showErr(msg) {
  if (!errEl) return;
  errEl.style.display = 'block';
  errEl.textContent = msg;
}

async function loadAffiliate(sessionUser) {
  try {
    if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
    const profile = await ensureAffiliateProfile(sessionUser);
    const stats = await getMyAffiliateStats(sessionUser);
    const code = stats?.referral_code || profile?.referral_code || '';
    const link = code ? getReferralLink(code) : '';

    if (codeEl) codeEl.value = code || 'Unavailable';
    if (linkEl) linkEl.value = link || 'Unavailable';
    document.getElementById('affClicks').textContent = String(stats?.total_clicks || 0);
    document.getElementById('affConversions').textContent = String(stats?.total_conversions || 0);
    document.getElementById('affEarned').textContent = formatPKR(stats?.total_earned ?? stats?.verified_commission ?? 0);
    document.getElementById('affRate').textContent = `${stats?.conversion_rate || 0}%`;

    const conversions = stats?.conversions || [];
    const body = document.getElementById('affConvBody');
    body.innerHTML = conversions.length ? conversions.map(c => {
      const status = String(c.status || 'pending');
      const label = status.charAt(0).toUpperCase() + status.slice(1);
      return `<tr>
    <td>${c.created_at ? fmtDate(c.created_at) : '—'}</td>
    <td>${escapeHtml(c.plan_name || c.plan_id || 'Plan')}<span class="tx-meta">${escapeHtml(c.cycle || 'monthly')}</span></td>
    <td>${escapeHtml(formatPKR(c.order_amount || 0))}</td>
    <td>${escapeHtml(formatPKR(c.commission_amount || 0))}</td>
    <td><span class="tx-status ${escapeHtml(status)}">${escapeHtml(label)}</span></td>
  </tr>`;
    }).join('') : '<tr><td colspan="5" class="tx-empty">No conversions yet. Share your link to start earning.</td></tr>';
    document.getElementById('affConvCount').textContent = String(conversions.length);

    if (!code) showErr('Affiliate code was not created. Please refresh once. If you use Supabase, run supabase/fix-affiliate-admin.sql in SQL Editor.');
  } catch (err) {
    console.error(err);
    showErr(err?.message || 'Could not load affiliate data. Please refresh.');
  }
}

copyBtn?.addEventListener('click', async () => {
  const link = linkEl?.value || '';
  if (!link || link === 'Unavailable' || link === 'Generating...') { showToast('Referral link not ready yet.', 'error'); return; }
  try {
    await navigator.clipboard.writeText(link);
    showToast('Referral link copied.', 'success');
  } catch {
    linkEl?.select();
    document.execCommand('copy');
    showToast('Referral link copied.', 'success');
  }
});

try {
  let session = await getSession();
  if (session && !enforceAppAccess(session)) throw new Error('Plan required');
  if (!session) {
    session = await requireAuth();
  }
  if (!enforceAppAccess(session)) throw new Error('Plan required');
  if (session?.user) {
    applyUserToShell(session.user);
    wireLogoutButtons();
    if (emailEl) emailEl.textContent = session.user.email || session.user.id || 'Current account';
    await loadAffiliate(session.user);
  } else {
    showErr('No logged-in account found. Please log in again.');
  }
} catch (err) {
  console.error(err);
  showErr(err?.message || 'Could not load affiliate page.');
}
