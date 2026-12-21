// js/results.js
import { requireAuth, applyUserToShell, wireLogoutButtons } from './auth.js';
import { initSidebar, setActiveNav, qs, showToast, fmtNumber, confidenceLabel, escapeHtml, todayISO, wireModalClosers, openModal, closeModal, setButtonLoading } from './app.js';
import { lookupNutrition, normalizeNutrition } from './nutrition.js';
import { saveDiaryEntry, getScanById } from './history.js';
import { enforceAppAccess } from './plan-gate.js';

const session = await requireAuth();
if (!enforceAppAccess(session)) throw new Error('Plan required');
if (!session) throw new Error('Auth required');
applyUserToShell(session.user);
wireLogoutButtons();
initSidebar();
setActiveNav();
wireModalClosers();

const params = new URLSearchParams(location.search);
const scanId = params.get('id');

let record = null;

function loadFromSession() {
  try { return JSON.parse(sessionStorage.getItem('nutriscan_pending_result')); } catch { return null; }
}

async function loadRecord() {
  if (scanId) {
    const fromDb = await getScanById(session.user.id, scanId);
    if (fromDb) return fromDb;
    // also check local
    try {
      const local = JSON.parse(localStorage.getItem(`nutriscan_scans_${session.user.id}`) || '[]');
      const found = local.find(x => x.id === scanId);
      if (found) return found;
    } catch {}
  }
  return loadFromSession();
}

function nutrientRow(name, value, unit) {
  const has = value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
  const display = has ? `${fmtNumber(value, (unit === 'kcal' || unit === 'mg' ? 0 : 1))} ${unit}` : 'Not available';
  return `<div class="nutrient-row"><span class="name">${escapeHtml(name)}</span><span class="value ${has ? '' : 'na'}">${escapeHtml(display)}</span></div>`;
}

