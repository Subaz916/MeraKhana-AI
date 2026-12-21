// js/nutrition.js
import { PUBLIC_CONFIG } from './config.js';
import { calcKcalFromMacros } from './app.js';

const API_BASE = (PUBLIC_CONFIG.API_BASE || '').replace(/\/$/, '');

async function postJSON(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { error: text || 'Unexpected server response.' }; }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    err.data = data;
    throw err;
  }
  return data;
}

function normUnit(u) {
  return String(u || '').toLowerCase() === 'ml' ? 'ml' : 'g';
}

export async function analyzeFoodImage({ imageDataUrl, hint = '' }) {
  return postJSON('/api/analyze-food', { imageDataUrl, hint });
}

export async function lookupNutrition({ foodName, servingGrams, servingUnit = 'g', servingMl = null, barcode = '' }) {
  const unit = normUnit(servingUnit);
  const body = { food_name: foodName, barcode, serving_unit: unit };
  if (unit === 'ml') {
    body.serving_ml = Number(servingMl ?? servingGrams) || 250;
    body.serving_grams = body.serving_ml;
  } else {
    body.serving_grams = servingGrams;
  }
  return postJSON('/api/nutrition', body);
}

export async function lookupNutritionItems(items = []) {
  return postJSON('/api/nutrition', {
    items: items.map(it => {
      const unit = normUnit(it.servingUnit || it.serving_unit);
      const grams = Number(it.servingGrams ?? it.serving_grams ?? it.estimated_grams ?? it.estimatedGrams) || 150;
      const ml = it.servingMl ?? it.serving_ml ?? it.estimated_ml ?? (unit === 'ml' ? grams : null);
      return {
        food_name: it.foodName || it.food_name || it.name || '',
        serving_unit: unit,
        serving_grams: grams,
        serving_ml: unit === 'ml' ? ml : null
      };
    })
  });
}

export function emptyNutrition() {
  return { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 0, potassium_mg: null, calcium_mg: null, iron_mg: null, vitamin_a_mcg: null, vitamin_c_mg: null };
}

export function normalizeNutrition(n = {}) {
  const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const out = {
    calories: Math.round(Number(n.calories) || 0),
    protein_g: round1(n.protein_g),
    carbs_g: round1(n.carbs_g),
    fat_g: round1(n.fat_g),
    fiber_g: round1(n.fiber_g),
    sugar_g: round1(n.sugar_g),
    sodium_mg: round1(n.sodium_mg),
    potassium_mg: num(n.potassium_mg),
    calcium_mg: num(n.calcium_mg),
    iron_mg: num(n.iron_mg),
    vitamin_a_mcg: num(n.vitamin_a_mcg),
    vitamin_c_mg: num(n.vitamin_c_mg),
  };
  if (!out.calories && (out.protein_g || out.carbs_g || out.fat_g)) {
    const derived = calcKcalFromMacros(out);
    if (derived !== null && derived > 0) out.calories = Math.round(derived);
  }
  return out;
}
function round1(v) { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0; }

export function buildResultRecord({ analysis, nutrition, imageDataUrl, mealCategory = 'snack' }) {
  const now = new Date().toISOString();
  const servingUnit = normUnit(analysis?.serving_unit || (analysis?.is_liquid ? 'ml' : 'g') || nutrition?.serving_unit);
  const servingMl = servingUnit === 'ml'
    ? Number(nutrition?.serving_ml || analysis?.portion_estimate_ml || nutrition?.serving_grams || analysis?.portion_estimate_grams || 0) || null
    : null;
  const servingGrams = Number(nutrition?.serving_grams || analysis?.portion_estimate_grams || servingMl || 0);
  const servingDescription = analysis?.serving_description || (servingUnit === 'ml' ? `${servingMl || servingGrams} ml` : `${servingGrams} g`);
  const nutrients = normalizeNutrition(nutrition?.nutrients || nutrition?.nutrition || {});
  // Persist extra metadata inside the nutrition jsonb so it survives DB round-trips
  // without needing new Supabase columns.
  nutrients.serving_unit = servingUnit;
  nutrients.serving_ml = servingMl;
  nutrients.kcal_method = nutrition?.kcal_method || null;
  nutrients.kcal_reported = nutrition?.kcal_reported ?? null;
  nutrients.kcal_from_macros = nutrition?.kcal_from_macros ?? null;
  nutrients.kcal_variance_pct = nutrition?.kcal_variance_pct ?? null;

  return {
    id: crypto.randomUUID ? crypto.randomUUID() : ('id_' + Date.now() + '_' + Math.random().toString(36).slice(2,8)),
    created_at: now,
    scanned_at: now,
    food_name: analysis?.food_name || nutrition?.food_name || 'Unknown food',
    food_name_local: analysis?.food_name_local || null,
    category: analysis?.category || 'Food',
    cuisine: analysis?.cuisine || null,
    ingredients: Array.isArray(analysis?.ingredients) ? analysis.ingredients : [],
    serving_grams: servingGrams,
    serving_ml: servingMl,
    serving_unit: servingUnit,
    is_liquid: servingUnit === 'ml',
    serving_description: servingDescription,
    cooking_method: analysis?.cooking_method || null,
    confidence: Number(analysis?.confidence || 0),
    multiple_items: Boolean(analysis?.multiple_items),
    items: Array.isArray(analysis?.items) ? analysis.items : [],
    notes: analysis?.notes || '',
    image_data_url: imageDataUrl || null,
    image_url: null,
    nutrition: nutrients,
    source: nutrition?.source || 'Unknown',
    source_details: nutrition?.source_details || null,
    match_name: nutrition?.match_name || null,
    is_estimate: true,
    is_fallback: Boolean(nutrition?.is_fallback),
    kcal_method: nutrition?.kcal_method || null,
    kcal_reported: nutrition?.kcal_reported ?? null,
    kcal_from_macros: nutrition?.kcal_from_macros ?? null,
    kcal_variance_pct: nutrition?.kcal_variance_pct ?? null,
    items_nutrition: Array.isArray(nutrition?.items) ? normalizeItemsNutrition(nutrition.items) : null,
    meal_category: mealCategory
  };
}

function normalizeItemsNutrition(items) {
  return items.map(it => ({
    food_name: it.food_name || it.name || 'Item',
    serving_grams: Number(it.serving_grams) || 0,
    serving_ml: it.serving_ml ?? null,
    serving_unit: normUnit(it.serving_unit),
    nutrients: normalizeNutrition(it.nutrients || {}),
    source: it.source || null,
    match_name: it.match_name || null,
    is_fallback: Boolean(it.is_fallback),
    kcal_method: it.kcal_method || null,
    kcal_reported: it.kcal_reported ?? null,
    kcal_from_macros: it.kcal_from_macros ?? null,
    kcal_variance_pct: it.kcal_variance_pct ?? null
  }));
}
