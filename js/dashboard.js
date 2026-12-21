// js/dashboard.js
import { requireAuth, applyUserToShell, wireLogoutButtons } from './auth.js';
import { initSidebar, setActiveNav, qs, todayISO, fmtNumber, fmtDate, escapeHtml, sumNutrition, mealIcon } from './app.js';
import { getDiaryEntries, getRecentScans } from './history.js';
import { getActivePlan, renderPlanStatusCard, wireCancelPlan } from './subscription.js';

import { getWaterState, addWater, requestWaterNotifications, startWaterScheduler, getTodayWaterMl } from './water-tracker.js';
import { enforceAppAccess } from './plan-gate.js';

const session = await requireAuth();
if (!enforceAppAccess(session)) throw new Error('Plan required');
if (!session) throw new Error('Auth required');
applyUserToShell(session.user);
wireLogoutButtons();
initSidebar();
setActiveNav();

function renderPlanUI() {
  const planSlot = qs('#planStatusCard');
  if (planSlot) planSlot.innerHTML = renderPlanStatusCard(getActivePlan(session), session);
}
renderPlanUI();
wireCancelPlan(session, renderPlanUI);


const userId = session.user.id;

function setText(id, val) { const el = qs('#' + id); if (el) el.textContent = val; }

function renderStats(totals) {
  setText('statCalories', fmtNumber(totals.calories, 0));
  setText('statProtein', fmtNumber(totals.protein_g, 1));
  setText('statCarbs', fmtNumber(totals.carbs_g, 1));
  setText('statFat', fmtNumber(totals.fat_g, 1));
  setText('statFiber', fmtNumber(totals.fiber_g, 1));
}

function renderRecentScans(scans) {
  const el = qs('#recentScansList');
  if (!scans.length) {
    el.innerHTML = `
      <div class="empty-state" style="padding:24px 0;">
        <div class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg></div>
        <h3>No scans yet</h3>
        <p>Scan your first meal to see it here.</p>
        <a class="btn btn-primary btn-sm" href="scanner.html?autocamera=1">Scan food</a>
      </div>`;
    return;
  }
  el.innerHTML = scans.slice(0, 3).map(s => {
    const img = s.image_url || s.image_data_url;
    const thumb = img
      ? `<div class="food-thumb"><img src="${escapeHtml(img)}" alt=""></div>`
      : `<div class="food-thumb" aria-hidden="true">🍽️</div>`;
    const cal = s.nutrition?.calories ?? 0;
    const date = fmtDate(s.scanned_at || s.created_at);
    return `
      <a class="recent-scan-item" href="results.html?id=${encodeURIComponent(s.id)}">
        ${thumb}
        <div>
          <div class="food-name">${escapeHtml(s.food_name || 'Food')}</div>
          <div class="food-meta">${escapeHtml(s.serving_description || (() => { const u = s.nutrition?.serving_unit === 'ml' ? 'ml' : 'g'; const a = u === 'ml' ? (s.nutrition?.serving_ml ?? s.serving_grams) : s.serving_grams; return a ? `${fmtNumber(a, 0)} ${u}` : 'Estimated serving'; })())}</div>
        </div>
        <div class="recent-scan-meta">
          <div class="recent-scan-cal">${fmtNumber(cal, 0)} kcal</div>
          <div class="recent-scan-date">${date}</div>
        </div>
      </a>`;
  }).join('');
}

