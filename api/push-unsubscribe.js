import { json, options, readJsonBody, safeError, cleanStr } from './_utils.js';
import { adminClient, requireUser } from './_wallet.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const user = await requireUser(req);
    const body = await readJsonBody(req);
    const endpoint = cleanStr(body?.endpoint || body?.subscription?.endpoint, 2000);
    if (!endpoint) return json(res, 400, { error: 'Missing endpoint.', code: 'BAD_REQUEST' });

    const { error } = await adminClient()
      .from('push_subscriptions')
      .delete()
      .eq('user_id', user.id)
      .eq('endpoint', endpoint);

    if (error) throw error;
    return json(res, 200, { ok: true });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
