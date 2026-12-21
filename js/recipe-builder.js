import { requireAuth, applyUserToShell, wireLogoutButtons } from './auth.js';
import { initSidebar, setActiveNav, qs, showToast, fmtNumber, escapeHtml, todayISO, setButtonLoading } from './app.js';
import { lookupNutrition } from './nutrition.js';
import { loadRecipes, upsertRecipe, deleteRecipe, recipeToDiaryEntry, normalizeIngredient, sumNutritions, perServing, scaleNutrition } from './recipes.js';
import { saveDiaryEntry } from './history.js';
import { getNutritionInsights, renderInsightsHTML } from './nutrition-insights.js';
import { enforceAppAccess } from './plan-gate.js';

const session = await requireAuth();
if (!enforceAppAccess(session)) throw new Error('Plan required');
if (!session) throw new Error('Auth required');
applyUserToShell(session.user);
wireLogoutButtons();
initSidebar();
setActiveNav();

const userId = session.user.id;
let calculated = null; // { totals, perServing, ingredients }

function rowTemplate(item = {}) {
  const ing = normalizeIngredient(item);
  return `<div class="recipe-ingredient-row">
    <input class="form-input recipe-ing-name" type="text" placeholder="e.g., chicken breast" value="${escapeHtml(ing.name)}">
    <input class="form-input recipe-ing-amount" type="number" min="1" max="5000" value="${ing.amount || 100}">
    <select class="form-select recipe-ing-unit"><option value="g" ${ing.unit==='g'?'selected':''}>g</option><option value="ml" ${ing.unit==='ml'?'selected':''}>ml</option></select>
    <button type="button" class="btn btn-ghost btn-sm recipe-ing-remove" aria-label="Remove ingredient">Remove</button>
  </div>`;
}

function mountIngredients(items = []) {
  const mount = qs('#recipeIngredients');
  const list = items.length ? items : [{ name:'', amount:100, unit:'g' }, { name:'', amount:100, unit:'g' }, { name:'', amount:50, unit:'g' }];
  mount.innerHTML = list.map(rowTemplate).join('');
  mount.querySelectorAll('.recipe-ing-remove').forEach(btn => btn.addEventListener('click', () => {
    btn.closest('.recipe-ingredient-row')?.remove();
    if (!mount.querySelector('.recipe-ingredient-row')) mount.insertAdjacentHTML('beforeend', rowTemplate());
  }));
}

function readIngredients() {
  return Array.from(document.querySelectorAll('.recipe-ingredient-row')).map(row => normalizeIngredient({
    name: row.querySelector('.recipe-ing-name')?.value || '',
    amount: Number(row.querySelector('.recipe-ing-amount')?.value) || 0,
    unit: row.querySelector('.recipe-ing-unit')?.value || 'g'
  })).filter(i => i.name && i.amount > 0);
}

function renderNutrition(n) {
  const x = n || { calories:0, protein_g:0, carbs_g:0, fat_g:0, fiber_g:0, sugar_g:0, sodium_mg:0, potassium_mg:0 };
  qs('#recipeCalories').innerHTML = `${fmtNumber(x.calories,0)} <span>kcal</span>`;
  qs('#recipeProtein').innerHTML = `${fmtNumber(x.protein_g,1)} <span>g</span>`;
  qs('#recipeCarbs').innerHTML = `${fmtNumber(x.carbs_g,1)} <span>g</span>`;
  qs('#recipeFat').innerHTML = `${fmtNumber(x.fat_g,1)} <span>g</span>`;
  qs('#recipeFiber').innerHTML = `${fmtNumber(x.fiber_g,1)} <span>g</span>`;
  qs('#recipeSugar').innerHTML = `${fmtNumber(x.sugar_g,1)} <span>g</span>`;
  qs('#recipeSodium').innerHTML = `${fmtNumber(x.sodium_mg,0)} <span>mg</span>`;
  qs('#recipePotassium').innerHTML = `${fmtNumber(x.potassium_mg,0)} <span>mg</span>`;
  const insights = getNutritionInsights(x);
  qs('#recipeInsights').innerHTML = insights.length ? `<div class="scan-insights-head"><span class="scan-section-label">Nutrition insights</span><span class="muted small">General estimate only. Not medical advice.</span></div><div class="scan-insights-list">${renderInsightsHTML(insights)}</div>` : '';
}

