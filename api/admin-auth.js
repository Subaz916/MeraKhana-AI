import { json, options, readJsonBody, safeError } from './_utils.js';
import { CONFIG } from './_config.js';
import { createAdminToken, tokenFromRequest, verifyAdminToken } from './_admin.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);

  try {
    if (req.method === 'GET') {
      if (!verifyAdminToken(tokenFromRequest(req))) return json(res, 401, { error: 'Admin login required.', code: 'UNAUTHORIZED' });
      return json(res, 200, { ok: true, role: 'admin' });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const password = String(body.password || '');
      if (password !== String(CONFIG.ADMIN_PASSWORD || '')) {
        return json(res, 401, { error: 'Incorrect admin password.', code: 'BAD_PASSWORD' });
      }
      return json(res, 200, { ok: true, token: createAdminToken(), expires_in_seconds: 8 * 60 * 60 });
    }

    return json(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
