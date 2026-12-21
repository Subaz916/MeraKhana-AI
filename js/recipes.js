import { todayISO } from './app.js';

const KEY = 'mk_recipes_v1';

function key(userId) { return `${KEY}_${userId || 'guest'}`; }
function uid() { return 'r_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); }

export function loadRecipes(userId) {
  try {
    const raw = JSON.parse(localStorage.getItem(key(userId)) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
}

export function saveRecipes(userId, recipes) {
  localStorage.setItem(key(userId), JSON.stringify((recipes || []).slice(0, 100)));
  return recipes;
}

export function upsertRecipe(userId, recipe) {
  const list = loadRecipes(userId);
  const now = new Date().toISOString();
  const next = {
    id: recipe.id || uid(),
    name: String(recipe.name || 'Custom recipe').trim(),
    servings: Math.max(1, Number(recipe.servings) || 1),
    servingLabel: String(recipe.servingLabel || 'serving').trim() || 'serving',
    ingredients: Array.isArray(recipe.ingredients) ? recipe.ingredients.map(normalizeIngredient).filter(i => i.name && i.amount > 0) : [],
    totals: normalizeNutrition(recipe.totals),
    perServing: normalizeNutrition(recipe.perServing),
    createdAt: recipe.createdAt || now,
    updatedAt: now
  };
  const idx = list.findIndex(r => r.id === next.id);
  if (idx >= 0) list[idx] = next; else list.unshift(next);
  saveRecipes(userId, list);
  return next;
}

export function deleteRecipe(userId, id) {
  const list = loadRecipes(userId).filter(r => String(r.id) !== String(id));
  saveRecipes(userId, list);
  return list;
}

export function getRecipeById(userId, id) {
  return loadRecipes(userId).find(r => String(r.id) === String(id)) || null;
}

export function normalizeIngredient(item = {}) {
  const unit = String(item.unit || 'g').toLowerCase() === 'ml' ? 'ml' : 'g';
  return {
    name: String(item.name || '').trim(),
    amount: Math.max(0, Number(item.amount) || 0),
    unit
  };
}

export function normalizeNutrition(n = {}) {
  const num = (v) => {
    const x = Number(v);
    return Number.isFinite(x) ? x : 0;
  };
  return {
    calories: Math.round(num(n.calories)),
    protein_g: round1(num(n.protein_g)),
    carbs_g: round1(num(n.carbs_g)),
    fat_g: round1(num(n.fat_g)),
    fiber_g: round1(num(n.fiber_g)),
    sugar_g: round1(num(n.sugar_g)),
    sodium_mg: round1(num(n.sodium_mg)),
    potassium_mg: round1(num(n.potassium_mg))
  };
}

export function sumNutritions(items = []) {
  return items.reduce((acc, n) => {
    const x = normalizeNutrition(n);
    acc.calories += x.calories;
    acc.protein_g += x.protein_g;
    acc.carbs_g += x.carbs_g;
    acc.fat_g += x.fat_g;
    acc.fiber_g += x.fiber_g;
    acc.sugar_g += x.sugar_g;
    acc.sodium_mg += x.sodium_mg;
    acc.potassium_mg += x.potassium_mg;
    return acc;
  }, normalizeNutrition({}));
}

export function scaleNutrition(n = {}, factor = 1) {
  const f = Number(factor) || 0;
  const x = normalizeNutrition(n);
  return normalizeNutrition({
    calories: x.calories * f,
    protein_g: x.protein_g * f,
    carbs_g: x.carbs_g * f,
    fat_g: x.fat_g * f,
    fiber_g: x.fiber_g * f,
    sugar_g: x.sugar_g * f,
    sodium_mg: x.sodium_mg * f,
    potassium_mg: x.potassium_mg * f
  });
}

export function perServing(totals = {}, servings = 1) {
  return scaleNutrition(totals, 1 / Math.max(1, Number(servings) || 1));
}

export function recipeToDiaryEntry(recipe, { servings = 1, mealCategory = 'lunch', eatenDate = todayISO() } = {}) {
  const s = Math.max(0.25, Number(servings) || 1);
  const nutrition = scaleNutrition(recipe.perServing || perServing(recipe.totals, recipe.servings || 1), s);
  nutrition.serving_unit = 'g';
  nutrition.serving_ml = null;
  return {
    food_name: `${recipe.name} (recipe)`,
    serving_grams: Math.round(s * 100) / 100,
    meal_category: mealCategory,
    nutrition,
    source: 'Custom recipe',
    notes: `Recipe serving: ${s} ${recipe.servingLabel || 'serving'}${recipe.servings ? ` of ${recipe.servings}` : ''}. Estimated from ingredients.`,
    eaten_at: new Date(eatenDate + 'T12:00:00').toISOString(),
    eaten_date: eatenDate
  };
}

function round1(v) { return Math.round((Number(v) || 0) * 10) / 10; }
