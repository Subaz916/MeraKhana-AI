import { qs, todayISO, fmtNumber, escapeHtml, sumNutrition, showToast, initSidebar, setActiveNav } from './app.js';
import { requireAuth, applyUserToShell, wireLogoutButtons } from './auth.js';
import { getDiaryEntries } from './history.js';
import { loadNutritionGoals } from './nutrition-assistant.js';
import { getTodayWaterMl, getWaterState } from './water-tracker.js';
import { loadRecipes } from './recipes.js';
import { enforceAppAccess } from './plan-gate.js';

const CHAT_KEY = 'mk_ai_coach_chat_v1';

const session = await requireAuth();
if (!enforceAppAccess(session)) throw new Error('Plan required');
if (!session) throw new Error('Auth required');

const userId = session.user.id;
applyUserToShell(session.user);
wireLogoutButtons();
initSidebar();
setActiveNav();

const chatLog = qs('#coachChatLog');
const chatForm = qs('#coachForm');
const composer = qs('#coachInput');
const sendBtn = qs('#coachSendBtn');
const clearBtn = qs('#coachClearBtn');
const statusEl = qs('#coachStatus');

let context = {};
let busy = false;

function loadChat() {
  try {
    const raw = JSON.parse(localStorage.getItem(`${CHAT_KEY}_${userId}`) || '[]');
    return Array.isArray(raw) ? raw.slice(-50) : [];
  } catch { return []; }
}

function saveChat(messages) {
  localStorage.setItem(`${CHAT_KEY}_${userId}`, JSON.stringify(messages.slice(-50)));
}

let messages = loadChat();

function renderMessages() {
  if (!chatLog) return;
  if (!messages.length) {
    chatLog.innerHTML = `
      <div class="coach-welcome">
        <div class="coach-avatar" aria-hidden="true">AI</div>
        <div>
          <h3>Ask me anything about food or water</h3>
          <p>I use your saved diary, targets, and water log. Try “What should I eat next?” or “How is my water today?”</p>
        </div>
      </div>`;
    return;
  }
  chatLog.innerHTML = messages.map(m => {
    const mine = m.role === 'user';
    return `<div class="coach-message ${mine ? 'mine' : 'ai'}">
      <div class="coach-bubble">${escapeHtml(m.content).replace(/\n/g, '<br>')}</div>
      <div class="coach-message-meta">${mine ? 'You' : 'AI Coach'} · ${escapeHtml(m.time || '')}</div>
    </div>`;
  }).join('');
  chatLog.scrollTop = chatLog.scrollHeight;
}

function addMessage(role, content) {
  messages.push({ role, content, time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) });
  messages = messages.slice(-50);
  saveChat(messages);
  renderMessages();
}

function setStatus(text, tone = '') {
  if (!statusEl) return;
  statusEl.textContent = text;
  statusEl.className = `coach-status ${tone || ''}`.trim();
}

function buildMeals(entries) {
  return entries.slice(0, 14).map(e => {
    const n = e.nutrition || {};
    return {
      food_name: e.food_name || 'Food',
      meal_category: e.meal_category || 'meal',
      calories: Number(n.calories) || 0,
      protein_g: Number(n.protein_g) || 0,
      carbs_g: Number(n.carbs_g) || 0,
      fat_g: Number(n.fat_g) || 0,
      fiber_g: Number(n.fiber_g) || 0,
      sugar_g: Number(n.sugar_g) || 0,
      sodium_mg: Number(n.sodium_mg) || 0
    };
  });
}

function remaining(goals, totals, water) {
  const r = (g, u) => Math.round((Number(g) || 0) - (Number(u) || 0));
  return {
    calories: r(goals.calories, totals.calories),
    protein_g: r(goals.protein_g, totals.protein_g),
    carbs_g: r(goals.carbs_g, totals.carbs_g),
    fat_g: r(goals.fat_g, totals.fat_g),
    fiber_g: r(goals.fiber_g, totals.fiber_g),
    water_ml: Math.max(0, (Number(water.goalMl) || 0) - (Number(water.consumedMl) || 0))
  };
}

