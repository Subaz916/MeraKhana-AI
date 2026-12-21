// js/diary.js
import { requireAuth, applyUserToShell, wireLogoutButtons } from './auth.js';
import { initSidebar, setActiveNav, qs, showToast, fmtNumber, escapeHtml, todayISO, wireModalClosers, openModal, closeModal, setButtonLoading, sumNutrition, calcKcalFromMacros } from './app.js';
import { getDiaryEntries, saveDiaryEntry, updateDiaryEntry, deleteDiaryEntry } from './history.js';
import { lookupNutrition, normalizeNutrition } from './nutrition.js';
import { enforceAppAccess, canUseCsvExport } from './plan-gate.js';

const session = await requireAuth();
if (!enforceAppAccess(session)) throw new Error('Plan required');
if (!session) throw new Error('Auth required');
applyUserToShell(session.user);
wireLogoutButtons();
initSidebar();
setActiveNav();
wireModalClosers();

const userId = session.user.id;
let currentDate = todayISO();
let entries = [];
let editingFiberG = 0;
let kcalManuallyEdited = false;

function formatDateLabel(iso) {
  const d = new Date(iso + 'T00:00:00');
  const today = todayISO();
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  const yIso = yesterday.toISOString().slice(0,10);
  if (iso === today) return 'Today';
  if (iso === yIso) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function mealLabel(m) { return ({ breakfast:'Breakfast', lunch:'Lunch', dinner:'Dinner', snack:'Snack' })[m] || 'Meal'; }

function render() {
  qs('#dateLabel').textContent = formatDateLabel(currentDate);
  qs('#addDate').value = currentDate;

  const byMeal = { breakfast: [], lunch: [], dinner: [], snack: [] };
  for (const e of entries) {
    const k = byMeal[e.meal_category] ? e.meal_category : 'snack';
    byMeal[k].push(e);
  }

  for (const meal of ['breakfast','lunch','dinner','snack']) {
    const list = byMeal[meal].sort((a,b)=>String(a.eaten_at||'').localeCompare(String(b.eaten_at||'')));
    const el = qs('#list-' + meal);
    const countEl = qs('#count-' + meal);
    const calEl = qs('#cal-' + meal);
    const totalCal = list.reduce((s, x) => s + (Number(x.nutrition?.calories) || 0), 0);
    countEl.textContent = String(list.length);
    calEl.textContent = `${fmtNumber(totalCal, 0)} kcal`;

    if (!list.length) {
      el.innerHTML = `<div class="diary-empty">No ${meal === 'snack' ? 'snacks' : meal} logged.</div>`;
      continue;
    }
    el.innerHTML = list.map(e => {
      const n = e.nutrition || {};
      const time = e.eaten_at ? new Date(e.eaten_at).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}) : '';
      return `
        <div class="diary-item">
          <div class="diary-item-main">
            <div class="diary-item-name">${escapeHtml(e.food_name || 'Food')}</div>
            <div class="diary-item-detail">${(() => { const u = n.serving_unit === 'ml' ? 'ml' : 'g'; const amt = u === 'ml' ? (n.serving_ml ?? e.serving_grams) : e.serving_grams; return `${fmtNumber(amt || 0, 0)} ${u}`; })()}${e.source ? ` · ${escapeHtml(e.source)}` : ''}</div>
            <div class="diary-item-macros">P ${fmtNumber(n.protein_g||0,1)}g · C ${fmtNumber(n.carbs_g||0,1)}g · F ${fmtNumber(n.fat_g||0,1)}g</div>
          </div>
          <div class="diary-item-right">
            <div class="diary-item-cal">${fmtNumber(n.calories||0,0)} kcal</div>
            <div class="diary-item-time">${escapeHtml(time)}</div>
          </div>
          <div class="diary-item-actions">
            <button class="btn btn-ghost btn-sm" data-edit-id="${escapeHtml(e.id)}" aria-label="Edit ${escapeHtml(e.food_name||'entry')}">Edit</button>
          </div>
        </div>`;
    }).join('');
  }

  const totals = sumNutrition(entries);
  qs('#totalCalories').innerHTML = `${fmtNumber(totals.calories,0)} <span>kcal</span>`;
  qs('#totalProtein').innerHTML = `${fmtNumber(totals.protein_g,1)} <span>g</span>`;
  qs('#totalCarbs').innerHTML = `${fmtNumber(totals.carbs_g,1)} <span>g</span>`;
  qs('#totalFat').innerHTML = `${fmtNumber(totals.fat_g,1)} <span>g</span>`;
  qs('#totalFiber').innerHTML = `${fmtNumber(totals.fiber_g,1)} <span>g</span>`;
  qs('#totalSodium').innerHTML = `${fmtNumber(totals.sodium_mg,0)} <span>mg</span>`;

  // wire edit buttons
  document.querySelectorAll('[data-edit-id]').forEach(btn => {
    btn.addEventListener('click', () => openEdit(btn.dataset.editId));
  });
}

