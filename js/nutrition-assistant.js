import { todayISO, fmtNumber, escapeHtml, sumNutrition } from './app.js';
import { getDiaryEntries } from './history.js';

const GOALS_KEY = 'mk_ai_nutrition_goals_v1';
const DEFAULT_GOALS = { calories: 2000, protein_g: 75, carbs_g: 250, fat_g: 60, fiber_g: 25, water_ml: 2500 };

export function loadNutritionGoals(userId) {
  try {
    const raw = JSON.parse(localStorage.getItem(`${GOALS_KEY}_${userId || 'guest'}`) || 'null');
    return { ...DEFAULT_GOALS, ...(raw || {}) };
  } catch { return { ...DEFAULT_GOALS }; }
}
export function saveNutritionGoals(userId, goals) {
  const clean = { ...DEFAULT_GOALS, ...goals };
  localStorage.setItem(`${GOALS_KEY}_${userId || 'guest'}`, JSON.stringify(clean));
  return clean;
}

const FOOD_SUGGESTIONS = [
  { name: 'Grilled chicken breast (150g)', calories: 248, protein_g: 46, carbs_g: 0, fat_g: 5, fiber_g: 0, tags: ['protein'] },
  { name: 'Greek yogurt (200g)', calories: 120, protein_g: 20, carbs_g: 8, fat_g: 0, fiber_g: 0, tags: ['protein','snack'] },
  { name: 'Boiled eggs (2)', calories: 156, protein_g: 12, carbs_g: 2, fat_g: 10, fiber_g: 0, tags: ['protein','breakfast'] },
  { name: 'Daal (1 bowl, 200g)', calories: 230, protein_g: 14, carbs_g: 34, fat_g: 4, fiber_g: 9, tags: ['protein','fiber'] },
  { name: 'Chicken tikka (150g)', calories: 260, protein_g: 35, carbs_g: 4, fat_g: 11, fiber_g: 0, tags: ['protein'] },
  { name: 'Roti (2 medium)', calories: 220, protein_g: 6, carbs_g: 44, fat_g: 2, fiber_g: 6, tags: ['carbs','fiber'] },
  { name: 'Brown rice (1 cup cooked)', calories: 215, protein_g: 5, carbs_g: 45, fat_g: 2, fiber_g: 4, tags: ['carbs'] },
  { name: 'Banana + peanut butter', calories: 280, protein_g: 7, carbs_g: 38, fat_g: 12, fiber_g: 4, tags: ['snack','carbs'] },
  { name: 'Apple (1 medium)', calories: 95, protein_g: 0, carbs_g: 25, fat_g: 0, fiber_g: 4, tags: ['fiber','snack'] },
  { name: 'Mixed salad with chickpeas', calories: 220, protein_g: 10, carbs_g: 28, fat_g: 8, fiber_g: 9, tags: ['fiber','lunch'] },
  { name: 'Milk (250ml)', calories: 122, protein_g: 8, carbs_g: 12, fat_g: 5, fiber_g: 0, tags: ['protein','drink'] },
  { name: 'Paneer (100g)', calories: 265, protein_g: 18, carbs_g: 6, fat_g: 20, fiber_g: 0, tags: ['protein'] },
  { name: 'Oats with milk (1 bowl)', calories: 280, protein_g: 12, carbs_g: 42, fat_g: 7, fiber_g: 6, tags: ['breakfast','fiber'] },
  { name: 'Fish (grilled, 150g)', calories: 210, protein_g: 34, carbs_g: 0, fat_g: 7, fiber_g: 0, tags: ['protein','dinner'] },
  { name: 'Cucumber + carrot sticks', calories: 60, protein_g: 2, carbs_g: 12, fat_g: 0, fiber_g: 4, tags: ['fiber','snack'] }
];