function render() {
  if (!record) {
    qs('#noResult').style.display = 'block';
    qs('#resultWrap').style.display = 'none';
    return;
  }
  qs('#noResult').style.display = 'none';
  qs('#resultWrap').style.display = 'block';

  const img = record.image_url || record.image_data_url;
  qs('#photoContainer').innerHTML = img
    ? `<img class="result-photo" src="${escapeHtml(img)}" alt="${escapeHtml(record.food_name || 'Scanned food')}">`
    : `<div class="result-photo-placeholder"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg><span>No photo (manual entry)</span></div>`;

  const conf = confidenceLabel(record.confidence);
  const badge = qs('#confidenceBadge');
  badge.className = `confidence-pill ${conf.tone === 'good' ? 'good' : conf.tone === 'warn' ? 'warn' : conf.tone === 'bad' ? 'bad' : 'muted'}`;
  badge.textContent = record.manual ? 'Manual entry' : `Confidence: ${conf.label}`;

  qs('#categoryBadge').textContent = record.category || 'Food';
  qs('#multiBadge').style.display = record.multiple_items ? 'inline-flex' : 'none';

  if (record.notes) { qs('#notesBox').style.display = 'flex'; qs('#notesText').textContent = record.notes; }
  else { qs('#notesBox').style.display = 'none'; }

  qs('#foodName').textContent = record.food_name || 'Unknown food';
  const parts = [];
  if (record.cuisine) parts.push(record.cuisine);
  if (record.cooking_method) parts.push(record.cooking_method);
  if (record.serving_description) parts.push(record.serving_description);
  if (record.is_fallback) parts.push('Nutrition is a rough estimate (no exact database match)');
  qs('#foodSub').textContent = parts.join(' · ') || 'Estimated food details';

  const n = record.nutrition || {};
  const unit = record.serving_unit || n.serving_unit || (record.is_liquid ? 'ml' : 'g');
  const isLiquid = unit === 'ml';
  const servingAmount = isLiquid ? (record.serving_ml ?? n.serving_ml ?? record.serving_grams) : record.serving_grams;
  const kcalMethod = record.kcal_method || n.kcal_method || null;
  const kcalReported = record.kcal_reported ?? n.kcal_reported ?? null;
  const kcalFromMacros = record.kcal_from_macros ?? n.kcal_from_macros ?? null;
  const kcalVariance = record.kcal_variance_pct ?? n.kcal_variance_pct ?? null;

  qs('#caloriesValue').textContent = fmtNumber(n.calories || 0, 0);
  qs('#proteinValue').innerHTML = `${fmtNumber(n.protein_g || 0, 1)}<span>g</span>`;
  qs('#carbsValue').innerHTML = `${fmtNumber(n.carbs_g || 0, 1)}<span>g</span>`;
  qs('#fatValue').innerHTML = `${fmtNumber(n.fat_g || 0, 1)}<span>g</span>`;
  qs('#fiberValue').innerHTML = `${fmtNumber(n.fiber_g || 0, 1)}<span>g</span>`;
  qs('#servingLabel').textContent = servingAmount ? `Estimated for ${fmtNumber(servingAmount, 0)} ${isLiquid ? 'ml' : 'g'}` : 'Estimated serving';

  // macro bar + chart (weighted by kcal contribution, not grams)
  const p = Number(n.protein_g)||0, c = Number(n.carbs_g)||0, f = Number(n.fat_g)||0, fi = Number(n.fiber_g)||0;
  const pKcal = p * 4, cKcal = Math.max(0, c - fi) * 4, fKcal = f * 9, fiKcal = Math.min(fi, c) * 2;
  const total = pKcal + cKcal + fKcal + fiKcal || 1;
  qs('#resultMacroBar').innerHTML = `
    <span style="width:${(pKcal/total)*100}%;background:var(--protein)"></span>
    <span style="width:${(cKcal/total)*100}%;background:var(--carbs)"></span>
    <span style="width:${(fKcal/total)*100}%;background:var(--fat)"></span>
    <span style="width:${(fiKcal/total)*100}%;background:var(--fiber)"></span>`;

  const chartEl = qs('#macroChart');
  if (chartEl && window.Chart) {
    if (window.__macroChart) window.__macroChart.destroy();
    window.__macroChart = new Chart(chartEl, {
      type: 'doughnut',
      data: { labels: ['Protein', 'Carbs', 'Fat', 'Fiber'], datasets: [{ data: [pKcal, cKcal, fKcal, fiKcal], backgroundColor: ['#4c8df2', '#f2a93b', '#e86a7a', '#2ead6d'], borderWidth: 0 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false } } }
    });
  }

  // Nutrient list
  qs('#nutrientList').innerHTML = [
    nutrientRow('Calories', n.calories, 'kcal'),
    nutrientRow('Protein', n.protein_g, 'g'),
    nutrientRow('Carbohydrates', n.carbs_g, 'g'),
    nutrientRow('Total fat', n.fat_g, 'g'),
    nutrientRow('Fiber', n.fiber_g, 'g'),
    nutrientRow('Sugar', n.sugar_g, 'g'),
    nutrientRow('Sodium', n.sodium_mg, 'mg'),
    nutrientRow('Potassium', n.potassium_mg, 'mg'),
    nutrientRow('Calcium', n.calcium_mg, 'mg'),
    nutrientRow('Iron', n.iron_mg, 'mg'),
    nutrientRow('Vitamin A', n.vitamin_a_mcg, 'mcg'),
    nutrientRow('Vitamin C', n.vitamin_c_mg, 'mg'),
  ].join('');

  // Ingredients
  const ing = Array.isArray(record.ingredients) ? record.ingredients : [];
  qs('#ingredientList').innerHTML = ing.length
    ? ing.map(i => `<span class="ingredient-tag">${escapeHtml(i)}</span>`).join('')
    : '<span class="muted small">No ingredients detected. You can edit the food name and serving size above.</span>';

  // Source
  const src = record.source || 'Unknown';
  const match = record.match_name ? `<br><span class="muted">Matched food:</span> ${escapeHtml(record.match_name)}` : '';
  const fallback = record.is_fallback ? `<br><span style="color:#a06a00;">This is a generic estimate because an exact database match was unavailable.</span>` : '';
  let kcalNote = '';
  if (kcalMethod === 'reconciled' && kcalReported != null && kcalFromMacros != null) {
    kcalNote = `<br><span class="muted">Calories recalculated from macros (${fmtNumber(kcalFromMacros, 0)} kcal) because the source value (${fmtNumber(kcalReported, 0)} kcal) differed by ${fmtNumber(kcalVariance || 0, 0)}%.</span>`;
  } else if (kcalMethod === 'atwater' && kcalFromMacros != null) {
    kcalNote = `<br><span class="muted">Calories calculated from protein/carbs/fat/fiber (${fmtNumber(kcalFromMacros, 0)} kcal); source gave no usable calorie value.</span>`;
  }
  let itemsNote = '';
  if (Array.isArray(record.items_nutrition) && record.items_nutrition.length) {
    const lines = record.items_nutrition.map(it => {
      const kcal = it.nutrients?.calories || 0;
      const iu = it.serving_unit === 'ml' ? 'ml' : 'g';
      const iamt = iu === 'ml' ? (it.serving_ml ?? it.serving_grams) : it.serving_grams;
      return `${escapeHtml(it.food_name || 'Item')} (${fmtNumber(iamt || 0, 0)} ${iu}): ${fmtNumber(kcal, 0)} kcal`;
    }).join('<br>');
    itemsNote = `<br><span class="muted">Per-item calories:</span><br>${lines}`;
  }
  qs('#sourceBox').innerHTML = `<strong>${escapeHtml(src)}</strong>${match}${fallback}${kcalNote}${itemsNote}<br><span class="muted">Serving used:</span> ${fmtNumber(servingAmount || 0, 0)} ${isLiquid ? 'ml' : 'g'}`;

  // Edit form defaults
  qs('#editName').value = record.food_name || '';
  qs('#editGrams').value = servingAmount || (isLiquid ? 250 : 150);
  qs('#editGrams').max = isLiquid ? '3000' : '5000';
  qs('#editUnit').value = isLiquid ? 'ml' : 'g';
  qs('#editMeal').value = record.meal_category || 'snack';
  qs('#saveMealCategory').value = record.meal_category || 'snack';
  qs('#saveDate').value = todayISO();
}

