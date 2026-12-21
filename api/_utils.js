// api/_utils.js
import { CONFIG } from './_config.js';

export function json(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS, GET');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.end(JSON.stringify(body));
}

export function options(res) {
  res.status(204);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS, GET');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.end();
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8') || '{}';
  try { return JSON.parse(raw); } catch { throw new Error('Invalid JSON body.'); }
}

export function assertConfigured(name, value) {
  if (!value || String(value).includes('YOUR_') || String(value).includes('_HERE')) {
    const err = new Error(`${name} is not configured. Add it in api/_config.js.`);
    err.status = 500;
    err.code = 'NOT_CONFIGURED';
    throw err;
  }
}

export function cleanStr(v, max = 300) {
  return String(v ?? '').trim().slice(0, max);
}

export function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const base64 = m[2].replace(/\s/g, '');
  const bytes = Buffer.byteLength(base64, 'base64');
  return { mime, base64, bytes };
}

export function validateImageDataUrl(dataUrl) {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return { ok: false, error: 'Invalid image data. Please upload a JPG, PNG, or WEBP image.' };
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
  if (!allowed.includes(parsed.mime)) return { ok: false, error: 'Unsupported image type. Use JPG, PNG, or WEBP.' };
  if (parsed.bytes > CONFIG.MAX_IMAGE_BYTES) {
    return { ok: false, error: `Image is too large (${(parsed.bytes / (1024 * 1024)).toFixed(2)} MB). Max ${(CONFIG.MAX_IMAGE_BYTES / (1024 * 1024)).toFixed(0)} MB.` };
  }
  if (parsed.bytes < 1024) return { ok: false, error: 'Image file is too small or corrupted.' };
  return { ok: true, ...parsed };
}

export function safeError(err) {
  const status = err.status || 500;
  const message = err.expose ? err.message : (status < 500 ? err.message : 'Something went wrong. Please try again.');
  return { status, body: { error: message, code: err.code || 'ERROR' } };
}

export function round1(n) { return Math.round((Number(n) || 0) * 10) / 10; }
export function round0(n) { return Math.round(Number(n) || 0); }

export const KCAL_RECONCILE_VARIANCE_PCT = 15;
export const KCAL_RECONCILE_MIN_DIFF = 15;

export function calcKcalFromMacros(macros = {}) {
  const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const p = num(macros.protein_g);
  const c = num(macros.carbs_g);
  const f = num(macros.fat_g);
  if (p === null && c === null && f === null) return null;
  const protein = Math.max(0, p || 0);
  const carbs = Math.max(0, c || 0);
  const fat = Math.max(0, f || 0);
  const fiberRaw = num(macros.fiber_g);
  const fiber = fiberRaw === null ? 0 : Math.min(carbs, Math.max(0, fiberRaw));
  const alcohol = Math.max(0, num(macros.alcohol_g) || 0);
  const availableCarbs = Math.max(0, carbs - fiber);
  return 4 * protein + 4 * availableCarbs + 9 * fat + 2 * fiber + 7 * alcohol;
}

export function reconcileKcal(reportedKcal, macros = {}) {
  const reported = (reportedKcal === null || reportedKcal === undefined || reportedKcal === '' || !Number.isFinite(Number(reportedKcal)))
    ? null
    : Number(reportedKcal);
  const fromMacrosRaw = calcKcalFromMacros(macros);
  const fromMacros = fromMacrosRaw === null ? null : round1(fromMacrosRaw);
  const hasAllMacros = ['protein_g', 'carbs_g', 'fat_g'].every(k => macros[k] !== null && macros[k] !== undefined && macros[k] !== '' && Number.isFinite(Number(macros[k])));
  if (reported === null && fromMacros === null) return { kcal: null, reported: null, fromMacros: null, variancePct: null, method: 'none' };
  if (reported === null) return { kcal: fromMacros, reported: null, fromMacros, variancePct: null, method: 'atwater' };
  if (!hasAllMacros || fromMacros === null) return { kcal: round1(reported), reported: round1(reported), fromMacros, variancePct: null, method: 'reported' };
  const diff = Math.abs(reported - fromMacros);
  const variancePct = reported > 0 ? round1((diff / reported) * 100) : (diff > 0 ? 100 : 0);
  if (reported === 0 && fromMacros === 0) return { kcal: 0, reported: 0, fromMacros: 0, variancePct: 0, method: 'reported' };
  if (variancePct > KCAL_RECONCILE_VARIANCE_PCT && diff > KCAL_RECONCILE_MIN_DIFF) {
    return { kcal: fromMacros, reported: round1(reported), fromMacros, variancePct, method: 'reconciled' };
  }
  return { kcal: round1(reported), reported: round1(reported), fromMacros, variancePct, method: 'reported' };
}
