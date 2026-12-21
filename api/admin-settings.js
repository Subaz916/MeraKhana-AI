import { json, options, readJsonBody, safeError } from './_utils.js';
import { CONFIG, updateRuntimeConfig } from './_config.js';
import { tokenFromRequest, verifyAdminToken } from './_admin.js';

function maskedKey(value) {
  const key = String(value || '');
  if (!key) return '';
  if (key.length <= 10) return `${key.slice(0, 3)}••••`;
  return `${key.slice(0, 7)}••••${key.slice(-4)}`;
}

function requireAdmin(req) {
  if (verifyAdminToken(tokenFromRequest(req))) return true;
  const error = new Error('Admin login required.');
  error.status = 401;
  error.code = 'UNAUTHORIZED';
  error.expose = true;
  throw error;
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);

  try {
    requireAdmin(req);

    if (req.method === 'GET') {
      return json(res, 200, {
        ok: true,
        groq_api_key: maskedKey(CONFIG.GROQ_API_KEY),
        groq_api_key_set: Boolean(CONFIG.GROQ_API_KEY),
        groq_model: CONFIG.GROQ_MODEL,
        groq_endpoint: CONFIG.GROQ_ENDPOINT
      });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const patch = {};
      if (typeof body.groq_api_key === 'string' && body.groq_api_key.trim()) patch.GROQ_API_KEY = body.groq_api_key.trim();
      if (typeof body.groq_model === 'string' && body.groq_model.trim()) patch.GROQ_MODEL = body.groq_model.trim();
      if (typeof body.groq_endpoint === 'string' && body.groq_endpoint.trim()) patch.GROQ_ENDPOINT = body.groq_endpoint.trim();
      updateRuntimeConfig(patch);
      return json(res, 200, {
        ok: true,
        groq_api_key: maskedKey(CONFIG.GROQ_API_KEY),
        groq_api_key_set: Boolean(CONFIG.GROQ_API_KEY),
        groq_model: CONFIG.GROQ_MODEL,
        groq_endpoint: CONFIG.GROQ_ENDPOINT
      });
    }

    return json(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
