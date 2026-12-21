import { fmtNumber } from './app.js';

function n(v) {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}

export function getNutritionInsights(nutrition = {}, options = {}) {
  const calories = n(nutrition.calories);
  const protein = n(nutrition.protein_g);
  const carbs = n(nutrition.carbs_g);
  const fat = n(nutrition.fat_g);
  const fiber = n(nutrition.fiber_g);
  const sugar = n(nutrition.sugar_g);
  const sodium = n(nutrition.sodium_mg);
  const potassium = n(nutrition.potassium_mg);
  const mode = options.mode || 'serving'; // serving | day
  const insights = [];

  if (fiber > 0) {
    if ((mode === 'serving' && fiber >= 5) || (mode === 'day' && fiber >= 20)) {
      insights.push({ tone: 'good', text: `Fiber ${fmtNumber(fiber, 1)} g is a good amount for this ${mode}.` });
    } else if (mode === 'day' && fiber < 14 && calories > 600) {
      insights.push({ tone: 'warn', text: `Fiber is low so far (${fmtNumber(fiber, 1)} g). Add vegetables, daal, fruit, or whole grains.` });
    }
  } else if (mode === 'day' && calories > 600) {
    insights.push({ tone: 'muted', text: 'Fiber data is limited. Whole foods can help you estimate it better.' });
  }

  if (sugar > 0) {
    if ((mode === 'serving' && sugar >= 22) || (mode === 'day' && sugar >= 50)) {
      insights.push({ tone: 'warn', text: `Sugar is high (${fmtNumber(sugar, 1)} g). Balance this with water and lower-sugar foods.` });
    } else if (mode === 'day' && sugar > 0) {
      insights.push({ tone: 'good', text: `Sugar is in a moderate range so far (${fmtNumber(sugar, 1)} g).` });
    }
  }

  if (sodium > 0) {
    if ((mode === 'serving' && sodium >= 700) || (mode === 'day' && sodium >= 2000)) {
      insights.push({ tone: 'warn', text: `Sodium is high (${fmtNumber(sodium, 0)} mg). Consider lighter, less salty choices next.` });
    } else if (mode === 'day' && sodium > 0) {
      insights.push({ tone: 'good', text: `Sodium is moderate so far (${fmtNumber(sodium, 0)} mg).` });
    }
  }

  if (potassium > 0 && ((mode === 'serving' && potassium >= 300) || (mode === 'day' && potassium >= 1500))) {
    insights.push({ tone: 'good', text: `Potassium ${fmtNumber(potassium, 0)} mg supports a balanced meal pattern.` });
  }

  if (protein > 0 && calories > 0) {
    const proteinKcalPct = (protein * 4 / calories) * 100;
    if (proteinKcalPct >= 20) insights.push({ tone: 'good', text: `Protein is strong (${fmtNumber(protein, 1)} g).` });
    else if (mode === 'day' && protein < 50 && calories > 900) insights.push({ tone: 'warn', text: `Protein is low so far (${fmtNumber(protein, 1)} g). Add eggs, daal, yogurt, chicken, fish, or paneer.` });
  }

  if (!insights.length) {
    insights.push({ tone: 'muted', text: 'Nutrition values are estimates. Use them as general guidance, not medical advice.' });
  } else {
    insights.push({ tone: 'muted', text: 'General estimate only. Not medical advice.' });
  }

  return insights.slice(0, 4);
}

export function renderInsightsHTML(nutrition = {}, options = {}) {
  const items = getNutritionInsights(nutrition, options);
  return items.map(item => `<div class="insight-pill insight-${item.tone}">${fmtNumber ? '' : ''}${escapeText(item.text)}</div>`).join('');
}

function escapeText(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
