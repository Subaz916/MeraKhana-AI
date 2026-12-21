// js/push.js
import { supabase } from './supabase-client.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
}

async function getAccessToken() {
  try {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch { return null; }
}

export async function getPushStatus() {
  const supported = ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);
  if (!supported) return { supported:false, permission:('Notification' in window)?Notification.permission:'unsupported', subscribed:false };
  const reg = await Promise.race([
    navigator.serviceWorker.getRegistration().catch(() => null),
    new Promise(resolve => setTimeout(() => resolve(null), 1200))
  ]);
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  return { supported:true, permission:Notification.permission, subscribed:!!sub, endpoint:sub?.endpoint || null };
}

async function postJson(path, body) {
  const token = await getAccessToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { method:'POST', headers, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
  return reg || await navigator.serviceWorker.register('./sw.js').catch(() => null);
}

export async function syncPushSubscription(reminders, water) {
  const status = await getPushStatus();
  if (!status.supported || status.permission !== 'granted' || !status.subscribed) return { ok:false, skipped:true, reason:'not-subscribed' };
  const reg = await registration();
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (!sub) return { ok:false, skipped:true, reason:'no-subscription' };
  return postJson('/api/push-subscribe', { subscription: sub.toJSON(), reminders, water, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Karachi', enabled: true });
}

export async function syncWaterPushState(userId) {
  try {
    const [{ getReminderSettings }, { getWaterState }] = await Promise.all([
      import('./reminders.js'),
      import('./water-tracker.js')
    ]);
    return await syncPushSubscription(getReminderSettings(userId), getWaterState(userId));
  } catch (err) {
    return { ok:false, skipped:true, reason: err?.message || 'sync-unavailable' };
  }
}

export async function subscribePush(reminders, water) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Push not supported on this browser/device.');
  if (!('Notification' in window)) throw new Error('Notifications not supported.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notification permission not granted.');
  const keyRes = await fetch('/api/push-public-key');
  const keyData = await keyRes.json().catch(() => ({}));
  if (!keyRes.ok || !keyData.publicKey) throw new Error(keyData?.error || 'VAPID public key missing. Set VAPID_PUBLIC_KEY on server.');
  const reg = await navigator.serviceWorker.register('./sw.js');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(keyData.publicKey) });
  }
  await postJson('/api/push-subscribe', { subscription: sub.toJSON(), reminders, water, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Karachi', enabled: true });
  return { ok:true, endpoint: sub.endpoint };
}

export async function unsubscribePush() {
  if (!('serviceWorker' in navigator)) return { ok:true };
  const reg = await navigator.serviceWorker.ready.catch(() => null);
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (!sub) return { ok:true };
  const endpoint = sub.endpoint;
  try { await postJson('/api/push-unsubscribe', { endpoint }); } catch {}
  await sub.unsubscribe().catch(() => {});
  return { ok:true };
}
