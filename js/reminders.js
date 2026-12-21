// js/reminders.js
// Simple alarm clock system - NO notification permission required
// Shows meal times and allows opening clock app to set alarms

import { todayISO, showToast } from './app.js';

// Default meal times
export const DEFAULT_MEAL_TIMES = {
  breakfast: '08:00',
  lunch: '14:00', 
  dinner: '20:00',
  snack: ''
};

// Key for localStorage
const REMINDER_KEY = 'mk_simple_alarms_v1_';
const uid = () => (globalThis.crypto?.randomUUID?.() || `r_${Date.now()}_${Math.random().toString(36).slice(2,8)}`);

// Read reminder settings from localStorage
function key(userId) { return REMINDER_KEY + (userId || 'anon'); }
function read(userId) {
  try {
    const raw = localStorage.getItem(key(userId));
    if (!raw) { write(userId, { mealTimes: { ...DEFAULT_MEAL_TIMES }, lastChecked: todayISO() }); return { mealTimes: { ...DEFAULT_MEAL_TIMES }, lastChecked: todayISO() } }
    let p = JSON.parse(raw);
    // Ensure mealTimes exists with defaults
    p.mealTimes = p.mealTimes || { ...DEFAULT_MEAL_TIMES };
    // Normalize times - ensure HH:MM format
    const normalize = (t) => t && String(t).match(/^\d{1,2}:\d{2}$/) ? t : '';
    p.mealTimes.breakfast = normalize(p.mealTimes.breakfast) || DEFAULT_MEAL_TIMES.breakfast;
    p.mealTimes.lunch = normalize(p.mealTimes.lunch) || DEFAULT_MEAL_TIMES.lunch;
    p.mealTimes.dinner = normalize(p.mealTimes.dinner) || DEFAULT_MEAL_TIMES.dinner;
    p.mealTimes.snack = normalize(p.mealTimes.snack) || DEFAULT_MEAL_TIMES.snack;
    p.lastChecked = p.lastChecked || todayISO();
    write(userId, p);
    return p;
  } catch { write(userId, { mealTimes: { ...DEFAULT_MEAL_TIMES }, lastChecked: todayISO() }); return { mealTimes: { ...DEFAULT_MEAL_TIMES }, lastChecked: todayISO() } }
}
function write(userId, state) { localStorage.setItem(key(userId), JSON.stringify(state)); return state; }

// Get meal times
export function getReminderSettings(userId) { return read(userId); }

// Open clock app to set alarm
// On PC: shows message that feature is Android-only
// On Android: attempts to open native Clock app via URL schemes
function openClockApp(alarmTime, alarmLabel) {
  if (!alarmTime) {
    showToast('No alarm time set', 'info');
    return false;
  }
  
  // On PC: always show message that feature is Android-only
  // Check if running on Android by detecting standalone PWA mode
  const isPWA = 'standalone' in window.navigator && window.navigator.standalone;
  const isLikelyAndroid = isPWA || /Android/i.test(navigator.userAgent);
  
  if (!isLikelyAndroid) {
    // On PC/web: show message that feature is Android-only
    showToast('Alarm clock feature available on Android devices', 'info');
    showToast(`Alarm times: Breakfast 08:00, Lunch 14:00, Dinner 20:00. Open your Android Clock app manually`, 'info');
    return false;
  }
  
  // On Android: attempt to open native Clock app
  const schemes = [
    `clock:${alarmTime}`,
    `intent://alarm#scheduled=${alarmTime}&pis=true;end`,
    `prefs::launcher::com.android.deskclock/com.android.deskclock.AlarmClockActivity`,
  ];
  
  for (const scheme of schemes) {
    try {
      const win = window.open(scheme, '_blank');
      if (win && !win.closed) {
        showToast(`Clock app opened for ${alarmLabel}`, 'success');
        return true;
      }
    } catch (e) {
      continue;
    }
  }
  
  showToast(`Could not open Clock app. Open your Android Clock app manually at: Breakfast 08:00, Lunch 14:00, Dinner 20:00`, 'info');
  return false;
}

// Set all meal alarms
function setAllAlarms(userId) {
  const r = read(userId);
  const { mealTimes } = r;
  const labels = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
  let openedAny = false;
  
  for (const [meal, time] of Object.entries(mealTimes)) {
    if (time) {
      const result = openClockApp(time, labels[meal] || meal);
      if (result) openedAny = true;
    }
  }
  
  if (openedAny) {
    showToast('Clock app opened for selected alarms', 'success');
  } else {
    showToast('Please open your device Clock app manually to set alarms', 'info');
  }
  return openedAny;
}

// Sync reminder data - call when app opens
export function syncReminders(userId) {
  const r = read(userId);
  r.lastChecked = todayISO();
  write(userId, r);
  return r;
}

// Get due status for display
export function getDueStatus(userId) {
  const r = read(userId);
  const now = new Date();
  const nowMin = now.getHours()*60 + now.getMinutes();
  const meals = ['breakfast', 'lunch', 'dinner', 'snack'];
  const due = [];
  
  for (const meal of meals) {
    const timeMin = toMin(r.mealTimes[meal]);
    if (timeMin === null) continue;
    const diff = nowMin - timeMin;
    // Due if past the meal time by more than 30 minutes
    const isPast = diff > 30;
    due.push({
      meal,
      time: r.mealTimes[meal],
      minutesAgo: diff > 0 ? diff : (1440 + diff),
      isPast
    });
  }
  
  return due;
}

function toMin(t) {
  if (!t || !/^\d{1,2}:\d{2}$/.test(String(t))) return null;
  const [h,m] = String(t).split(':').map(Number);
  if (h>23||m>59) return null; return h*60+m;
}

// Export default for easy importing
export default { syncReminders, getDueStatus, setAllAlarms, getReminderSettings, openClockApp, DEFAULT_MEAL_TIMES };
