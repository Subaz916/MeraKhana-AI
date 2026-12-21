// api/nutrition.js
import { CONFIG } from './_config.js';
import { json, options, readJsonBody, cleanStr, clampNum, safeError, round1, round0, reconcileKcal } from './_utils.js';

const NUTRIENT_MAP = {
  calories:     { ids: [1008, 208], names: ['Energy', 'Energy (kcal)'], unit: 'kcal' },
  protein_g:    { ids: [1003, 203], names: ['Protein'], unit: 'g' },
  carbs_g:      { ids: [1005, 205], names: ['Carbohydrate, by difference', 'Carbohydrates'], unit: 'g' },
  fat_g:        { ids: [1004, 204], names: ['Total lipid (fat)', 'Total fat'], unit: 'g' },
  fiber_g:      { ids: [1079, 291], names: ['Fiber, total dietary', 'Dietary fiber'], unit: 'g' },
  sugar_g:      { ids: [2000, 269], names: ['Sugars, total including NLEA', 'Sugars, total', 'Total sugars'], unit: 'g' },
  sodium_mg:    { ids: [1093, 307], names: ['Sodium, Na', 'Sodium'], unit: 'mg' },
  potassium_mg: { ids: [1092, 306], names: ['Potassium, K', 'Potassium'], unit: 'mg' },
  calcium_mg:   { ids: [1087, 301], names: ['Calcium, Ca', 'Calcium'], unit: 'mg' },
  iron_mg:      { ids: [1089, 303], names: ['Iron, Fe', 'Iron'], unit: 'mg' },
  vitamin_a_mcg:{ ids: [1106],      names: ['Vitamin A, RAE'], unit: 'mcg' },
  vitamin_c_mg: { ids: [1162, 401], names: ['Vitamin C, total ascorbic acid', 'Vitamin C'], unit: 'mg' }
};

// Rough density (g per ml) so drinks measured in ml get a realistic weight.
function densityFor(name = '') {
  const n = String(name).toLowerCase();
  if (/(honey|syrup|molasses)/.test(n)) return 1.38;
  if (/(oil|ghee|butter oil)/.test(n)) return 0.92;
  if (/(milk|lassi|shake|smoothie|yogurt drink|ayran|kefir)/.test(n)) return 1.03;
  if (/(juice|soda|cola|soft drink|lemonade|sharbat|sherbet)/.test(n)) return 1.04;
  if (/(soup|broth|stock)/.test(n)) return 1.01;
  return 1.0;
}

function pickNutrient(foodNutrients, def) {
  if (!Array.isArray(foodNutrients)) return null;
  for (const n of foodNutrients) {
    const id = Number(n.nutrientId ?? n.nutrient?.id ?? n.nutrientNumber);
    const number = String(n.nutrientNumber ?? n.nutrient?.number ?? '');
    const name = String(n.nutrientName ?? n.nutrient?.name ?? '');
    const idMatch = def.ids.includes(id);
    const numMatch = def.ids.map(String).includes(number);
    const nameMatch = def.names.some(nn => name.toLowerCase() === nn.toLowerCase());
    if (idMatch || numMatch || nameMatch) {
      const val = Number(n.value ?? n.amount);
      if (Number.isFinite(val) && val >= 0) return val;
    }
  }
  return null;
}

function extractPer100g(food) {
  const nutrients = food.foodNutrients || [];
  const per100g = {};
  for (const [key, def] of Object.entries(NUTRIENT_MAP)) {
    const v = pickNutrient(nutrients, def);
    per100g[key] = v === null ? null : round1(v);
  }
  // Some USDA entries report energy in kJ (id 1062). Convert if kcal missing.
  if (per100g.calories === null) {
    const kj = pickNutrient(nutrients, { ids: [1062, 268], names: ['Energy (kJ)'] });
    if (kj !== null) per100g.calories = round0(kj / 4.184);
  }
  return per100g;
}

function scale(per100g, grams) {
  const factor = grams / 100;
  const out = {};
  for (const [k, v] of Object.entries(per100g)) {
    if (v === null || v === undefined) { out[k] = null; continue; }
    const scaled = v * factor;
    out[k] = round1(scaled);
  }
  if (out.calories !== null && out.calories !== undefined) out.calories = round0(out.calories);
  return out;
}

function hasCoreNutrients(per100g) {
  const core = ['calories', 'protein_g', 'carbs_g', 'fat_g'];
  return core.filter(k => per100g[k] !== null).length >= 3;
}

