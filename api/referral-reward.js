import { json, options, readJsonBody, safeError, cleanStr } from './_utils.js';
import { adminClient, buildWalletView, ensureAffiliateProfile, requireUser, SIGNUP_BONUS_PKR, TRIAL_DAYS } from './_wallet.js';

const REASONS = {
  invalid_code: { status: 400, error: 'Referral code not found.' },
  self_referral: { status: 400, error: 'You cannot use your own referral code.' },
  invalid_user: { status: 401, error: 'Sign in again before claiming a referral bonus.' },
  invalid_request: { status: 400, error: 'A valid referral code is required.' }
};

function errorFor(status, reason) {
  const err = new Error(reason || 'Could not apply referral reward.');
  err.status = status;
  err.code = reason || 'REWARD_FAILED';
  err.expose = true;
  return err;
}

async function grantWelcomeBonus(sb, user) {
  const now = new Date();
  const trialEnd = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  const { data: walletRow, error: wErr } = await sb.from('wallets').select('*').eq('user_id', user.id).maybeSingle();
  if (wErr) throw wErr;

  if (walletRow?.referral_bonus_claimed) {
    return { granted: false, status: 'already_rewarded' };
  }

  const base = {
    user_id: user.id,
    referral_bonus_claimed: true,
    referral_code_used: walletRow?.referral_code_used || null,
    trial_started_at: walletRow?.trial_started_at || nowIso,
    trial_ends_at: walletRow?.trial_ends_at || trialEnd,
    first_paid_plan_free_available: walletRow?.first_paid_plan_free_claimed ? false : true,
    updated_at: nowIso
  };
  if (!walletRow) {
    base.balance_pkr = SIGNUP_BONUS_PKR;
    base.created_at = nowIso;
    const ins = await sb.from('wallets').insert(base);
    if (ins.error) throw ins.error;
  } else {
    base.balance_pkr = Math.max(0, Number(walletRow.balance_pkr || 0) + SIGNUP_BONUS_PKR);
    const upd = await sb.from('wallets').update(base).eq('user_id', user.id).eq('referral_bonus_claimed', false);
    if (upd.error) throw upd.error;
  }

  const tx = await sb.from('wallet_transactions').insert({
    user_id: user.id,
    type: 'credit',
    amount_pkr: SIGNUP_BONUS_PKR,
    title: 'Welcome bonus',
    note: `Signup bonus + ${TRIAL_DAYS}-day trial activated.`,
    status: 'completed',
    created_at: nowIso,
    meta: { source: 'welcome_no_code' }
  });
  if (tx.error) {
    // non-fatal if tx table differs; wallet already credited
  }

  return { granted: true, status: 'welcome_bonus' };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    const body = await readJsonBody(req);
    const referralCode = cleanStr(body.referral_code || '', 40).toUpperCase();
    const user = await requireUser(req);
    const sb = adminClient();
    await ensureAffiliateProfile(sb, user);

    let reward;
    if (!referralCode) {
      reward = await grantWelcomeBonus(sb, user);
    } else {
      const { data, error } = await sb.rpc('apply_wallet_referral_reward', {
        p_referral_code: referralCode,
        p_referred_user: user.id
      });
      if (error) throw error;

      reward = Array.isArray(data) ? data[0] : data;
      if (!reward) throw errorFor(500, 'reward_failed');
      if (!reward.granted && reward.status !== 'already_rewarded') {
        const mapped = REASONS[reward.status] || { status: 400, error: 'Referral reward could not be applied.' };
        throw errorFor(mapped.status, reward.status);
      }
    }

    const wallet = await buildWalletView(sb, user, req);
    return json(res, 200, { ok: true, granted: !!reward.granted, reward, wallet });
  } catch (err) {
    const mapped = REASONS[err.code];
    if (mapped) {
      return json(res, mapped.status, { error: mapped.error, code: err.code });
    }
    const { status, body: errorBody } = safeError(err);
    return json(res, status, errorBody);
  }
}
