// api/admin/affiliates.js
// Admin affiliate list. Requires service-role key.
import { CONFIG } from '../_config.js';
import { json, options, safeError } from '../_utils.js';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const { data, error } = await sb
      .from('affiliate_profiles')
      .select('*, profiles(email, full_name, created_at)')
      .order('created_at', { ascending: false });

    if (error) throw error;

    return json(res, 200, { ok: true, affiliates: data || [] });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