function scoreFood(food, query) {
  const q = query.toLowerCase().trim();
  const desc = String(food.description || '').toLowerCase();
  const dt = String(food.dataType || '');

  // crude singularization so "apple" matches "apples"
  const norm = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
  const qWords = q.split(/[^a-z0-9]+/).filter(Boolean).map(norm);
  const dWords = desc.split(/[^a-z0-9]+/).filter(Boolean).map(norm);
  const qSet = new Set(qWords);
  const dSet = new Set(dWords);

  let score = 0;
  if (desc === q) score += dt === 'Branded' ? 20 : 60;

  const matched = qWords.filter(w => dSet.has(w)).length;
  const coverage = qWords.length ? matched / qWords.length : 0;
  score += coverage * 60;

  // Fewer extra words = closer match. Cap so long official names are not killed.
  const extras = dWords.filter(w => !qSet.has(w)).length;
  score += Math.max(-60, -extras * 8);

  // Mixed/composite markers the user did not ask for (e.g. "Beans and white rice")
  if (!qSet.has('and') && dSet.has('and')) score -= 25;
  if (!qSet.has('or') && dSet.has('or')) score -= 15;

  // A different food noun in the description usually means a different dish.
  const foreignNouns = ['noodle','bean','bread','cake','pie','soup','salad','juice','flour','powder','sauce','dip','chip','pasta','cereal','cookie','candy','pizza','burger'];
  for (const n of foreignNouns) if (dSet.has(n) && !qSet.has(n)) score -= 20;

  // Cooking-style adjustments (cooked entries are usually what people log).
  const wantsCooked = /\b(cooked|boiled|grilled|fried|roasted|baked|steamed|prepared)\b/.test(q);
  const wantsRaw = /\b(raw|uncooked|dry)\b/.test(q);
  if (/\b(uncooked|dry)\b/.test(desc) && !wantsRaw) score -= 25;
  if (/\b(baked|fried|roasted)\b/.test(desc) && !wantsCooked) score -= 25;
  if (/\b(cooked|boiled|steamed|prepared|ready-to-eat)\b/.test(desc) && !wantsRaw) score += 10;
  if (!qSet.has('candied') && /\b(candied|dried|canned|sweetened|glazed|syrup)\b/.test(desc)) score -= 25;

  if (dWords.length && qWords.length && dWords[0] === qWords[0]) score += 20;

  if (dt === 'Survey (FNDDS)') score += 25;
  else if (dt === 'SR Legacy') score += 20;
  else if (dt === 'Foundation') score += 18;
  else if (dt === 'Branded') score -= 40;

  if (desc.length > 80) score -= 3;
  const per100g = extractPer100g(food);
  if (hasCoreNutrients(per100g)) score += 20;
  return score;
}

