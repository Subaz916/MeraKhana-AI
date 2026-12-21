import { json, options, safeError } from './_utils.js';
import { adminClient, buildWalletView, requireUser } from './_wallet.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const user = await requireUser(req);
    const sb = adminClient();
    const wallet = await buildWalletView(sb, user, req);
    return json(res, 200, { ok: true, wallet });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
