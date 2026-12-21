import { todayISO, fmtNumber, escapeHtml, showToast } from './app.js';

function cssEscape(v) {
  try { return CSS.escape(String(v)); } catch { return String(v).replace(/[^a-zA-Z0-9_-]/g, '\\$&'); }
}
import {
  getWaterState,
  addWater,
  markSlotDone,
  snoozeSlot,
  updateWaterSettings,
  updateWaterSlot,
  addWaterSlot,
  deleteWaterSlot,
  computeWaterGoalMl,
  getTodayWaterMl,
  resetTodayWater
} from './water-tracker.js';

export function renderWaterTracker(userId, mount) {
  if (!mount) return;
  const render = () => renderWaterTracker(userId, mount);
  const state = getWaterState(userId);
  const today = todayISO();
  const consumed = getTodayWaterMl(userId);
  const goal = Number(state.goalMl) || 2500;
  const remaining = Math.max(0, goal - consumed);
  const pct = Math.max(0, Math.min(100, (consumed / Math.max(1, goal)) * 100));
  const next = (state.schedule || []).find(x => !x.doneAt);
  const logsToday = (state.logs || []).filter(l => l.date === today).slice(0, 6);

  mount.innerHTML = `
    <div class="water-grid">
      <div class="water-main">
        <div class="water-stats">
          <div class="water-stat"><div class="k">Goal</div><div class="v">${fmtNumber(goal, 0)} ml</div></div>
          <div class="water-stat"><div class="k">Consumed</div><div class="v">${fmtNumber(consumed, 0)} ml</div></div>
          <div class="water-stat"><div class="k">Remaining</div><div class="v">${fmtNumber(remaining, 0)} ml</div></div>
        </div>
        <div class="water-progress"><span style="width:${pct}%"></span></div>
        <div class="water-progress-meta"><span>${fmtNumber(pct, 0)}% of daily goal</span><span>${next ? `Next: ${escapeHtml(next.time)}` : 'All reminders done'}</span></div>
        <div class="water-actions">
          <button type="button" class="btn btn-primary btn-sm" id="waterAddCupBtn">+ ${fmtNumber(state.cupMl || 250, 0)} ml</button>
          <button type="button" class="btn btn-outline btn-sm" id="waterAdd250Btn">+250 ml</button>
          <button type="button" class="btn btn-outline btn-sm" id="waterAdd500Btn">+500 ml</button>
        </div>
        <div class="water-custom">
          <input type="number" id="waterCustomMl" class="form-input" min="50" max="2000" value="${Number(state.cupMl) || 250}" style="max-width:120px;">
          <button type="button" class="btn btn-outline btn-sm" id="waterAddCustomBtn">Add water</button>
          <button type="button" class="btn btn-ghost btn-sm" id="waterResetBtn">Reset today</button>
        </div>
        <div class="water-log-title">Today's logs</div>
        <div class="water-log-list">
          ${logsToday.length ? logsToday.map(l => `<div class="water-log-row"><span>${fmtNumber(l.amountMl, 0)} ml</span><span>${escapeHtml(new Date(l.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</span></div>`).join('') : '<div class="muted small">No water logged today.</div>'}
        </div>
      </div>
      <div class="water-side">
        <div class="assistant-block-title">Today's schedule</div>
        <p class="small muted" style="margin:-2px 0 10px;">Edit alarm time/cup for any slot. Save to sync background push.</p>
        <div class="water-add-slot">
          <input type="time" class="form-input" id="waterNewSlotTime" value="09:00" aria-label="New reminder time">
          <input type="number" class="form-input" id="waterNewSlotMl" min="50" max="3000" step="10" value="${Number(state.cupMl) || 250}" aria-label="New reminder amount">
          <button type="button" class="btn btn-outline btn-sm" id="waterAddSlotBtn">Add alarm</button>
        </div>
        <div class="water-schedule" id="waterScheduleList">
          ${(state.schedule || []).slice(0, 16).map(slot => `
            <div class="water-slot ${slot.doneAt ? 'done' : ''}">
              <div class="time">
                ${slot.doneAt ? escapeHtml(slot.time) : `<input type="time" class="form-input water-slot-time" data-slot-time="${escapeHtml(slot.id)}" value="${escapeHtml(slot.time)}" aria-label="Reminder time">`}
              </div>
              <div class="amt">
                ${slot.doneAt ? `${fmtNumber(slot.amountMl || state.cupMl || 250, 0)} ml` : `
                <div class="water-slot-amt-wrap">
                  <input type="number" class="form-input water-slot-amt" data-slot-amt="${escapeHtml(slot.id)}" min="50" max="3000" step="10" value="${Number(slot.amountMl || state.cupMl || 250)}" aria-label="Water amount ml">
                  <span>ml</span>
                </div>`}
              </div>
              <div class="slot-actions">
                ${slot.doneAt ? '<span class="slot-done">Done</span>' : `<button type="button" class="slot-btn" data-water-save-slot="${escapeHtml(slot.id)}">Save</button><button type="button" class="slot-btn" data-water-done="${escapeHtml(slot.id)}">Mark</button><button type="button" class="slot-btn muted" data-water-snooze="${escapeHtml(slot.id)}">Snooze</button><button type="button" class="slot-btn muted" data-water-delete-slot="${escapeHtml(slot.id)}">Delete</button>`}
              </div>
            </div>`).join('') || '<div class="muted small">No schedule yet.</div>'}
        </div>
        <p class="small muted" id="waterScheduleSyncStatus" style="margin-top:10px;"></p>
      </div>
    </div>
    <details class="assistant-goals" style="margin-top:14px;">
      <summary>Water settings & auto schedule</summary>
      <div class="assistant-goals-form">
        <label>Daily goal (ml) <input type="number" id="waterGoalMl" class="form-input" value="${Number(state.goalMl) || 2500}" min="1000" max="6000"></label>
        <label>Cup size (ml) <input type="number" id="waterCupMl" class="form-input" value="${Number(state.cupMl) || 250}" min="100" max="1000"></label>
        <label>Wake time <input type="time" id="waterWake" class="form-input" value="${escapeHtml(state.wakeTime || '07:00')}"></label>
        <label>Sleep time <input type="time" id="waterSleep" class="form-input" value="${escapeHtml(state.sleepTime || '23:00')}"></label>
        <label class="water-check"><span>Ramadan mode</span><input type="checkbox" id="waterRamadan" ${state.ramadanEnabled ? 'checked' : ''}></label>
        <label>Sehri end time <input type="time" id="waterSehri" class="form-input" value="${escapeHtml(state.sehriTime || '04:45')}"></label>
        <label>Iftar time <input type="time" id="waterIftar" class="form-input" value="${escapeHtml(state.iftarTime || '18:30')}"></label>
        <label>Weight (kg, optional) <input type="number" id="waterWeight" class="form-input" placeholder="e.g. 70" min="20" max="250"></label>
        <label>Activity
          <select id="waterActivity" class="form-select"><option value="low">Low</option><option value="moderate" selected>Moderate</option><option value="high">High</option></select>
        </label>
        <label>Climate
          <select id="waterClimate" class="form-select"><option value="cool">Cool</option><option value="normal" selected>Normal</option><option value="hot">Hot</option></select>
        </label>
        <button type="button" class="btn btn-outline btn-sm" id="waterAutoGoalBtn">Auto-estimate goal</button>
        <button type="button" class="btn btn-primary btn-sm" id="waterSaveSettingsBtn">Save & rebuild schedule</button>
      </div>
      <div class="muted small" style="margin-top:8px;">Closed-app background push: enable notifications/push, log in, run Supabase push SQL, and deploy with VAPID + cron. Vercel Hobby cron runs once/day (timing can drift in the hour); Pro/always-on server gives near-minute delivery. Ramadan mode skips fasting-window reminders.</div>
    </details>`;

  mount.querySelector('#waterAddCupBtn')?.addEventListener('click', () => { addWater(userId, state.cupMl || 250); render(); });
  mount.querySelector('#waterAdd250Btn')?.addEventListener('click', () => { addWater(userId, 250); render(); });
  mount.querySelector('#waterAdd500Btn')?.addEventListener('click', () => { addWater(userId, 500); render(); });
  mount.querySelector('#waterAddCustomBtn')?.addEventListener('click', () => {
    addWater(userId, Number(mount.querySelector('#waterCustomMl').value) || 250);
    render();
  });
  mount.querySelector('#waterResetBtn')?.addEventListener('click', () => {
    resetTodayWater(userId);
    render();
    showToast("Today's water log reset.", 'success');
  });
  mount.querySelectorAll('[data-water-done]').forEach(btn => btn.addEventListener('click', () => {
    markSlotDone(userId, btn.getAttribute('data-water-done'));
    render();
  }));
  mount.querySelectorAll('[data-water-snooze]').forEach(btn => btn.addEventListener('click', () => {
    snoozeSlot(userId, btn.getAttribute('data-water-snooze'), 15);
    render();
    showToast('Snoozed 15 minutes.', 'success');
  }));

  async function syncWaterSchedulePush() {
    const statusEl = mount.querySelector('#waterScheduleSyncStatus');
    try {
      const { getPushStatus, syncPushSubscription } = await import('./push.js');
      const { getReminderSettings } = await import('./reminders.js');
      const push = await getPushStatus();
      if (!push.supported) { if (statusEl) statusEl.textContent = 'Push not supported on this browser.'; return; }
      if (push.permission !== 'granted' || !push.subscribed) { if (statusEl) statusEl.textContent = 'Background push off. Enable notifications/push in Settings for closed-app reminders.'; return; }
      await syncPushSubscription(getReminderSettings(userId), getWaterState(userId));
      if (statusEl) statusEl.textContent = 'Background push schedule synced.';
    } catch (e) {
      if (statusEl) statusEl.textContent = 'Saved locally. Push sync failed: ' + (e?.message || 'unknown error');
    }
  }

  mount.querySelectorAll('[data-water-save-slot]').forEach(btn => btn.addEventListener('click', async () => {
    const slotId = btn.getAttribute('data-water-save-slot');
    const time = mount.querySelector(`[data-slot-time="${cssEscape(slotId)}"]`)?.value || '';
    const amountMl = Number(mount.querySelector(`[data-slot-amt="${cssEscape(slotId)}"]`)?.value || 0);
    if (!time) { showToast('Pick a time for this reminder.', 'error'); return; }
    updateWaterSlot(userId, slotId, { time, amountMl });
    await syncWaterSchedulePush();
    render();
    showToast('Water reminder updated.', 'success');
  }));

  mount.querySelectorAll('[data-water-delete-slot]').forEach(btn => btn.addEventListener('click', async () => {
    deleteWaterSlot(userId, btn.getAttribute('data-water-delete-slot'));
    await syncWaterSchedulePush();
    render();
    showToast('Reminder removed.', 'success');
  }));

  mount.querySelector('#waterAddSlotBtn')?.addEventListener('click', async () => {
    const time = mount.querySelector('#waterNewSlotTime')?.value || '';
    const amountMl = Number(mount.querySelector('#waterNewSlotMl')?.value || 0);
    if (!time) { showToast('Pick a time for new alarm.', 'error'); return; }
    addWaterSlot(userId, { time, amountMl });
    await syncWaterSchedulePush();
    render();
    showToast('Water alarm added.', 'success');
  });
  mount.querySelector('#waterAutoGoalBtn')?.addEventListener('click', () => {
    const goal = computeWaterGoalMl({
      weightKg: Number(mount.querySelector('#waterWeight').value),
      activity: mount.querySelector('#waterActivity').value,
      climate: mount.querySelector('#waterClimate').value
    });
    mount.querySelector('#waterGoalMl').value = String(goal);
    showToast(`Estimated goal: ${goal} ml/day`, 'success');
  });
  mount.querySelector('#waterSaveSettingsBtn')?.addEventListener('click', async () => {
    updateWaterSettings(userId, {
      goalMl: Number(mount.querySelector('#waterGoalMl').value),
      cupMl: Number(mount.querySelector('#waterCupMl').value),
      wakeTime: mount.querySelector('#waterWake').value,
      sleepTime: mount.querySelector('#waterSleep').value,
      ramadanEnabled: !!mount.querySelector('#waterRamadan')?.checked,
      sehriTime: mount.querySelector('#waterSehri')?.value || '04:45',
      iftarTime: mount.querySelector('#waterIftar')?.value || '18:30',
      rebuildSchedule: true
    });
    await syncWaterSchedulePush();
    render();
    showToast('Water schedule updated.', 'success');
  });
}
