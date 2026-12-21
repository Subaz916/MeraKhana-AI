import { createHmac, timingSafeEqual } from 'node:crypto';
import { CONFIG } from './_config.js';

const SECRET = String(CONFIG.ADMIN_SESSION_SECRET || 'merakhana-admin-local');
const TOKEN_MS = 8 * 60 * 60 * 1000;

function encode(value) {
  return Buffer.from(value).toString('base64url');
}

function sign(payload) {
  const body = encode(JSON.stringify(payload));
  const signature = createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function createAdminToken() {
  const now = Date.now();
  return sign({ role: 'admin', iat: now, exp: now + TOKEN_MS });
}

export function verifyAdminToken(token) {
  const value = String(token || '');
  const parts = value.split('.');
  if (parts.length !== 2) return false;
  const [body, signature] = parts;
  const expected = createHmac('sha256', SECRET).update(body).digest('base64url');
  const got = Buffer.from(signature);
  const want = Buffer.from(expected);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return false;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return payload.role === 'admin' && Number(payload.exp) > Date.now();
  } catch {
    return false;
  }
}

export function tokenFromRequest(req) {
  const header = String(req?.headers?.authorization || '');
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}
