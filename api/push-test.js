import { json, options, readJsonBody, safeError, cleanStr } from './_utils.js';
import { adminClient, requireUser } from './_wallet.js';
import { sendWebPush, isDeadSubscription } from './_push.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const user = await requireUser(req);
    const body = await readJsonBody(req);
    const sb = adminClient();
    const { data: rows, error } = await sb
      .from('push_subscriptions')
      .select('*')
      .eq('user_id', user.id)
      .eq('enabled', true);

    if (error) throw error;

    let sent = 0;
    let failed = 0;
    for (const row of (rows || [])) {
      try {
        await sendWebPush(row.subscription, {
          title: cleanStr(body?.title, 120) || 'MeraKhana AI test notification',
          body: cleanStr(body?.body, 300) || 'Background notifications are working.',
          url: cleanStr(body?.url, 120) || './settings.html',
          tag: `mk-test-${Date.now()}`,
          renotify: true
        });
        sent += 1;
      } catch (err) {
        failed += 1;
        if (isDeadSubscription(err)) {
          await sb.from('push_subscriptions').delete().eq('endpoint', row.endpoint);
        }
      }
    }

    return json(res, 200, { ok: true, sent, failed, total: (rows || []).length });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