function pickSuggestions(gaps, eatenNames) {
  const eaten = new Set(eatenNames.map(n => String(n).toLowerCase()));
  return FOOD_SUGGESTIONS.map(f => {
    let score = 0;
    if (gaps.protein_g > 10) score += f.protein_g * 1.4;
    if (gaps.calories > 250) score += Math.min(f.calories, gaps.calories) * 0.05;
    if (gaps.fiber_g > 5) score += f.fiber_g * 2;
    if (gaps.carbs_g > 40) score += Math.min(f.carbs_g, gaps.carbs_g) * 0.2;
    if (gaps.calories < 150 && f.calories > 350) score -= 20;
    if ([...eaten].some(n => n.length > 3 && f.name.toLowerCase().includes(n.split(' ')[0]))) score -= 8;
    return { ...f, score };
  }).sort((a,b)=>b.score-a.score).slice(0,3);
}

function buildGuidance(totals, goals, entries) {
  const tips = [];
  const remProtein = Math.round((goals.protein_g - (totals.protein_g || 0)) * 10) / 10;
  const remCalories = Math.round((goals.calories - (totals.calories || 0)));
  const remFiber = Math.round((goals.fiber_g - (totals.fiber_g || 0)) * 10) / 10;
  if (!entries.length) return ['No meals logged today. Start with a protein-rich breakfast (eggs, yogurt, oats) for easier balance.'];
  if (remProtein > 20) tips.push(`Protein is low (${fmtNumber(remProtein,0)} g remaining). Add a protein-focused meal/snack.`);
  else if (remProtein > 0) tips.push(`Protein close: ${fmtNumber(remProtein,0)} g left.`);
  else tips.push('Protein target met today.');
  if (remCalories > 500) tips.push(`${fmtNumber(remCalories,0)} kcal remaining. Plan a balanced meal.`);
  else if (remCalories < 0) tips.push(`Calories over target by ${fmtNumber(Math.abs(remCalories),0)} kcal. Choose a lighter next meal.`);
  else tips.push(`Calories on track (${fmtNumber(Math.max(0,remCalories),0)} kcal remaining).`);
  if (remFiber > 8) tips.push('Fiber behind. Add fruit, vegetables, daal, or whole grains.');
  const drinks = entries.filter(e => (e.nutrition?.serving_unit === 'ml') || /water|juice|tea|coffee|milk|lassi|shake|drink|soda/.test(String(e.food_name||'').toLowerCase()));
  if (!drinks.length) tips.push('No drinks logged yet. Log water/beverages for hydration tracking.');
  return tips.slice(0,4);
}

