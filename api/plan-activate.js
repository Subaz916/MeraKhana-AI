import { json, options, readJsonBody, cleanStr, clampNum, safeError } from './_utils.js';
import { adminClient, requireUser } from './_wallet.js';
import { PLANS } from '../js/plans.js';

function sqlMissing(error) {
  const message = String(error?.message || '');
  return /plan_activations|schema cache/i.test(message);
}

function isoOrNow(value) {
  const parsed = Date.parse(String(value || ''));
  return Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();
}

function expiryFrom(startIso, cycle) {
  if (cycle === 'lifetime') return null;
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start);
  if (cycle === 'weekly') end.setDate(end.getDate() + 7);
  else if (cycle === 'yearly') end.setDate(end.getDate() + 365);
  else end.setDate(end.getDate() + 30);
  return end.toISOString();
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const user = await requireUser(req);
    const body = await readJsonBody(req);
    const orderRef = cleanStr(body.order_ref || '', 80);
    const planId = cleanStr(body.plan_id || '', 40);
    const cycle = cleanStr(body.cycle || 'monthly', 20) || 'monthly';
    const plan = PLANS.find(p => p.id === planId);
    const validCycle = ['weekly', 'monthly', 'yearly', 'lifetime'].includes(cycle);
    const amount = clampNum(body.amount_pkr, 0, 1000000, 0);
    const source = body.source === 'wallet' ? 'wallet' : 'screenshot';

    if (!orderRef) return json(res, 400, { error: 'A valid order reference is required.', code: 'BAD_REQUEST' });
    if (!plan || !validCycle) return json(res, 400, { error: 'Choose a valid plan and billing cycle.', code: 'BAD_REQUEST' });
    if (amount <= 0) return json(res, 400, { error: 'A valid payment amount is required.', code: 'BAD_REQUEST' });

    const sb = adminClient();
    const existing = await sb
      .from('plan_activations')
      .select('id, status, order_ref, plan_id, cycle, amount_pkr, source, created_at, verified_at, expires_at, method, transaction_id, note')
      .eq('user_id', user.id)
      .eq('order_ref', orderRef)
      .maybeSingle();

    if (existing.error) {
      if (sqlMissing(existing.error)) {
        return json(res, 500, { error: 'Account plan database setup is missing. Run supabase/plan-activations.sql.', code: 'PLAN_SQL_NOT_APPLIED' });
      }
      throw existing.error;
    }
    if (existing.data) return json(res, 200, { ok: true, existing: true, activation: existing.data });

    const createdAt = isoOrNow(body.created_at);
    const verifiedAt = isoOrNow(body.verified_at);
    const row = {
      user_id: user.id,
      order_ref: orderRef,
      plan_id: plan.id,
      plan_name: plan.name,
      cycle,
      amount_pkr: Math.round(amount * 100) / 100,
      status: 'verified',
      source,
      method: cleanStr(body.method || 'Payment', 80) || 'Payment',
      transaction_id: cleanStr(body.transaction_id || '', 80) || null,
      note: cleanStr(body.note || '', 300) || null,
      created_at: createdAt,
      verified_at: verifiedAt,
      expires_at: expiryFrom(verifiedAt, cycle),
      cancelled_at: null
    };

    const { error } = await sb
      .from('plan_activations')
      .upsert(row, { onConflict: 'user_id,order_ref', ignoreDuplicates: true });

    if (error) {
      if (sqlMissing(error)) {
        return json(res, 500, { error: 'Account plan database setup is missing. Run supabase/plan-activations.sql.', code: 'PLAN_SQL_NOT_APPLIED' });
      }
      throw error;
    }
    return json(res, 200, { ok: true, existing: false, activation: row });
  } catch (err) {
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