async function load() {
  try {
    entries = await getDiaryEntries(userId, { date: currentDate, limit: 300 });
    render();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Could not load diary.', 'error');
  }
}

function csvCell(v) {
  const s = String(v ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}
function downloadCsv(filename, rows) {
  const csv = rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}

async function exportDiaryCsv() {
  const btn = qs('#exportDiaryCsvBtn');
  if (!btn) return;
  if (!canUseCsvExport(session)) {
    showToast('CSV export is available on Plus/Pro plans. Starter plan: locked.', 'error', 4200);
    return;
  }
  const from = (qs('#exportFromDate')?.value || '').trim();
  const to = (qs('#exportToDate')?.value || '').trim();
  btn.disabled = true; const oldHtml = btn.innerHTML; btn.querySelector('span:not(.mk-export-lock)')?.replaceChildren(document.createTextNode('Exporting...'));
  try {
    const opts = { limit: 5000 };
    if (from) opts.from = from;
    if (to) opts.to = to;
    // no from/to => all data
    const rowsData = await getDiaryEntries(userId, opts);
    const rows = [['type','date','time','name','meal_category','serving_grams','serving_unit','calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg','potassium_mg','source','notes']];
    for (const e of rowsData) {
      const n = e.nutrition || {};
      const dt = e.eaten_at || e.created_at || '';
      const date = e.eaten_date || (dt ? String(dt).slice(0,10) : '');
      const time = dt && String(dt).includes('T') ? new Date(dt).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : '';
      rows.push(['diary', date, time, e.food_name || '', e.meal_category || '', e.serving_grams || '', n.serving_unit || 'g', n.calories ?? '', n.protein_g ?? '', n.carbs_g ?? '', n.fat_g ?? '', n.fiber_g ?? '', n.sugar_g ?? '', n.sodium_mg ?? '', n.potassium_mg ?? '', e.source || '', e.notes || '']);
    }
    const label = (from || to) ? `${from || 'start'}-to-${to || 'end'}` : 'all-dates';
    downloadCsv(`merakhana-diary-${label}.csv`, rows);
    showToast(rowsData.length ? `Exported ${rowsData.length} diary entries.` : 'Exported CSV (no entries found).', rowsData.length ? 'success' : 'info');
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Could not export CSV.', 'error');
  } finally {
    btn.disabled = false; btn.innerHTML = oldHtml;
  }
}

function openEdit(id) {
  const e = entries.find(x => x.id === id);
  if (!e) return;
  editingFiberG = Number(e.nutrition?.fiber_g) || 0;
  kcalManuallyEdited = false;
  qs('#editId').value = e.id;
  qs('#editName').value = e.food_name || '';
  const editUnit = e.nutrition?.serving_unit === 'ml' ? 'ml' : 'g';
  qs('#editUnit').value = editUnit;
  qs('#editGrams').value = editUnit === 'ml' ? (e.nutrition?.serving_ml ?? e.serving_grams ?? 0) : (e.serving_grams || 0);
  qs('#editMeal').value = e.meal_category || 'snack';
  qs('#editCalories').value = e.nutrition?.calories ?? 0;
  qs('#editProtein').value = e.nutrition?.protein_g ?? 0;
  qs('#editCarbs').value = e.nutrition?.carbs_g ?? 0;
  qs('#editFat').value = e.nutrition?.fat_g ?? 0;
  openModal('editModal');
}

async function addFoodByLookup({ name, grams, unit = 'g', meal, date }) {
  if (!name) throw new Error('Food name is required.');
  const servingUnit = unit === 'ml' ? 'ml' : 'g';
  const max = servingUnit === 'ml' ? 3000 : 5000;
  if (grams < 1 || grams > max) throw new Error(`Serving size must be between 1 and ${max} ${servingUnit}.`);
  const nutrition = await lookupNutrition({ foodName: name, servingGrams: grams, servingUnit, servingMl: servingUnit === 'ml' ? grams : null });
  const isMl = (nutrition.serving_unit || servingUnit) === 'ml';
  const eatenDate = date || currentDate;
  const nutrients = normalizeNutrition(nutrition.nutrients || {});
  nutrients.serving_unit = isMl ? 'ml' : 'g';
  nutrients.serving_ml = isMl ? Number(nutrition.serving_ml || grams) : null;
  await saveDiaryEntry(userId, {
    food_name: name,
    serving_grams: Number(nutrition.serving_grams || grams),
    meal_category: meal,
    nutrition: nutrients,
    source: nutrition.source || 'USDA FoodData Central',
    notes: nutrition.is_fallback ? 'Saved from manual lookup (estimated match).' : 'Saved from manual lookup.',
    eaten_at: new Date(eatenDate + 'T12:00:00').toISOString(),
    eaten_date: eatenDate
  });
}

// Nav
qs('#prevDayBtn').addEventListener('click', async () => { const d = new Date(currentDate+'T00:00:00'); d.setDate(d.getDate()-1); currentDate = d.toISOString().slice(0,10); await load(); });
qs('#nextDayBtn').addEventListener('click', async () => { const d = new Date(currentDate+'T00:00:00'); d.setDate(d.getDate()+1); currentDate = d.toISOString().slice(0,10); await load(); });

// Quick add
qs('#quickAddBtn').addEventListener('click', async () => {
  const btn = qs('#quickAddBtn');
  const name = qs('#quickName').value.trim();
  const grams = Number(qs('#quickGrams').value) || 0;
  const unit = qs('#quickUnit').value === 'ml' ? 'ml' : 'g';
  const meal = qs('#quickMeal').value;
  if (!name) { showToast('Enter a food name.', 'error'); return; }
  setButtonLoading(btn, true, 'Adding...');
  try {
    await addFoodByLookup({ name, grams, unit, meal, date: currentDate });
    qs('#quickName').value = '';
    showToast('Food added to diary.', 'success');
    await load();
  } catch (err) {
    showToast(err.message || 'Could not add food.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Look up & add';
  }
});

const exportBtn = qs('#exportDiaryCsvBtn');
if (exportBtn) {
  const allowed = canUseCsvExport(session);
  exportBtn.classList.toggle('is-locked-feature', !allowed);
  exportBtn.title = allowed ? 'Export diary as CSV' : 'Locked on Starter plan. Available on Plus/Pro.';
  exportBtn.addEventListener('click', exportDiaryCsv);
}
const fromEl = qs('#exportFromDate');
const toEl = qs('#exportToDate');
if (fromEl) fromEl.value = '';
if (toEl) toEl.value = '';

// Modal add
qs('#openAddModalBtn').addEventListener('click', () => { qs('#addDate').value = currentDate; openModal('addModal'); });
qs('#addModalSaveBtn').addEventListener('click', async () => {
  const btn = qs('#addModalSaveBtn');
  const name = qs('#addName').value.trim();
  const grams = Number(qs('#addGrams').value) || 0;
  const unit = qs('#addUnit').value === 'ml' ? 'ml' : 'g';
  const meal = qs('#addMeal').value;
  const date = qs('#addDate').value || currentDate;
  if (!name) { showToast('Enter a food name.', 'error'); return; }
  setButtonLoading(btn, true, 'Saving...');
  try {
    await addFoodByLookup({ name, grams, unit, meal, date });
    closeModal('addModal');
    qs('#addName').value = '';
    showToast('Food added to diary.', 'success');
    currentDate = date;
    await load();
  } catch (err) {
    showToast(err.message || 'Could not add food.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Look up & save';
  }
});

// Edit save
qs('#saveEditBtn').addEventListener('click', async () => {
  const id = qs('#editId').value;
  const existing = entries.find(x => x.id === id);
  if (!existing) return;
  const btn = qs('#saveEditBtn');
  setButtonLoading(btn, true, 'Saving...');
  try {
    const editUnit = qs('#editUnit').value === 'ml' ? 'ml' : 'g';
    const editAmount = Number(qs('#editGrams').value) || existing.serving_grams || 0;
    const patch = {
      food_name: qs('#editName').value.trim() || existing.food_name,
      serving_grams: editAmount,
      meal_category: qs('#editMeal').value,
      nutrition: {
        ...(existing.nutrition || {}),
        serving_unit: editUnit,
        serving_ml: editUnit === 'ml' ? editAmount : null,
        calories: Math.round(Number(qs('#editCalories').value) || 0),
        protein_g: Number(qs('#editProtein').value) || 0,
        carbs_g: Number(qs('#editCarbs').value) || 0,
        fat_g: Number(qs('#editFat').value) || 0,
      }
    };
    await updateDiaryEntry(userId, id, patch);
    closeModal('editModal');
    showToast('Entry updated.', 'success');
    await load();
  } catch (err) {
    showToast(err.message || 'Could not update entry.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Save changes';
  }
});

qs('#editCalories').addEventListener('input', () => { kcalManuallyEdited = true; });
for (const sel of ['#editProtein', '#editCarbs', '#editFat']) {
  qs(sel).addEventListener('input', () => {
    if (kcalManuallyEdited) return;
    const derived = calcKcalFromMacros({
      protein_g: Number(qs('#editProtein').value) || 0,
      carbs_g: Number(qs('#editCarbs').value) || 0,
      fat_g: Number(qs('#editFat').value) || 0,
      fiber_g: editingFiberG || 0
    });
    if (derived !== null) qs('#editCalories').value = Math.round(derived);
  });
}

// Delete
qs('#deleteEntryBtn').addEventListener('click', async () => {
  const id = qs('#editId').value;
  if (!id) return;
  if (!confirm('Delete this diary entry?')) return;
  const btn = qs('#deleteEntryBtn');
  setButtonLoading(btn, true, 'Deleting...');
  try {
    await deleteDiaryEntry(userId, id);
    closeModal('editModal');
    showToast('Entry deleted.', 'success');
    await load();
  } catch (err) {
    showToast(err.message || 'Could not delete entry.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Delete';
  }
});

// Open add modal if hash requests it
if (location.hash === '#add') { openModal('addModal'); }

await load();
