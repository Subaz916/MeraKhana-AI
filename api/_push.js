import webpush from 'web-push';
import { CONFIG } from './_config.js';

export function pushConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY || CONFIG.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY || CONFIG.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || CONFIG.VAPID_SUBJECT || 'mailto:admin@example.com';
  return { publicKey, privateKey, subject };
}

export function vapidPublicKey() {
  return pushConfig().publicKey || '';
}

export function ensureVapid() {
  const { publicKey, privateKey, subject } = pushConfig();
  if (!publicKey || !privateKey) {
    const err = new Error('VAPID keys are not configured on the server.');
    err.status = 503;
    err.code = 'VAPID_NOT_CONFIGURED';
    err.expose = true;
    throw err;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return { publicKey, subject };
}

export function cronSecret() {
  return process.env.CRON_SECRET || CONFIG.CRON_SECRET || '';
}

export function isDeadSubscription(err) {
  const code = err?.statusCode || err?.status;
  return code === 404 || code === 410;
}

export async function sendWebPush(subscription, payload) {
  ensureVapid();
  return webpush.sendNotification(subscription, JSON.stringify(payload));
}