async function searchUSDA(query) {
  if (!CONFIG.USDA_API_KEY || CONFIG.USDA_API_KEY.includes('YOUR_')) return null;
  const url = new URL(CONFIG.USDA_SEARCH_ENDPOINT);
  url.searchParams.set('api_key', CONFIG.USDA_API_KEY);
  url.searchParams.set('query', query);
  url.searchParams.set('pageSize', '25');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal, headers: { 'Accept': 'application/json' } });
    if (!res.ok) {
      throw Object.assign(new Error(`USDA lookup failed (${res.status}).`), { status: res.status >= 500 ? 502 : res.status, expose: true });
    }
    const data = await res.json();
    const foods = Array.isArray(data.foods) ? data.foods : [];
    if (!foods.length) return null;
    const ranked = foods.map(f => ({ f, score: scoreFood(f, query) })).sort((a, b) => b.score - a.score);
    const best = ranked[0].f;
    const per100g = extractPer100g(best);
    if (!hasCoreNutrients(per100g)) return null;
    return {
      source: 'USDA FoodData Central',
      source_details: {
        fdcId: best.fdcId,
        description: best.description,
        dataType: best.dataType,
        brandOwner: best.brandOwner || null
      },
      match_name: best.description,
      per100g
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function searchOFF(query) {
  const url = new URL(CONFIG.OFF_SEARCH_ENDPOINT);
  url.searchParams.set('search_terms', query);
  url.searchParams.set('search_simple', '1');
  url.searchParams.set('action', 'process');
  url.searchParams.set('json', '1');
  url.searchParams.set('page_size', '5');
  url.searchParams.set('fields', 'product_name,nutriments,serving_size,brands,code');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { 'Accept': 'application/json', 'User-Agent': CONFIG.OFF_USER_AGENT || 'AI-Food-Scanner/1.0' }
    });
    if (!res.ok) return null;
    const data = await res.json();
    const products = Array.isArray(data.products) ? data.products : [];
    const p = products.find(x => x?.nutriments && (x.nutriments['energy-kcal_100g'] || x.nutriments.energy_100g));
    if (!p) return null;
    const n = p.nutriments || {};
    const kcal = n['energy-kcal_100g'] ?? (n.energy_100g ? n.energy_100g / 4.184 : null);
    const per100g = {
      calories: kcal != null ? round0(kcal) : null,
      protein_g: n.proteins_100g != null ? round1(n.proteins_100g) : null,
      carbs_g: n.carbohydrates_100g != null ? round1(n.carbohydrates_100g) : null,
      fat_g: n.fat_100g != null ? round1(n.fat_100g) : null,
      fiber_g: n.fiber_100g != null ? round1(n.fiber_100g) : null,
      sugar_g: n.sugars_100g != null ? round1(n.sugars_100g) : null,
      sodium_mg: n.sodium_100g != null ? round1(n.sodium_100g * 1000) : (n.salt_100g != null ? round1((n.salt_100g / 2.5) * 1000) : null),
      potassium_mg: n.potassium_100g != null ? round1(n.potassium_100g * 1000) : null,
      calcium_mg: n.calcium_100g != null ? round1(n.calcium_100g * 1000) : null,
      iron_mg: n.iron_100g != null ? round1(n.iron_100g * 1000) : null,
      vitamin_a_mcg: n['vitamin-a_100g'] != null ? round1(n['vitamin-a_100g'] * 1000000) : null,
      vitamin_c_mg: n['vitamin-c_100g'] != null ? round1(n['vitamin-c_100g'] * 1000) : null
    };
    if (!hasCoreNutrients(per100g)) return null;
    return {
      source: 'Open Food Facts',
      source_details: { code: p.code || null, product_name: p.product_name || null, brands: p.brands || null },
      match_name: p.product_name || query,
      per100g
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function buildFallback(query) {
  // Last-resort rough estimate for common foods when no API key / no match.
  // Clearly labelled. Values are generic approximations per 100g.
  const q = String(query || '').toLowerCase();
  const table = [
    { k: ['biryani'], v: { calories: 170, protein_g: 8, carbs_g: 22, fat_g: 6, fiber_g: 1.2, sugar_g: 2, sodium_mg: 320 } },
    { k: ['pulao', 'pilaf'], v: { calories: 150, protein_g: 4, carbs_g: 24, fat_g: 4, fiber_g: 1, sugar_g: 1, sodium_mg: 280 } },
    { k: ['nihari'], v: { calories: 180, protein_g: 12, carbs_g: 4, fat_g: 13, fiber_g: 0.5, sugar_g: 1, sodium_mg: 450 } },
    { k: ['haleem'], v: { calories: 150, protein_g: 10, carbs_g: 14, fat_g: 6, fiber_g: 2, sugar_g: 1, sodium_mg: 380 } },
    { k: ['daal', 'dal', 'lentil'], v: { calories: 116, protein_g: 9, carbs_g: 20, fat_g: 0.4, fiber_g: 7.9, sugar_g: 1.8, sodium_mg: 238 } },
    { k: ['chapati', 'roti'], v: { calories: 297, protein_g: 10, carbs_g: 56, fat_g: 3.7, fiber_g: 10, sugar_g: 2, sodium_mg: 409 } },
    { k: ['paratha'], v: { calories: 320, protein_g: 6, carbs_g: 38, fat_g: 15, fiber_g: 3, sugar_g: 2, sodium_mg: 350 } },
    { k: ['karahi'], v: { calories: 190, protein_g: 16, carbs_g: 5, fat_g: 12, fiber_g: 1, sugar_g: 2, sodium_mg: 420 } },
    { k: ['kebab', 'seekh'], v: { calories: 240, protein_g: 18, carbs_g: 4, fat_g: 17, fiber_g: 0.5, sugar_g: 1, sodium_mg: 500 } },
    { k: ['tikka'], v: { calories: 170, protein_g: 24, carbs_g: 3, fat_g: 7, fiber_g: 0.3, sugar_g: 1, sodium_mg: 450 } },
    { k: ['samosa'], v: { calories: 308, protein_g: 5, carbs_g: 32, fat_g: 18, fiber_g: 3, sugar_g: 2, sodium_mg: 430 } },
    { k: ['pakora'], v: { calories: 315, protein_g: 8, carbs_g: 28, fat_g: 19, fiber_g: 4, sugar_g: 3, sodium_mg: 350 } },
    { k: ['chana', 'chickpea'], v: { calories: 164, protein_g: 9, carbs_g: 27, fat_g: 2.6, fiber_g: 7.6, sugar_g: 4.8, sodium_mg: 245 } },
    { k: ['rice'], v: { calories: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3, fiber_g: 0.4, sugar_g: 0.1, sodium_mg: 1 } },
    { k: ['salad'], v: { calories: 20, protein_g: 1.2, carbs_g: 3.5, fat_g: 0.2, fiber_g: 1.8, sugar_g: 2, sodium_mg: 30 } },
    { k: ['egg'], v: { calories: 155, protein_g: 13, carbs_g: 1.1, fat_g: 11, fiber_g: 0, sugar_g: 1.1, sodium_mg: 124 } },
    { k: ['chicken'], v: { calories: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6, fiber_g: 0, sugar_g: 0, sodium_mg: 74 } },
    { k: ['apple'], v: { calories: 52, protein_g: 0.3, carbs_g: 14, fat_g: 0.2, fiber_g: 2.4, sugar_g: 10, sodium_mg: 1 } },
    { k: ['banana'], v: { calories: 89, protein_g: 1.1, carbs_g: 23, fat_g: 0.3, fiber_g: 2.6, sugar_g: 12, sodium_mg: 1 } },
    { k: ['milk'], v: { calories: 61, protein_g: 3.2, carbs_g: 4.8, fat_g: 3.3, fiber_g: 0, sugar_g: 5.1, sodium_mg: 43 } },
    { k: ['juice', 'orange juice'], v: { calories: 45, protein_g: 0.7, carbs_g: 10.4, fat_g: 0.2, fiber_g: 0.2, sugar_g: 8.4, sodium_mg: 1 } },
    { k: ['water'], v: { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 2 } },
    { k: ['lassi', 'ayran', 'kefir'], v: { calories: 60, protein_g: 3, carbs_g: 6, fat_g: 3, fiber_g: 0, sugar_g: 5, sodium_mg: 50 } },
    { k: ['smoothie', 'shake', 'milkshake'], v: { calories: 110, protein_g: 3.5, carbs_g: 18, fat_g: 3, fiber_g: 1, sugar_g: 14, sodium_mg: 60 } },
    { k: ['tea', 'chai'], v: { calories: 1, protein_g: 0, carbs_g: 0.2, fat_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 1 } },
    { k: ['coffee'], v: { calories: 2, protein_g: 0.1, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 2 } },
    { k: ['soda', 'cola', 'soft drink'], v: { calories: 42, protein_g: 0, carbs_g: 10.6, fat_g: 0, fiber_g: 0, sugar_g: 10.6, sodium_mg: 4 } },
  ];
  const found = table.find(row => row.k.some(k => q.includes(k)));
  const v = found ? found.v : { calories: 150, protein_g: 6, carbs_g: 18, fat_g: 6, fiber_g: 2, sugar_g: 3, sodium_mg: 200 };
  const per100g = {
    calories: v.calories, protein_g: v.protein_g, carbs_g: v.carbs_g, fat_g: v.fat_g,
    fiber_g: v.fiber_g, sugar_g: v.sugar_g, sodium_mg: v.sodium_mg,
    potassium_mg: null, calcium_mg: null, iron_mg: null, vitamin_a_mcg: null, vitamin_c_mg: null
  };
  return {
    source: 'Estimated reference (no USDA match/config)',
    source_details: { note: 'Generic estimate used because USDA lookup was unavailable or no match was found. Verify and adjust.' },
    match_name: found ? query : `${query} (generic estimate)`,
    per100g,
    is_fallback: true
  };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const body = await readJsonBody(req);
    const foodName = cleanStr(body.food_name || body.foodName, 120);
    const servingUnit = String(body.serving_unit || body.servingUnit || 'g').toLowerCase() === 'ml' ? 'ml' : 'g';
    const barcode = cleanStr(body.barcode, 40);

    let servingMl = null;
    let servingGrams;
    if (servingUnit === 'ml') {
      servingMl = clampNum(body.serving_ml ?? body.serving_grams ?? body.servingGrams, 1, 3000, 250);
      servingGrams = Math.round(servingMl * densityFor(foodName) * 10) / 10;
    } else {
      servingGrams = clampNum(body.serving_grams ?? body.servingGrams, 1, 5000, 150);
    }

    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 6) : [];
    if (rawItems.length) {
      const results = [];
      for (const it of rawItems) {
        const nm = cleanStr(it.food_name || it.foodName || it.name, 120);
        if (!nm) continue;
        const u = String(it.serving_unit || it.servingUnit || 'g').toLowerCase() === 'ml' ? 'ml' : 'g';
        let ml = null;
        let g;
        if (u === 'ml') {
          ml = clampNum(it.serving_ml ?? it.serving_grams, 1, 3000, 250);
          g = Math.round(ml * densityFor(nm) * 10) / 10;
        } else {
          g = clampNum(it.serving_grams ?? it.servingGrams, 1, 5000, 150);
        }
        let m = null;
        try { m = await searchUSDA(nm); } catch { /* ignore per-item lookup errors */ }
        if (!m) { try { m = await searchOFF(nm); if (m) m.source = 'Open Food Facts (fallback)'; } catch { /* ignore */ } }
        let fb = false;
        if (!m) { m = buildFallback(nm); fb = true; }
        if (m.per100g.calories > 950) m.per100g.calories = null;
        const km = reconcileKcal(m.per100g.calories, m.per100g);
        m.per100g.calories = km.kcal;
        const nut = scale(m.per100g, g);
        results.push({
          food_name: nm, serving_unit: u, serving_ml: ml, serving_grams: g, nutrients: nut,
          source: m.source, match_name: m.match_name, is_fallback: fb, source_details: m.source_details,
          kcal_method: km.method, kcal_reported: km.reported, kcal_from_macros: km.fromMacros, kcal_variance_pct: km.variancePct
        });
      }
      if (!results.length) return json(res, 400, { error: 'No valid items to look up.', code: 'BAD_REQUEST' });
      const totals = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 0 };
      for (const r of results) {
        totals.calories += Number(r.nutrients.calories) || 0;
        totals.protein_g += Number(r.nutrients.protein_g) || 0;
        totals.carbs_g += Number(r.nutrients.carbs_g) || 0;
        totals.fat_g += Number(r.nutrients.fat_g) || 0;
        totals.fiber_g += Number(r.nutrients.fiber_g) || 0;
        totals.sugar_g += Number(r.nutrients.sugar_g) || 0;
        totals.sodium_mg += Number(r.nutrients.sodium_mg) || 0;
      }
      totals.calories = round0(totals.calories);
      totals.protein_g = round1(totals.protein_g);
      totals.carbs_g = round1(totals.carbs_g);
      totals.fat_g = round1(totals.fat_g);
      totals.fiber_g = round1(totals.fiber_g);
      totals.sugar_g = round1(totals.sugar_g);
      totals.sodium_mg = round1(totals.sodium_mg);
      return json(res, 200, {
        ok: true, items: results, nutrients: totals, source: 'Per-item lookup',
        is_estimate: true, is_fallback: results.every(r => r.is_fallback),
        kcal_method: 'sum', lookup_warning: null
      });
    }

    if (!foodName && !barcode) return json(res, 400, { error: 'Food name is required.', code: 'BAD_REQUEST' });
    if (foodName && foodName.length < 2) return json(res, 400, { error: 'Food name is too short.', code: 'BAD_REQUEST' });

    let match = null;
    let lookupError = null;

    if (foodName) {
      try { match = await searchUSDA(foodName); }
      catch (e) { lookupError = e.message; }
    }

    if (!match) {
      try {
        match = await searchOFF(barcode || foodName);
        if (match) match.source = 'Open Food Facts (fallback)';
      } catch { /* ignore */ }
    }

    let usedFallback = false;
    if (!match) {
      match = buildFallback(foodName || 'food');
      usedFallback = true;
    }

    if (match.per100g.calories > 950) match.per100g.calories = null;
    const kcalMeta = reconcileKcal(match.per100g.calories, match.per100g);
    match.per100g.calories = kcalMeta.kcal;
    const nutrients = scale(match.per100g, servingGrams);
    const response = {
      ok: true,
      food_name: foodName,
      serving_unit: servingUnit,
      serving_ml: servingMl,
      serving_grams: servingGrams,
      nutrients,
      per100g: match.per100g,
      source: match.source,
      source_details: match.source_details,
      match_name: match.match_name,
      is_estimate: true,
      is_fallback: usedFallback,
      kcal_method: kcalMeta.method,
      kcal_reported: kcalMeta.reported,
      kcal_from_macros: kcalMeta.fromMacros,
      kcal_variance_pct: kcalMeta.variancePct,
      lookup_warning: lookupError || null
    };

    return json(res, 200, response);
  } catch (err) {
    if (err?.name === 'AbortError') return json(res, 504, { error: 'Nutrition lookup timed out. Please try again.', code: 'TIMEOUT' });
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
