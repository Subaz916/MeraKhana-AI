import { json, options, readJsonBody, safeError, cleanStr } from './_utils.js';
import { adminClient, requireUser } from './_wallet.js';

function validTimezone(value) {
  const tz = cleanStr(value, 100) || 'Asia/Karachi';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'Asia/Karachi';
  }
}

function compactReminders(value) {
  const r = value && typeof value === 'object' ? value : {};
  return {
    masterEnabled: Boolean(r.masterEnabled),
    waterEnabled: r.waterEnabled !== false,
    sehriEnabled: r.sehriEnabled !== false,
    iftarEnabled: r.iftarEnabled !== false,
    mealLogEnabled: Boolean(r.mealLogEnabled),
    sehriOffsetMin: Math.max(5, Math.min(120, Number(r.sehriOffsetMin) || 20)),
    mealTimes: {
      breakfast: cleanStr(r.mealTimes?.breakfast, 5),
      lunch: cleanStr(r.mealTimes?.lunch, 5),
      dinner: cleanStr(r.mealTimes?.dinner, 5),
      snack: cleanStr(r.mealTimes?.snack, 5)
    }
  };
}

function compactWater(value) {
  const w = value && typeof value === 'object' ? value : {};
  const schedule = Array.isArray(w.schedule) ? w.schedule.slice(0, 40) : [];
  return {
    remindersEnabled: Boolean(w.remindersEnabled),
    cupMl: Math.max(100, Math.min(2000, Number(w.cupMl) || 250)),
    goalMl: Math.max(500, Math.min(6000, Number(w.goalMl) || 2500)),
    ramadanEnabled: Boolean(w.ramadanEnabled),
    sehriTime: cleanStr(w.sehriTime, 5) || '04:45',
    iftarTime: cleanStr(w.iftarTime, 5) || '18:30',
    schedule: schedule.map(slot => ({
      id: cleanStr(slot?.id, 80),
      time: cleanStr(slot?.time, 5),
      amountMl: Math.max(50, Math.min(3000, Number(slot?.amountMl) || 250)),
      doneAt: cleanStr(slot?.doneAt, 40) || null,
      snoozedUntil: cleanStr(slot?.snoozedUntil, 40) || null
    }))
  };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const user = await requireUser(req);
    const body = await readJsonBody(req);
    const subscription = body?.subscription;
    const endpoint = cleanStr(subscription?.endpoint, 2000);
    const p256dh = cleanStr(subscription?.keys?.p256dh, 500);
    const auth = cleanStr(subscription?.keys?.auth, 500);

    if (!/^https:\/\//i.test(endpoint) || !p256dh || !auth) {
      return json(res, 400, { error: 'Invalid push subscription.', code: 'BAD_REQUEST' });
    }

    const row = {
      user_id: user.id,
      endpoint,
      subscription: { endpoint, keys: { p256dh, auth }, expirationTime: subscription?.expirationTime || null },
      reminders: compactReminders(body?.reminders),
      water: compactWater(body?.water),
      timezone: validTimezone(body?.timezone),
      enabled: body?.enabled !== false,
      updated_at: new Date().toISOString()
    };

    const { error } = await adminClient()
      .from('push_subscriptions')
      .upsert(row, { onConflict: 'endpoint' });

    if (error) throw error;
    return json(res, 200, { ok: true });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