async function refreshContext() {
  try {
    const [entries, goals] = await Promise.all([
      getDiaryEntries(userId, { date: todayISO(), limit: 200 }),
      Promise.resolve(loadNutritionGoals(userId))
    ]);
    const totals = sumNutrition(entries);
    const waterState = getWaterState(userId);
    const consumedMl = getTodayWaterMl(userId);
    const goalMl = Number(waterState.goalMl) || 2500;
    const nextSlot = (waterState.schedule || []).find(s => !s.doneAt);
    const water = {
      goalMl,
      consumedMl,
      remainingMl: Math.max(0, goalMl - consumedMl),
      cupMl: Number(waterState.cupMl) || 250,
      nextTime: nextSlot?.time || '',
      ramadanEnabled: !!waterState.ramadanEnabled,
      sehriTime: waterState.sehriTime || '',
      iftarTime: waterState.iftarTime || ''
    };
    context = {
      date: todayISO(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      goals: { ...goals, water_ml: goalMl },
      totals,
      remaining: remaining({ ...goals, water_ml: goalMl }, totals, { goalMl, consumedMl }),
      water,
      meals: buildMeals(entries),
      recipes: loadRecipes(userId).slice(0, 8).map(r => ({ name: r.name, calories: r.perServing?.calories || 0, protein_g: r.perServing?.protein_g || 0 }))
    };
  } catch (err) {
    console.error('AI Coach context error:', err);
    setStatus('Could not load your diary context.', 'error');
  }
}

function localReply(text) {
  const q = String(text || '').toLowerCase();
  const totals = context.totals || {};
  const goals = context.goals || {};
  const water = context.water || {};
  const entries = context.meals || [];
  const rem = (goal, used) => Math.round((Number(goal) || 0) - (Number(used) || 0));

  if (/water|hydrat|drink/.test(q)) {
    const remaining = Number(water.remainingMl) || 0;
    const cups = Math.max(1, Math.ceil(remaining / Math.max(100, Number(water.cupMl) || 250)));
    return `Today you logged ${fmtNumber(water.consumedMl || 0, 0)} ml of ${fmtNumber(water.goalMl || 0, 0)} ml. ${remaining > 0 ? `${fmtNumber(remaining, 0)} ml remains, about ${cups} cup${cups === 1 ? '' : 's'} of ${fmtNumber(water.cupMl || 250, 0)} ml.` : 'Daily water goal reached.'} Open Water Tracker to log a glass or change the reminder schedule.`;
  }

  if (/protein/.test(q)) {
    const left = rem(goals.protein_g, totals.protein_g);
    if (left <= 0) return `Protein target is met for today. Keep meals balanced and choose fiber-rich foods.`;
    return `Protein is ${fmtNumber(left, 0)} g below target. Good options: grilled chicken, boiled eggs, Greek yogurt, daal, paneer, or fish.`;
  }

  if (/fiber|carb|calorie/.test(q)) {
    const kcalLeft = rem(goals.calories, totals.calories);
    const fiberLeft = rem(goals.fiber_g, totals.fiber_g);
    if (kcalLeft < 0) return `You are ${fmtNumber(Math.abs(kcalLeft), 0)} kcal over the daily estimate. Choose lighter meals like salad, vegetables, eggs, or yogurt.`;
    return `${fmtNumber(kcalLeft, 0)} kcal and ${fmtNumber(fiberLeft, 0)} g fiber remain. Try roti, daal, vegetables, fruit, or brown rice in portions that fit your remaining calories.`;
  }

  if (/what.*eat|next|suggest|meal|snack/.test(q)) {
    if (!entries.length) return 'No meals are logged today. Start with a balanced breakfast: eggs or yogurt, fruit, and one whole-grain item.';
    const proteinLeft = rem(goals.protein_g, totals.protein_g);
    if (proteinLeft > 20) return 'Your next meal should be protein-focused: chicken tikka, daal with yogurt, boiled eggs, paneer, or grilled fish.';
    if (rem(goals.fiber_g, totals.fiber_g) > 8) return 'Add fiber next: mixed salad, daal, chickpeas, apple, or whole grains. Keep the portion moderate.';
    return 'You are close to your targets. Pick a lighter balanced option such as yogurt with fruit, salad with chickpeas, or a small daal bowl.';
  }

  if (/summar|today|progress|status/.test(q)) {
    return `Today: ${fmtNumber(totals.calories || 0, 0)} kcal, ${fmtNumber(totals.protein_g || 0, 1)} g protein, ${fmtNumber(totals.carbs_g || 0, 1)} g carbs, ${fmtNumber(totals.fat_g || 0, 1)} g fat, ${fmtNumber(totals.fiber_g || 0, 1)} g fiber, and ${fmtNumber(water.consumedMl || 0, 0)} ml water from ${entries.length} saved meal${entries.length === 1 ? '' : 's'}.`;
  }

  return 'I can guide you using your saved diary, daily targets, and water log. Ask what to eat next, about protein or calories, or ask for today’s water status.';
}

async function askCoach(text) {
  if (busy) return;
  const message = String(text || '').trim();
  if (!message) return;
  busy = true;
  sendBtn.disabled = true;
  setStatus('Thinking...', '');
  addMessage('user', message);
  composer.value = '';

  try {
    const res = await fetch('./api/ai-coach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        history: messages.filter(m => m.role === 'user' || m.role === 'assistant').slice(-8),
        context
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.reply) throw new Error(data.error || 'AI service unavailable.');
    addMessage('assistant', data.reply);
    setStatus('', '');
  } catch (err) {
    addMessage('assistant', localReply(message));
    setStatus('Using local guidance because AI service is unavailable.', 'warning');
  } finally {
    busy = false;
    sendBtn.disabled = false;
  }
}

chatForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  askCoach(composer.value);
});
composer?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    askCoach(composer.value);
  }
});
clearBtn?.addEventListener('click', () => {
  messages = [];
  saveChat(messages);
  renderMessages();
  setStatus('Chat cleared.', '');
  showToast('AI Coach chat cleared.', 'success');
});
document.querySelectorAll('[data-coach-prompt]').forEach(btn => {
  btn.addEventListener('click', () => askCoach(btn.dataset.coachPrompt));
});
window.addEventListener('focus', refreshContext);

renderMessages();
await refreshContext();
