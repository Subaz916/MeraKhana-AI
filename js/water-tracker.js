import { todayISO, fmtNumber, escapeHtml, showToast } from './app.js';

const KEY = 'mk_ai_water_v1';

function defaults() {
  return {
    goalMl: 2500,
    cupMl: 250,
    wakeTime: '07:00',
    sleepTime: '23:00',
    remindersEnabled: false,
    intervalMin: 120,
    lastNotifiedAt: null,
    lastNotifiedSlot: null,
    ramadanEnabled: false,
    sehriTime: '04:45',
    iftarTime: '18:30',
    schedule: [], // {id,time,label,doneAt,snoozedUntil}
    logs: [] // {id,amountMl,at,date}
  };
}

function loadRaw(userId) {
  try {
    const raw = JSON.parse(localStorage.getItem(`${KEY}_${userId || 'guest'}`) || 'null');
    return { ...defaults(), ...(raw || {}) };
  } catch { return defaults(); }
}
function saveRaw(userId, state) {
  localStorage.setItem(`${KEY}_${userId || 'guest'}`, JSON.stringify(state));
  return state;
}

function uid() { return 'w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,8); }

function syncPushSoon(userId) {
  import('./push.js')
    .then(({ syncWaterPushState }) => syncWaterPushState(userId))
    .catch(() => {});
}

function parseHHMM(s) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(s||'').trim());
  if (!m) return null;
  return { h: Number(m[1]), min: Number(m[2]) };
}
function toMin(hhmm) { const p=parseHHMM(hhmm); return p ? p.h*60+p.min : null; }
function fromMin(mins) {
  const m = ((mins % 1440) + 1440) % 1440;
  const h = Math.floor(m/60), mm = m%60;
  return `${String(h).padStart(2,'0')}:${String(mm).padStart(2,'0')}`;
}
function isToday(dateStr) { return dateStr === todayISO(); }

export function computeWaterGoalMl({ weightKg, activity = 'moderate', climate = 'normal' } = {}) {
  let base = 2000;
  const w = Number(weightKg);
  if (Number.isFinite(w) && w > 20 && w < 300) base = Math.round(w * 33);
  const act = { low: 0, moderate: 350, high: 700 }[activity] ?? 350;
  const clim = { cool: 0, normal: 250, hot: 600 }[climate] ?? 250;
  return Math.max(1500, Math.min(5000, Math.round((base + act + clim) / 50) * 50));
}

function ensureDay(state) {
  const today = todayISO();
  const hadToday = state.logs.some(l => l.date === today) || state.schedule.some(s => s.date === today);
  // Keep logs history but daily totals derive from today. Reset schedule done flags when date changes.
  state.schedule = (state.schedule || []).map(s => ({ ...s, date: today, doneAt: isToday(s.doneDate) ? s.doneAt : null, doneDate: isToday(s.doneDate) ? s.doneDate : null, snoozedUntil: (s.snoozedUntil && String(s.snoozedUntil).startsWith(today)) ? s.snoozedUntil : null }));
  if (!hadToday && state.schedule.length) {
    // regenerate fresh schedule for today with same times
    state.schedule = state.schedule.map(s => ({ ...s, id: s.id || uid(), date: today, doneAt: null, doneDate: null, snoozedUntil: null }));
  }
  return state;
}

export function inFastingWindow(mins, sehriMin, iftarMin) {
  if (sehriMin == null || iftarMin == null) return false;
  if (sehriMin === iftarMin) return false;
  if (sehriMin < iftarMin) return mins > sehriMin && mins < iftarMin;
  return mins > sehriMin || mins < iftarMin;
}

export function buildSchedule({ wakeTime='07:00', sleepTime='23:00', goalMl=2500, cupMl=250, ramadanEnabled=false, sehriTime='04:45', iftarTime='18:30' } = {}) {
  const cup = Math.max(100, Math.round(Number(cupMl) || 250));
  const cups = Math.max(4, Math.min(24, Math.ceil((Number(goalMl) || 2500) / cup)));
  const startWake = toMin(wakeTime) ?? 420;
  let endSleep = toMin(sleepTime) ?? 1380;
  if (endSleep <= startWake) endSleep += 1440;
  const out = [];
  const push = (mins) => out.push({ id: uid(), date: todayISO(), time: fromMin(mins), amountMl: cup, doneAt: null, doneDate: null, snoozedUntil: null });

  if (ramadanEnabled) {
    const sehri = toMin(sehriTime) ?? 285;
    const iftar = toMin(iftarTime) ?? 1110;
    let nightEnd = endSleep;
    if (nightEnd <= iftar) nightEnd += 1440;
    const preStart = Math.max(0, sehri - 120);
    const preCount = Math.max(1, Math.min(cups - 1, 2));
    const postCount = Math.max(1, cups - preCount);
    for (let i = 0; i < preCount; i++) {
      const t = preCount === 1 ? sehri : Math.round(preStart + (i * ((sehri - preStart) / Math.max(1, preCount - 1))));
      push(t);
    }
    for (let i = 0; i < postCount; i++) {
      const t = Math.round(iftar + ((i + 1) * ((nightEnd - iftar) / (postCount + 1))));
      push(t);
    }
    return out.sort((a,b)=>(toMin(a.time)||0)-(toMin(b.time)||0));
  }

  const span = Math.max(60, endSleep - startWake);
  const step = span / cups;
  for (let i=0;i<cups;i++) push(Math.round(startWake + (i * step)));
  return out;
}