async function calculateRecipe() {
  const ingredients = readIngredients();
  if (!ingredients.length) throw new Error('Add at least one ingredient.');
  const servings = Math.max(1, Number(qs('#recipeServings').value) || 1);
  const status = qs('#recipeCalcStatus');
  const results = [];
  for (let i = 0; i < ingredients.length; i++) {
    const ing = ingredients[i];
    status.textContent = `Looking up ${i + 1}/${ingredients.length}: ${ing.name}...`;
    const nutrition = await lookupNutrition({ foodName: ing.name, servingGrams: ing.amount, servingUnit: ing.unit, servingMl: ing.unit === 'ml' ? ing.amount : null });
    const n = nutrition.nutrients || nutrition;
    results.push({
      calories: Number(n.calories) || 0,
      protein_g: Number(n.protein_g) || 0,
      carbs_g: Number(n.carbs_g) || 0,
      fat_g: Number(n.fat_g) || 0,
      fiber_g: Number(n.fiber_g) || 0,
      sugar_g: Number(n.sugar_g) || 0,
      sodium_mg: Number(n.sodium_mg) || 0,
      potassium_mg: Number(n.potassium_mg) || 0
    });
  }
  const totals = sumNutritions(results);
  const per = perServing(totals, servings);
  calculated = { ingredients, totals, perServing: per, servings };
  renderNutrition(per);
  status.textContent = `Calculated ${ingredients.length} ingredient(s). Showing per-serving estimate.`;
  return calculated;
}

function currentRecipePayload() {
  const name = qs('#recipeName').value.trim();
  if (!name) throw new Error('Recipe name is required.');
  if (!calculated) throw new Error('Calculate nutrition first.');
  const servings = Math.max(1, Number(qs('#recipeServings').value) || calculated.servings || 1);
  const per = perServing(calculated.totals, servings);
  return {
    name,
    servings,
    servingLabel: 'serving',
    ingredients: calculated.ingredients,
    totals: calculated.totals,
    perServing: per
  };
}