export async function renderNutritionAssistant({ userId, container, onGoalsChange } = {}) {
  if (!container) return;
  const goals = loadNutritionGoals(userId);
  let entries = [];
  try { entries = await getDiaryEntries(userId, { date: todayISO(), limit: 200 }); } catch { entries = []; }
  const totals = sumNutrition(entries);
  const gaps = {
    calories: Math.max(0, Math.round((goals.calories || 0) - (totals.calories || 0))),
    protein_g: Math.max(0, Math.round(((goals.protein_g || 0) - (totals.protein_g || 0)) * 10) / 10),
    carbs_g: Math.max(0, Math.round(((goals.carbs_g || 0) - (totals.carbs_g || 0)) * 10) / 10),
    fat_g: Math.max(0, Math.round(((goals.fat_g || 0) - (totals.fat_g || 0)) * 10) / 10),
    fiber_g: Math.max(0, Math.round(((goals.fiber_g || 0) - (totals.fiber_g || 0)) * 10) / 10)
  };
  const eatenNames = entries.map(e => e.food_name || '').filter(Boolean);
  const suggestions = pickSuggestions(gaps, eatenNames);
  const tips = buildGuidance(totals, goals, entries);
  const pct = (v,g) => Math.max(0, Math.min(100, (Number(v)||0) / Math.max(1, Number(g)||1) * 100));

  container.innerHTML = `
    <div class="assistant-grid">
      <div class="assistant-block">
        <div class="assistant-block-title">Today's summary (from diary)</div>
        <div class="assistant-kpis">
          <div class="assistant-kpi"><div class="k">Calories</div><div class="v">${fmtNumber(totals.calories,0)} / ${fmtNumber(goals.calories,0)}</div><div class="bar"><span style="width:${pct(totals.calories,goals.calories)}%"></span></div></div>
          <div class="assistant-kpi"><div class="k">Protein</div><div class="v">${fmtNumber(totals.protein_g,1)} / ${fmtNumber(goals.protein_g,0)} g</div><div class="bar protein"><span style="width:${pct(totals.protein_g,goals.protein_g)}%"></span></div></div>
          <div class="assistant-kpi"><div class="k">Carbs</div><div class="v">${fmtNumber(totals.carbs_g,1)} / ${fmtNumber(goals.carbs_g,0)} g</div><div class="bar carbs"><span style="width:${pct(totals.carbs_g,goals.carbs_g)}%"></span></div></div>
          <div class="assistant-kpi"><div class="k">Fat</div><div class="v">${fmtNumber(totals.fat_g,1)} / ${fmtNumber(goals.fat_g,0)} g</div><div class="bar fat"><span style="width:${pct(totals.fat_g,goals.fat_g)}%"></span></div></div>
        </div>
        <div class="assistant-meta">Eaten: ${entries.length ? escapeHtml(eatenNames.slice(0,6).join(', ')) + (eatenNames.length>6 ? ` +${eatenNames.length-6} more` : '') : 'No foods logged yet.'}</div>
      </div>
      <div class="assistant-block">
        <div class="assistant-block-title">What to eat next</div>
        <div class="assistant-suggestions">
          ${suggestions.map(s => `<div class="assistant-suggestion"><div class="name">${escapeHtml(s.name)}</div><div class="why">${fmtNumber(s.calories,0)} kcal · ${fmtNumber(s.protein_g,0)}g protein · ${fmtNumber(s.carbs_g,0)}g carbs</div></div>`).join('')}
        </div>
        <div class="assistant-meta muted">Based on remaining daily targets. Not medical advice.</div>
      </div>
    </div>
    <div class="assistant-guidance">
      <div class="assistant-block-title">Personal guidance</div>
      <ul class="assistant-tips">${tips.map(t => `<li>${escapeHtml(t)}</li>`).join('')}</ul>
    </div>
    <details class="assistant-goals">
      <summary>Daily targets</summary>
      <div class="assistant-goals-form">
        <label>Calories <input type="number" id="goalCalories" class="form-input" value="${Number(goals.calories)||2000}" min="800" max="6000"></label>
        <label>Protein (g) <input type="number" id="goalProtein" class="form-input" value="${Number(goals.protein_g)||75}" min="10" max="400"></label>
        <label>Carbs (g) <input type="number" id="goalCarbs" class="form-input" value="${Number(goals.carbs_g)||250}" min="10" max="800"></label>
        <label>Fat (g) <input type="number" id="goalFat" class="form-input" value="${Number(goals.fat_g)||60}" min="10" max="300"></label>
        <label>Fiber (g) <input type="number" id="goalFiber" class="form-input" value="${Number(goals.fiber_g)||25}" min="5" max="100"></label>
        <button type="button" class="btn btn-outline btn-sm" id="saveGoalsBtn">Save targets</button>
      </div>
    </details>`;

  container.querySelector('#saveGoalsBtn')?.addEventListener('click', async () => {
    const next = saveNutritionGoals(userId, {
      calories: Number(container.querySelector('#goalCalories').value) || 2000,
      protein_g: Number(container.querySelector('#goalProtein').value) || 75,
      carbs_g: Number(container.querySelector('#goalCarbs').value) || 250,
      fat_g: Number(container.querySelector('#goalFat').value) || 60,
      fiber_g: Number(container.querySelector('#goalFiber').value) || 25,
    });
    onGoalsChange && onGoalsChange(next);
    await renderNutritionAssistant({ userId, container, onGoalsChange });
  });
}
