// api/affiliate-click.js
// Record a click on a referral link. Public endpoint (no auth required).
import { json, options, readJsonBody, safeError, cleanStr } from './_utils.js';
import { adminClient } from './_wallet.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const body = await readJsonBody(req);
    const referralCode = cleanStr(body.referral_code || '', 40).toUpperCase();
    const ip = cleanStr(String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || ''), 100);
    const ua = cleanStr(req.headers['user-agent'] || '', 200);

    if (!referralCode) return json(res, 400, { error: 'Referral code is required.', code: 'BAD_REQUEST' });

    const sb = adminClient();
    const profileRes = await sb
      .from('affiliate_profiles')
      .select('user_id, referral_code')
      .eq('referral_code', referralCode)
      .maybeSingle();

    if (profileRes.error) throw profileRes.error;
    if (!profileRes.data) return json(res, 400, { error: 'Referral code not found.', code: 'BAD_REQUEST' });

    const { data, error } = await sb
      .from('affiliate_clicks')
      .insert({
        affiliate_user_id: profileRes.data.user_id,
        referral_code: profileRes.data.referral_code,
        ip_address: ip,
        user_agent: ua,
        clicked_at: new Date().toISOString()
      })
      .select();

    if (error) throw error;

    return json(res, 200, { ok: true, click: data?.[0] || null });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