function renderSaved() {
  const mount = qs('#savedRecipesList');
  const recipes = loadRecipes(userId);
  if (!recipes.length) {
    mount.innerHTML = '<div class="muted small">No saved recipes yet. Build one above and save it.</div>';
    return;
  }
  mount.innerHTML = recipes.map(r => {
    const p = r.perServing || {};
    return `<div class="recipe-saved-item">
      <div>
        <div class="food-name">${escapeHtml(r.name)}</div>
        <div class="muted small">${fmtNumber(p.calories||0,0)} kcal / serving · P ${fmtNumber(p.protein_g||0,1)}g · C ${fmtNumber(p.carbs_g||0,1)}g · F ${fmtNumber(p.fat_g||0,1)}g · Fiber ${fmtNumber(p.fiber_g||0,1)}g</div>
        <div class="muted small">${(r.ingredients||[]).length} ingredients · ${r.servings || 1} serving(s)</div>
      </div>
      <div class="recipe-saved-actions">
        <button type="button" class="btn btn-outline btn-sm" data-load-recipe="${escapeHtml(r.id)}">Load</button>
        <button type="button" class="btn btn-primary btn-sm" data-add-recipe="${escapeHtml(r.id)}">Add to diary</button>
        <button type="button" class="btn btn-ghost btn-sm" data-delete-recipe="${escapeHtml(r.id)}">Delete</button>
      </div>
    </div>`;
  }).join('');

  mount.querySelectorAll('[data-load-recipe]').forEach(btn => btn.addEventListener('click', () => {
    const r = loadRecipes(userId).find(x => String(x.id) === String(btn.dataset.loadRecipe));
    if (!r) return;
    qs('#recipeName').value = r.name || '';
    qs('#recipeServings').value = r.servings || 1;
    mountIngredients(r.ingredients || []);
    calculated = { ingredients: r.ingredients || [], totals: r.totals || {}, perServing: r.perServing || perServing(r.totals, r.servings||1), servings: r.servings || 1 };
    renderNutrition(calculated.perServing);
    qs('#recipeCalcStatus').textContent = 'Loaded saved recipe. You can edit and recalculate.';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));

  mount.querySelectorAll('[data-add-recipe]').forEach(btn => btn.addEventListener('click', async () => {
    const r = loadRecipes(userId).find(x => String(x.id) === String(btn.dataset.addRecipe));
    if (!r) return;
    btn.disabled = true;
    try {
      await saveDiaryEntry(userId, recipeToDiaryEntry(r, { servings: 1, mealCategory: qs('#recipeMeal').value || 'lunch', eatenDate: qs('#recipeDate').value || todayISO() }));
      showToast('Recipe added to diary.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not add recipe.', 'error');
    } finally { btn.disabled = false; }
  }));

  mount.querySelectorAll('[data-delete-recipe]').forEach(btn => btn.addEventListener('click', () => {
    if (!confirm('Delete this saved recipe?')) return;
    deleteRecipe(userId, btn.dataset.deleteRecipe);
    renderSaved();
  }));
}

qs('#addIngredientBtn').addEventListener('click', () => {
  qs('#recipeIngredients').insertAdjacentHTML('beforeend', rowTemplate({ amount: 100, unit: 'g' }));
  const last = qs('#recipeIngredients').lastElementChild;
  last?.querySelector('.recipe-ing-remove')?.addEventListener('click', () => { last.remove(); });
});

qs('#calcRecipeBtn').addEventListener('click', async () => {
  const btn = qs('#calcRecipeBtn');
  setButtonLoading(btn, true, 'Calculating...');
  try {
    await calculateRecipe();
    showToast('Recipe nutrition calculated.', 'success');
  } catch (err) {
    console.error(err);
    qs('#recipeCalcStatus').textContent = err.message || 'Could not calculate recipe.';
    showToast(err.message || 'Could not calculate recipe.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Calculate nutrition';
  }
});

qs('#saveRecipeBtn').addEventListener('click', async () => {
  const btn = qs('#saveRecipeBtn');
  setButtonLoading(btn, true, 'Saving...');
  try {
    if (!calculated) await calculateRecipe();
    const recipe = upsertRecipe(userId, currentRecipePayload());
    renderSaved();
    showToast(`Saved "${recipe.name}".`, 'success');
  } catch (err) {
    showToast(err.message || 'Could not save recipe.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Save recipe';
  }
});

qs('#addRecipeToDiaryBtn').addEventListener('click', async () => {
  const btn = qs('#addRecipeToDiaryBtn');
  setButtonLoading(btn, true, 'Adding...');
  try {
    if (!calculated) await calculateRecipe();
    const payload = currentRecipePayload();
    const saved = upsertRecipe(userId, payload); // save before adding for reuse
    const servings = Math.max(0.25, Number(qs('#recipeAddServings').value) || 1);
    await saveDiaryEntry(userId, recipeToDiaryEntry(saved, { servings, mealCategory: qs('#recipeMeal').value, eatenDate: qs('#recipeDate').value || todayISO() }));
    renderSaved();
    showToast('Recipe added to diary.', 'success');
  } catch (err) {
    showToast(err.message || 'Could not add recipe to diary.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Add this recipe to diary';
  }
});

qs('#recipeDate').value = todayISO();
mountIngredients();
renderNutrition(null);
renderSaved();
