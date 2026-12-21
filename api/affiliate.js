import { json, options, safeError } from './_utils.js';
import { adminClient, ensureAffiliateProfile, requireUser } from './_wallet.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const user = await requireUser(req);
    const sb = adminClient();
    const profile = await ensureAffiliateProfile(sb, user);

    const [clickRes, convRes] = await Promise.all([
      sb.from('affiliate_clicks').select('id', { count: 'exact', head: true }).eq('affiliate_user_id', user.id),
      sb.from('affiliate_conversions').select('*').eq('affiliate_user_id', user.id).order('created_at', { ascending: false })
    ]);

    if (clickRes.error) throw clickRes.error;
    if (convRes.error) throw convRes.error;

    const conversions = convRes.data || [];
    const totalClicks = clickRes.count || 0;
    const pendingCommission = conversions
      .filter(c => c.status === 'pending')
      .reduce((sum, c) => sum + (Number(c.commission_amount) || 0), 0);
    const verifiedCommission = conversions
      .filter(c => c.status === 'verified' || c.status === 'paid')
      .reduce((sum, c) => sum + (Number(c.commission_amount) || 0), 0);

    const stats = {
      ...profile,
      total_clicks: totalClicks,
      total_conversions: conversions.length,
      pending_commission: pendingCommission,
      verified_commission: verifiedCommission,
      conversion_rate: totalClicks > 0 ? Math.round((conversions.length / totalClicks) * 100) : 0,
      conversions
    };

    return json(res, 200, { ok: true, profile, stats });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
