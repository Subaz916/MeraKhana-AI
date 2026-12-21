import { json, options, readJsonBody, cleanStr, clampNum, safeError } from './_utils.js';
import { adminClient, buildWalletView, requireUser } from './_wallet.js';
import { PLANS, walletPriceFor } from '../js/plans.js';

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function sqlMissing(error) {
  const message = String(error?.message || '');
  return /spend_wallet_balance|wallet_plan_payments|wallet_deposits|apply_wallet_deposit|relation .* does not exist|function .* does not exist/i.test(message);
}

async function recordWalletConversion(sb, body, user) {
  const referralCode = cleanStr(body.referral_code || '', 40).toUpperCase();
  if (!referralCode) return;

  const { data: affiliate } = await sb
    .from('affiliate_profiles')
    .select('user_id, commission_rate, total_referrals, active_referrals, total_earned')
    .eq('referral_code', referralCode)
    .maybeSingle();

  if (!affiliate || affiliate.user_id === user.id) return;

  const orderRef = cleanStr(body.order_ref || '', 80);
  if (!orderRef) return;

  const { data: existing } = await sb.from('affiliate_conversions').select('id').eq('order_ref', orderRef).maybeSingle();
  if (existing) return;

  const amount = round2(body.amount_pkr);
  const commission = round2((amount * Number(affiliate.commission_rate || 10)) / 100);
  const inserted = await sb.from('affiliate_conversions').insert({
    affiliate_user_id: affiliate.user_id,
    referred_user_id: user.id,
    referred_email: cleanStr(body.email || user.email || '', 120) || null,
    referral_code: referralCode,
    order_id: orderRef,
    commission_amount: commission,
    order_amount: amount,
    plan_id: cleanStr(body.plan_id || '', 40) || null,
    plan_name: cleanStr(body.plan_name || '', 80) || null,
    cycle: cleanStr(body.cycle || '', 20) || null,
    status: 'verified',
    verified_at: new Date().toISOString()
  });

  if (inserted.error) return;

  await sb.from('affiliate_profiles').update({
    total_referrals: Number(affiliate.total_referrals || 0) + 1,
    active_referrals: Number(affiliate.active_referrals || 0) + 1,
    total_earned: round2(Number(affiliate.total_earned || 0) + commission),
    updated_at: new Date().toISOString()
  }).eq('user_id', affiliate.user_id);
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const body = await readJsonBody(req);
    const user = await requireUser(req);
    const planId = cleanStr(body.plan_id || '', 40);
    const cycle = cleanStr(body.cycle || '', 20) || 'monthly';
    const plan = PLANS.find(p => p.id === planId);
    const amount = plan ? round2(walletPriceFor(plan, cycle)) : 0;
    const submittedAmount = round2(clampNum(body.amount_pkr, 1, 1000000, 0));
    const orderRef = cleanStr(body.order_ref || '', 80);

    if (!plan || !amount) return json(res, 400, { error: 'Choose a valid plan and billing cycle for wallet payment.', code: 'BAD_REQUEST' });
    if (Math.abs(submittedAmount - amount) > 1) {
      return json(res, 400, { error: `Wallet price is Rs ${amount} after the 20% wallet discount.`, code: 'INVALID_AMOUNT' });
    }
    if (!orderRef) return json(res, 400, { error: 'A valid order reference is required.', code: 'BAD_REQUEST' });

    const sb = adminClient();
    const { data: spend, error: spendError } = await sb.rpc('spend_wallet_balance', {
      p_user_id: user.id,
      p_order_ref: orderRef,
      p_amount: amount,
      p_plan_id: planId,
      p_plan_name: plan.name,
      p_cycle: cycle
    });

    if (spendError) {
      if (sqlMissing(spendError)) {
        const err = new Error('Wallet payments database setup is missing. Run supabase/wallet-payments.sql.');
        err.status = 500;
        err.code = 'WALLET_SQL_NOT_APPLIED';
        err.expose = true;
        throw err;
      }
      throw spendError;
    }

    const result = Array.isArray(spend) ? spend[0] : spend;
    if (!result || result.ok === false) {
      const status = result?.status || 'payment_failed';
      if (status === 'insufficient_funds') {
        const needed = round2(Number(result.required_pkr || amount) - Number(result.balance_pkr || 0));
        return json(res, 400, {
          error: `Not enough wallet balance. Deposit at least Rs ${needed}.`,
          code: 'INSUFFICIENT_FUNDS',
          balance_pkr: round2(result.balance_pkr),
          required_pkr: round2(result.required_pkr)
        });
      }
      return json(res, 400, { error: 'Wallet payment could not be completed.', code: status.toUpperCase() });
    }

    if (result.status === 'verified') {
      await recordWalletConversion(sb, { ...body, amount_pkr: amount }, user);
    }

    const wallet = await buildWalletView(sb, user, req);
    return json(res, 200, { ok: true, spend: result, wallet });
  } catch (err) {
    if (sqlMissing(err)) {
      return json(res, 500, { error: 'Wallet payments database setup is missing. Run supabase/wallet-payments.sql.', code: 'WALLET_SQL_NOT_APPLIED' });
    }
    const { status, body: errorBody } = safeError(err);
    return json(res, status, errorBody);
  }
}