export function getWaterState(userId) {
  let s = ensureDay(loadRaw(userId));
  if (!Array.isArray(s.schedule) || s.schedule.length === 0) {
    s.schedule = buildSchedule({ wakeTime: s.wakeTime, sleepTime: s.sleepTime, goalMl: s.goalMl, cupMl: s.cupMl, ramadanEnabled: s.ramadanEnabled, sehriTime: s.sehriTime, iftarTime: s.iftarTime });
  }
  const today = todayISO();
  if (s.schedule.some(x => x.date !== today)) {
    const times = s.schedule.map(x => ({ time: x.time, amountMl: x.amountMl || s.cupMl || 250 }));
    s.schedule = times.map(t => ({ id: uid(), date: today, time: t.time, amountMl: t.amountMl, doneAt: null, doneDate: null, snoozedUntil: null }));
  }
  saveRaw(userId, s);
  return s;
}

export function addWater(userId, amountMl, meta={}) {
  const s = getWaterState(userId);
  const ml = Math.max(10, Math.min(3000, Math.round(Number(amountMl)||0)));
  s.logs.unshift({ id: uid(), amountMl: ml, at: new Date().toISOString(), date: todayISO(), source: meta.source || 'manual' });
  // mark nearest pending schedule slot as done
  if (meta.slotId) {
    const slot = s.schedule.find(x => x.id === meta.slotId);
    if (slot) { slot.doneAt = new Date().toISOString(); slot.doneDate = todayISO(); slot.snoozedUntil = null; }
  } else {
    const now = new Date();
    const nowMin = now.getHours()*60 + now.getMinutes();
    const pending = s.schedule.filter(x => !x.doneAt).map(x => ({x, diff: Math.abs((toMin(x.time)||0)-nowMin)})).sort((a,b)=>a.diff-b.diff)[0];
    if (pending && pending.diff <= 120) { pending.x.doneAt = new Date().toISOString(); pending.x.doneDate = todayISO(); }
  }
  saveRaw(userId, s);
  syncPushSoon(userId);
  return s;
}

export function markSlotDone(userId, slotId) {
  const s = getWaterState(userId);
  const slot = s.schedule.find(x => x.id === slotId);
  if (slot && !slot.doneAt) {
    slot.doneAt = new Date().toISOString(); slot.doneDate = todayISO();
    s.logs.unshift({ id: uid(), amountMl: slot.amountMl || s.cupMl || 250, at: slot.doneAt, date: todayISO(), source: 'schedule' });
    saveRaw(userId, s);
    syncPushSoon(userId);
  }
  return s;
}

export function snoozeSlot(userId, slotId, minutes=15) {
  const s = getWaterState(userId);
  const slot = s.schedule.find(x => x.id === slotId);
  if (slot) {
    const d = new Date(Date.now() + Math.max(5, minutes)*60000);
    slot.snoozedUntil = d.toISOString();
    saveRaw(userId, s);
    syncPushSoon(userId);
  }
  return s;
}

export function updateWaterSettings(userId, patch={}) {
  const s = getWaterState(userId);
  Object.assign(s, patch);
  if (patch.goalMl != null) s.goalMl = Math.max(500, Math.min(6000, Math.round(Number(patch.goalMl)||2500)));
  if (patch.cupMl != null) s.cupMl = Math.max(100, Math.min(1000, Math.round(Number(patch.cupMl)||250)));
  if (patch.intervalMin != null) s.intervalMin = Math.max(30, Math.min(360, Math.round(Number(patch.intervalMin)||120)));
  if (patch.ramadanEnabled != null) s.ramadanEnabled = Boolean(patch.ramadanEnabled);
  if (patch.sehriTime) s.sehriTime = patch.sehriTime;
  if (patch.iftarTime) s.iftarTime = patch.iftarTime;
  if (patch.rebuildSchedule) {
    s.schedule = buildSchedule({ wakeTime: s.wakeTime, sleepTime: s.sleepTime, goalMl: s.goalMl, cupMl: s.cupMl, ramadanEnabled: s.ramadanEnabled, sehriTime: s.sehriTime, iftarTime: s.iftarTime });
  }
  saveRaw(userId, s);
  return s;
}

