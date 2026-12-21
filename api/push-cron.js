import { json } from './_utils.js';
import { adminClient } from './_wallet.js';
import { sendWebPush, isDeadSubscription, cronSecret } from './_push.js';

function toMin(time) {
  const value = String(time || '');
  if (!/^\d{1,2}:\d{2}$/.test(value)) return null;
  const [hour, minute] = value.split(':').map(Number);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

function inFastingWindow(nowMin, sehriMin, iftarMin) {
  if (sehriMin == null || iftarMin == null || sehriMin === iftarMin) return false;
  if (sehriMin < iftarMin) return nowMin > sehriMin && nowMin < iftarMin;
  return nowMin > sehriMin || nowMin < iftarMin;
}

function localNowParts(timezone) {
  const tz = timezone || 'Asia/Karachi';
  const now = new Date();
  let parts;
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    parts = Object.fromEntries(formatter.formatToParts(now).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  } catch {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    parts = Object.fromEntries(formatter.formatToParts(now).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  }
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    min: Number(parts.hour) * 60 + Number(parts.minute)
  };
}

function due(nowMin, slotMin) {
  return slotMin != null && nowMin >= slotMin && nowMin - slotMin <= 10;
}

function keyFired(lastSent, key) {
  return Boolean(lastSent?.[key]);
}

function sqlMissing(error) {
  const message = String(error?.message || '');
  return /schema cache|does not exist|push_subscriptions|relation /i.test(message);
}

async function processRow(sb, row) {
  const reminders = row.reminders || {};
  const water = row.water || {};
  const { date, min: nowMin } = localNowParts(row.timezone);
  const lastSent = { ...(row.last_sent || {}) };
  const out = [];
  const mark = key => { lastSent[key] = new Date().toISOString(); };

  if (reminders.masterEnabled && reminders.waterEnabled && water.remindersEnabled && Array.isArray(water.schedule)) {
    const sehriMin = toMin(water.sehriTime);
    const iftarMin = toMin(water.iftarTime);
    const fastingNow = water.ramadanEnabled && inFastingWindow(nowMin, sehriMin, iftarMin);
    if (!fastingNow) {
      for (const slot of water.schedule) {
        const slotMin = toMin(slot.time);
        if (!slot.id || slotMin == null || slot.doneAt) continue;
        if (water.ramadanEnabled && inFastingWindow(slotMin, sehriMin, iftarMin)) continue;
        if (slot.snoozedUntil && Date.parse(slot.snoozedUntil) > Date.now()) continue;
        const key = `water_${date}_${slot.id}_${slot.time}`;
        if (!keyFired(lastSent, key) && due(nowMin, slotMin)) {
          out.push({
            key,
            payload: {
              title: 'Water reminder',
              body: `Time to drink water (${Number(slot.amountMl) || Number(water.cupMl) || 250} ml).`,
              url: './water.html',
              tag: key,
              renotify: true
            }
          });
          break;
        }
      }
    }
  }

  if (reminders.masterEnabled && water.ramadanEnabled) {
    const sehriMin = toMin(water.sehriTime);
    const iftarMin = toMin(water.iftarTime);
    const offset = Math.max(5, Number(reminders.sehriOffsetMin) || 20);
    if (reminders.sehriEnabled && sehriMin != null) {
      const before = Math.max(0, sehriMin - offset);
      const keyBefore = `sehri_before_${date}_${water.sehriTime}`;
      if (!keyFired(lastSent, keyBefore) && due(nowMin, before)) {
        out.push({ key: keyBefore, payload: { title: 'Sehri reminder', body: `Sehri ends at ${water.sehriTime}. Drink water and log meal.`, url: './water.html', tag: keyBefore, renotify: true } });
      }
      const keyEnd = `sehri_end_${date}_${water.sehriTime}`;
      if (!keyFired(lastSent, keyEnd) && due(nowMin, sehriMin)) {
        out.push({ key: keyEnd, payload: { title: 'Sehri time ending', body: `Sehri end time (${water.sehriTime}) reached.`, url: './water.html', tag: keyEnd, renotify: true } });
      }
    }
    if (reminders.iftarEnabled && iftarMin != null) {
      const key = `iftar_${date}_${water.iftarTime}`;
      if (!keyFired(lastSent, key) && due(nowMin, iftarMin)) {
        out.push({ key, payload: { title: 'Iftar reminder', body: `Iftar time (${water.iftarTime}). Break fast and log your meal.`, url: './diary.html?meal=dinner', tag: key, renotify: true } });
      }
    }
  }

  if (reminders.masterEnabled && reminders.mealLogEnabled) {
    const labels = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
    for (const [meal, time] of Object.entries(reminders.mealTimes || {})) {
      const mealMin = toMin(time);
      if (mealMin == null) continue;
      const key = `meal_${date}_${meal}_${time}`;
      if (!keyFired(lastSent, key) && due(nowMin, mealMin)) {
        out.push({ key, payload: { title: `Log your ${labels[meal] || meal}`, body: `Reminder: add your ${labels[meal] || meal} to Food Diary.`, url: `./diary.html?meal=${encodeURIComponent(meal)}`, tag: key, renotify: true } });
      }
    }
  }

  let sent = 0;
  let failed = 0;
  let deleted = false;
  for (const item of out.slice(0, 3)) {
    try {
      await sendWebPush(row.subscription, item.payload);
      mark(item.key);
      sent += 1;
    } catch (err) {
      failed += 1;
      if (isDeadSubscription(err)) {
        await sb.from('push_subscriptions').delete().eq('endpoint', row.endpoint);
        deleted = true;
        break;
      }
    }
  }

  if (sent && !deleted) {
    const entries = Object.entries(lastSent).slice(-300);
    const { error } = await sb
      .from('push_subscriptions')
      .update({ last_sent: Object.fromEntries(entries), updated_at: new Date().toISOString() })
      .eq('endpoint', row.endpoint);
    if (error) throw error;
  }

  return { sent, failed, deleted };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return json(res, 204, {});
  if (req.method !== 'GET' && req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const expected = cronSecret();
    const auth = String(req.headers?.authorization || '');
    const rawUrl = req.url || '/api/push-cron';
    const url = new URL(rawUrl.startsWith('http') ? rawUrl : `http://${req.headers?.host || 'localhost'}${rawUrl}`);
    const qSecret = String(url.searchParams.get('secret') || '');
    const vercelCron = /vercel-cron\/1\.0/i.test(String(req.headers?.['user-agent'] || '')) && Boolean(req.headers?.['x-vercel-cron-schedule']);
    if (expected && auth !== `Bearer ${expected}` && qSecret !== expected && !vercelCron) {
      return json(res, 401, { error: 'Unauthorized.' });
    }

    const sb = adminClient();
    const { data: rows, error } = await sb
      .from('push_subscriptions')
      .select('*')
      .eq('enabled', true)
      .limit(1000);

    if (error) {
      if (sqlMissing(error)) {
        return json(res, 500, { error: 'Push table missing. Run supabase/push-subscriptions.sql in Supabase.', code: 'PUSH_SQL_NOT_APPLIED' });
      }
      throw error;
    }

    let sent = 0;
    let failed = 0;
    let deleted = 0;
    for (const row of (rows || [])) {
      const result = await processRow(sb, row);
      sent += result.sent || 0;
      failed += result.failed || 0;
      deleted += result.deleted ? 1 : 0;
    }

    return json(res, 200, { ok: true, processed: (rows || []).length, sent, failed, deleted, at: new Date().toISOString() });
  } catch (err) {
    const status = err?.status || 500;
    const message = status < 500 ? String(err?.message || 'Request failed.') : 'Background reminder tick failed.';
    return json(res, status, { error: message, code: err?.code || 'ERROR' });
  }
}