function persistToSession() {
  sessionStorage.setItem('nutriscan_pending_result', JSON.stringify(record));
}

// Edit / recalc
qs('#editToggleBtn').addEventListener('click', () => {
  qs('#editForm').classList.toggle('open');
});
qs('#cancelEditBtn').addEventListener('click', () => qs('#editForm').classList.remove('open'));

qs('#recalcBtn').addEventListener('click', async () => {
  const name = qs('#editName').value.trim();
  const amount = Number(qs('#editGrams').value) || 0;
  const editUnit = qs('#editUnit').value === 'ml' ? 'ml' : 'g';
  const meal = qs('#editMeal').value;
  if (!name) { showToast('Food name is required.', 'error'); return; }
  const max = editUnit === 'ml' ? 3000 : 5000;
  if (amount < 1 || amount > max) { showToast(`Enter a serving size between 1 and ${max} ${editUnit}.`, 'error'); return; }

  const btn = qs('#recalcBtn');
  setButtonLoading(btn, true, 'Recalculating...');
  try {
    const nutrition = await lookupNutrition({ foodName: name, servingGrams: amount, servingUnit: editUnit, servingMl: editUnit === 'ml' ? amount : null });
    const isMl = (nutrition.serving_unit || editUnit) === 'ml';
    record.food_name = name;
    record.serving_grams = Number(nutrition.serving_grams || amount);
    record.serving_ml = isMl ? Number(nutrition.serving_ml || amount) : null;
    record.serving_unit = isMl ? 'ml' : 'g';
    record.is_liquid = isMl;
    record.meal_category = meal;
    record.nutrition = normalizeNutrition(nutrition.nutrients || {});
    record.nutrition.serving_unit = record.serving_unit;
    record.nutrition.serving_ml = record.serving_ml;
    record.source = nutrition.source;
    record.source_details = nutrition.source_details;
    record.match_name = nutrition.match_name;
    record.is_fallback = Boolean(nutrition.is_fallback);
    record.kcal_method = nutrition.kcal_method || null;
    record.kcal_reported = nutrition.kcal_reported ?? null;
    record.kcal_from_macros = nutrition.kcal_from_macros ?? null;
    record.kcal_variance_pct = nutrition.kcal_variance_pct ?? null;
    record.items_nutrition = null;
    record.serving_description = isMl ? `${amount} ml (confirmed)` : `${amount} g (confirmed)`;
    persistToSession();
    render();
    showToast('Nutrition recalculated.', 'success');
    qs('#editForm').classList.remove('open');
  } catch (err) {
    showToast(err.message || 'Could not recalculate nutrition.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Recalculate nutrition';
  }
});

// Save to diary
qs('#saveDiaryBtn').addEventListener('click', () => {
  if (!record) return;
  qs('#saveMealCategory').value = record.meal_category || qs('#editMeal').value || 'snack';
  qs('#saveDate').value = todayISO();
  openModal('saveModal');
});

qs('#confirmSaveBtn').addEventListener('click', async () => {
  if (!record) return;
  const btn = qs('#confirmSaveBtn');
  setButtonLoading(btn, true, 'Saving...');
  try {
    const meal = qs('#saveMealCategory').value;
    const date = qs('#saveDate').value || todayISO();
    const notes = qs('#saveNotes').value.trim();
    const nutritionForSave = {
      ...(record.nutrition || {}),
      serving_unit: record.serving_unit || record.nutrition?.serving_unit || 'g',
      serving_ml: record.serving_ml ?? record.nutrition?.serving_ml ?? null
    };
    // Build eaten_at at noon local to avoid timezone shifting the date
    const eatenAt = new Date(date + 'T12:00:00');
    await saveDiaryEntry(session.user.id, {
      food_name: record.food_name,
      serving_grams: record.serving_grams,
      meal_category: meal,
      nutrition: nutritionForSave,
      source: record.source,
      image_url: record.image_url || null,
      scan_id: record.id && !String(record.id).startsWith('local_') ? record.id : null,
      notes,
      eaten_at: eatenAt.toISOString(),
      eaten_date: date
    });
    closeModal('saveModal');
    showToast('Saved to your food diary.', 'success');
    record.meal_category = meal;
    persistToSession();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Could not save to diary.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Save meal';
  }
});

record = await loadRecord();
render();
