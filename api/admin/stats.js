// api/admin/stats.js
// Admin dashboard stats. Requires service-role key for privileged reads.
import { CONFIG } from '../_config.js';
import { json, options, readJsonBody, safeError } from '../_utils.js';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const [usersRes, affsRes, clicksRes, convsRes] = await Promise.all([
      sb.from('profiles').select('id', { count: 'exact', head: true }),
      sb.from('affiliate_profiles').select('id', { count: 'exact', head: true }),
      sb.from('affiliate_clicks').select('id', { count: 'exact', head: true }),
      sb.from('affiliate_conversions').select('commission_amount, status, order_amount')
    ]);

    const usersCount = usersRes.count || 0;
    const affsCount = affsRes.count || 0;
    const clicksCount = clicksRes.count || 0;
    const conversions = convsRes.data || [];

    const totalCommission = conversions.filter(c => c.status === 'verified').reduce((s, c) => s + (c.commission_amount || 0), 0);
    const pendingCommission = conversions.filter(c => c.status === 'pending').reduce((s, c) => s + (c.commission_amount || 0), 0);
    const totalRevenue = conversions.reduce((s, c) => s + (c.order_amount || 0), 0);

    return json(res, 200, {
      ok: true,
      total_users: usersCount,
      active_users: usersCount,
      total_affiliates: affsCount,
      total_clicks: clicksCount,
      total_conversions: conversions.length,
      total_revenue_pkr: totalRevenue,
      total_commission_pkr: totalCommission,
      pending_commission_pkr: pendingCommission
    });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