function renderTodayMeals(entries) {
  const el = qs('#todayMealsList');
  if (!entries.length) {
    el.innerHTML = `
      <div class="empty-state" style="padding:24px 0;">
        <div class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg></div>
        <h3>No meals saved today</h3>
        <p>Save a scanned food or add one manually.</p>
        <a class="btn btn-outline btn-sm" href="diary.html#add">Add food</a>
      </div>`;
    return;
  }
  const order = { breakfast: 1, lunch: 2, dinner: 3, snack: 4 };
  const sorted = [...entries].sort((a,b) => (order[a.meal_category]||9)-(order[b.meal_category]||9) || String(a.eaten_at||'').localeCompare(String(b.eaten_at||'')));
  el.innerHTML = sorted.slice(0, 3).map(e => {
    const cal = e.nutrition?.calories ?? 0;
    return `
      <div class="meal-item">
        <div class="food-thumb" aria-hidden="true" style="font-size:1.1rem;">${mealIcon(e.meal_category)}</div>
        <div class="meal-item-info">
          <div class="meal-item-name">${escapeHtml(e.food_name || 'Food')}</div>
          <div class="meal-item-meta">${escapeHtml((e.meal_category || 'Meal'))} · ${(() => { const u = e.nutrition?.serving_unit === 'ml' ? 'ml' : 'g'; const a = u === 'ml' ? (e.nutrition?.serving_ml ?? e.serving_grams) : e.serving_grams; return `${fmtNumber(a || 0, 0)} ${u}`; })()}</div>
        </div>
        <div class="meal-item-cal">${fmtNumber(cal, 0)} kcal</div>
      </div>`;
  }).join('') + (entries.length > 3 ? `<div style="padding-top:8px;"><a class="table-link" href="diary.html">+ ${entries.length - 3} more</a></div>` : '');
}

async function loadDashboard() {
  try {
    const today = todayISO();
    const [todayEntries, scans] = await Promise.all([
      getDiaryEntries(userId, { date: today, limit: 200 }),
      getRecentScans(userId, 3)
    ]);

    renderStats(sumNutrition(todayEntries));
    renderRecentScans(scans);
    renderTodayMeals(todayEntries);
  } catch (err) {
    console.error('Dashboard load error:', err);
  }
}

function renderDashboardWater() {
  const mount = qs('#dashboardWaterMount');
  if (!mount) return;
  const state = getWaterState(userId);
  const consumed = getTodayWaterMl(userId);
  const goal = Number(state.goalMl) || 2500;
  const remaining = Math.max(0, goal - consumed);
  const pct = Math.max(0, Math.min(100, (consumed / Math.max(1, goal)) * 100));
  const cup = Number(state.cupMl) || 250;
  const next = (state.schedule || []).find(x => !x.doneAt);

  mount.innerHTML = `
    <div class="dashboard-water-line">
      <div class="dashboard-water-value">${fmtNumber(consumed, 0)} ml</div>
      <div class="dashboard-water-goal">of ${fmtNumber(goal, 0)} ml · ${fmtNumber(pct, 0)}%</div>
    </div>
    <div class="dashboard-water-progress"><span style="width:${pct}%"></span></div>
    <div class="water-progress-meta"><span>${fmtNumber(remaining, 0)} ml left</span><span>${next ? `Next ${escapeHtml(next.time)}` : 'Schedule done'}</span></div>
    <div class="dashboard-water-actions">
      <button type="button" class="btn btn-primary btn-sm" id="dashWaterAddCupBtn">+${fmtNumber(cup, 0)} ml</button>
      <button type="button" class="btn btn-outline btn-sm" id="dashWaterAdd250Btn">+250 ml</button>
      <button type="button" class="btn btn-outline btn-sm" id="dashWaterAdd500Btn">+500 ml</button>
      <a class="btn btn-ghost btn-sm" href="water.html">Full tracker</a>
    </div>`;

  mount.querySelector('#dashWaterAddCupBtn')?.addEventListener('click', () => { addWater(userId, cup); renderDashboardWater(); });
  mount.querySelector('#dashWaterAdd250Btn')?.addEventListener('click', () => { addWater(userId, 250); renderDashboardWater(); });
  mount.querySelector('#dashWaterAdd500Btn')?.addEventListener('click', () => { addWater(userId, 500); renderDashboardWater(); });
}

async function initDashboardWidgets() {
  renderDashboardWater();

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
      console.warn(e);
      showToast(e?.message || 'Notifications enabled locally. Background push needs server setup/login.', 'warning', 5000);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Enable reminders'; }
      renderDashboardWater();
    }
  });

  startWaterScheduler(userId, { onTick: renderDashboardWater });
  window.addEventListener('focus', renderDashboardWater);
}

await loadDashboard();
await initDashboardWidgets();