export function updateWaterSlot(userId, slotId, patch={}) {
  const s = getWaterState(userId);
  const slot = (s.schedule || []).find(x => x.id === slotId);
  if (!slot) return s;
  if (patch.time) {
    const m = parseHHMM(patch.time);
    if (m) slot.time = `${String(m.h).padStart(2,'0')}:${String(m.min).padStart(2,'0')}`;
  }
  if (patch.amountMl != null) slot.amountMl = Math.max(50, Math.min(3000, Math.round(Number(patch.amountMl) || slot.amountMl || s.cupMl || 250)));
  slot.snoozedUntil = null;
  // keep schedule ordered
  s.schedule.sort((a,b)=>(toMin(a.time)||0)-(toMin(b.time)||0));
  saveRaw(userId, s);
  return s;
}

export function addWaterSlot(userId, { time, amountMl } = {}) {
  const s = getWaterState(userId);
  const m = parseHHMM(time);
  if (!m) return s;
  const slot = { id: uid(), date: todayISO(), time: `${String(m.h).padStart(2,'0')}:${String(m.min).padStart(2,'0')}`, amountMl: Math.max(50, Math.min(3000, Math.round(Number(amountMl) || s.cupMl || 250))), doneAt: null, doneDate: null, snoozedUntil: null };
  s.schedule.push(slot);
  s.schedule.sort((a,b)=>(toMin(a.time)||0)-(toMin(b.time)||0));
  saveRaw(userId, s);
  return s;
}

export function deleteWaterSlot(userId, slotId) {
  const s = getWaterState(userId);
  s.schedule = (s.schedule || []).filter(x => x.id !== slotId);
  saveRaw(userId, s);
  return s;
}

export function getTodayWaterMl(userId) {
  const s = getWaterState(userId);
  return s.logs.filter(l => l.date === todayISO()).reduce((sum,l)=>sum + (Number(l.amountMl)||0), 0);
}

async function ensureSw() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    return reg;
  } catch (e) { console.warn('SW register failed', e); return null; }
}

export async function requestWaterNotifications(userId) {
  if (!('Notification' in window)) { showToast('Notifications are not supported in this browser.', 'error'); return 'unsupported'; }
  const perm = await Notification.requestPermission();
  if (perm === 'granted') {
    await ensureSw();
    updateWaterSettings(userId, { remindersEnabled: true });
    try {
      const mod = await import('./reminders.js');
      mod.updateReminderSettings(userId, { masterEnabled: true, waterEnabled: true });
    } catch {}
    showToast('Water reminders enabled.', 'success');
  } else {
    updateWaterSettings(userId, { remindersEnabled: false });
    showToast('Notification permission not granted.', 'warning');
  }
  return perm;
}

async function showReminderNotification(title, body) {
  try {
    const reg = await ensureSw();
    if (reg && reg.showNotification) {
      await reg.showNotification(title, { body, icon: './assets/icons/icon-192.png', badge: './assets/icons/icon-192.png', tag: 'mk-water-reminder', renotify: true, data: { url: './water.html' } });
      return true;
    }
  } catch {}
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification(title, { body }); return true; } catch {}
  }
  return false;
}

export function startWaterScheduler(userId, { onTick } = {}) {
  // Unified scheduler handles water + Sehri/Iftar + meal logs.
  let stop = () => {};
  (async () => {
    try {
      const mod = await import('./reminders.js');
      stop = mod.startReminderScheduler(userId, { onTick: () => { if (onTick) onTick(getWaterState(userId)); } }) || (() => {});
    } catch (e) {
      console.warn('Reminder scheduler failed', e);
    }
  })();
  return () => { try { stop(); } catch {} };
}

export function resetTodayWater(userId) {
  const s = getWaterState(userId);
  const today = todayISO();
  s.logs = s.logs.filter(l => l.date !== today);
  s.schedule = (s.schedule || []).map(x => ({ ...x, doneAt: null, doneDate: null, snoozedUntil: null, date: today }));
  s.lastNotifiedSlot = null;
  saveRaw(userId, s);
  syncPushSoon(userId);
  return s;
}
