import { qs } from './app.js';
import { requireAuth, applyUserToShell, wireLogoutButtons } from './auth.js';
import { initSidebar, setActiveNav, showToast } from './app.js';
import { renderWaterTracker } from './water-tracker-ui.js';
import { requestWaterNotifications, startWaterScheduler } from './water-tracker.js';
import { enforceAppAccess } from './plan-gate.js';

const session = await requireAuth();
if (!enforceAppAccess(session)) throw new Error('Plan required');
if (!session) throw new Error('Auth required');

const userId = session.user.id;
applyUserToShell(session.user);
wireLogoutButtons();
initSidebar();
setActiveNav();

const mount = qs('#waterTrackerMount');
const render = () => renderWaterTracker(userId, mount);
render();

qs('#waterNotifyBtn')?.addEventListener('click', async () => {
  const btn = qs('#waterNotifyBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Enabling...'; }
  try {
    await requestWaterNotifications(userId);
    const { getReminderSettings } = await import('./reminders.js');
    const { subscribePush } = await import('./push.js');
    const { getWaterState } = await import('./water-tracker.js');
    await subscribePush(getReminderSettings(userId), getWaterState(userId));
    showToast('Water reminders and background push enabled.', 'success');
  } catch (e) {
    console.warn('Push subscribe skipped:', e?.message || e);
    showToast(e?.message || 'Notifications enabled locally. Background push needs server setup/login.', 'warning', 5000);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Enable reminders'; }
    render();
  }
});

startWaterScheduler(userId, { onTick: render });
window.addEventListener('focus', render);
