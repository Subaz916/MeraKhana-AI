// js/profile.js
import { requireAuth, applyUserToShell, wireLogoutButtons, getDisplayName, getUserEmail, updateProfile, isDemoMode } from './auth.js';
import { initSidebar, setActiveNav, qs, showToast, fmtDate, setButtonLoading } from './app.js';
import { getScans, getDiaryEntries } from './history.js';
import { getTransactions, getActivePlan, renderPlanStatusCard, renderTransactionsCard, wireCancelPlan } from './subscription.js';
import { enforceAppAccess } from './plan-gate.js';

const session = await requireAuth();
if (!enforceAppAccess(session)) throw new Error('Plan required');
if (!session) throw new Error('Auth required');
applyUserToShell(session.user);
wireLogoutButtons();
initSidebar();
setActiveNav();

function renderPlanUI() {
  const planSlot = qs('#profilePlanCard');
  if (planSlot) planSlot.innerHTML = renderPlanStatusCard(getActivePlan(session), session);
  const txSlot = qs('#profileTransactions');
  if (txSlot) txSlot.innerHTML = renderTransactionsCard(getTransactions(session), 'Payment history');
}
renderPlanUI();
wireCancelPlan(session, renderPlanUI);


const user = session.user;
qs('#profileName').value = getDisplayName(user);
qs('#profileEmail').value = getUserEmail(user);
qs('#accountType').textContent = isDemoMode() ? 'Demo (local device)' : 'Supabase account';
qs('#memberSince').textContent = fmtDate(user.created_at || new Date().toISOString());

async function loadCounts() {
  try {
    const [scans, diary] = await Promise.all([
      getScans(user.id, { limit: 1000 }),
      getDiaryEntries(user.id, { limit: 1000 })
    ]);
    qs('#scanCount').textContent = String(scans.length);
    qs('#diaryCount').textContent = String(diary.length);
  } catch {
    qs('#scanCount').textContent = '—';
    qs('#diaryCount').textContent = '—';
  }
}

qs('#profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = qs('#saveProfileBtn');
  const name = qs('#profileName').value.trim();
  if (!name) { showToast('Name cannot be empty.', 'error'); return; }
  setButtonLoading(btn, true, 'Saving...');
  try {
    await updateProfile({ fullName: name });
    // refresh local shell display
    const updated = { ...user, user_metadata: { ...(user.user_metadata||{}), full_name: name } };
    applyUserToShell(updated);
    showToast('Profile updated.', 'success');
  } catch (err) {
    showToast(err.message || 'Could not update profile.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Save changes';
  }
});

loadCounts();
