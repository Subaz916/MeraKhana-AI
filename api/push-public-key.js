import { json, options } from './_utils.js';
import { vapidPublicKey } from './_push.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });
  const publicKey = vapidPublicKey();
  if (!publicKey) return json(res, 503, { error: 'VAPID public key not configured on the server.', code: 'VAPID_NOT_CONFIGURED' });
  return json(res, 200, { publicKey });
}
