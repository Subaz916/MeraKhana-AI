import { randomUUID } from 'node:crypto';
import { json, options, readJsonBody, cleanStr, safeError } from './_utils.js';
import { adminClient, buildWalletView, requireUser } from './_wallet.js';

const DEPOSIT_MIN = 100;
const DEPOSIT_MAX = 1500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function sqlMissing(error) {
  const message = String(error?.message || '');
  return /wallet_deposits|apply_wallet_deposit|relation .* does not exist|function .* does not exist/i.test(message);
}

async function createDeposit(sb, user, body, req) {
  const amount = round2(body.amount_pkr);
  if (!Number.isFinite(amount) || amount < DEPOSIT_MIN || amount > DEPOSIT_MAX) {
    const err = new Error(`Deposit must be between Rs ${DEPOSIT_MIN} and Rs ${DEPOSIT_MAX}.`);
    err.status = 400;
    err.code = 'INVALID_AMOUNT';
    err.expose = true;
    throw err;
  }

  const paymentMethod = cleanStr(body.payment_method || '', 60);
  if (!paymentMethod) {
    const err = new Error('Choose a payment method.');
    err.status = 400;
    err.code = 'BAD_REQUEST';
    err.expose = true;
    throw err;
  }

  let orderRef = cleanStr(body.order_ref || '', 80) || `WD-${randomUUID().slice(0, 8).toUpperCase()}`;
  const existing = await sb.from('wallet_deposits').select('*').eq('user_id', user.id).eq('order_ref', orderRef).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return { ok: true, deposit: existing.data, wallet: await buildWalletView(sb, user, req), existing: true };

  const depositId = UUID_RE.test(cleanStr(body.deposit_id || '', 80)) ? cleanStr(body.deposit_id, 80) : randomUUID();
  const inserted = await sb.from('wallet_deposits').insert({
    id: depositId,
    user_id: user.id,
    order_ref: orderRef,
    amount_pkr: amount,
    payment_method: paymentMethod,
    account_id: cleanStr(body.account_id || '', 60) || null,
    account_number: cleanStr(body.account_number || '', 80) || null,
    account_title: cleanStr(body.account_title || '', 80) || null,
    status: 'pending',
    window_start: cleanStr(body.window_start || '', 40) || null,
    window_end: cleanStr(body.window_end || '', 40) || null,
    created_at: cleanStr(body.created_at || '', 40) || new Date().toISOString(),
    note: cleanStr(body.note || '', 300) || null
  }).select().maybeSingle();

  if (inserted.error) throw inserted.error;
  return { ok: true, deposit: inserted.data, wallet: await buildWalletView(sb, user, req), existing: false };
}

async function confirmDeposit(sb, user, body, req) {
  const status = cleanStr(body.status || body.verification_status || 'verified', 20).toLowerCase() === 'rejected' ? 'rejected' : 'verified';
  let depositId = cleanStr(body.deposit_id || '', 80);
  let orderRef = cleanStr(body.order_ref || '', 80);
  let found = null;

  if (UUID_RE.test(depositId)) {
    found = await sb.from('wallet_deposits').select('id, order_ref').eq('user_id', user.id).eq('id', depositId).maybeSingle();
    if (found.error) throw found.error;
  }
  if (!found?.data && orderRef) {
    found = await sb.from('wallet_deposits').select('id, order_ref').eq('user_id', user.id).eq('order_ref', orderRef).maybeSingle();
    if (found.error) throw found.error;
  }

  depositId = cleanStr(found?.data?.id || '', 80);
  orderRef = orderRef || cleanStr(found?.data?.order_ref || '', 80);

  if (!UUID_RE.test(depositId)) {
    const err = new Error('Deposit request not found.');
    err.status = 400;
    err.code = 'DEPOSIT_NOT_FOUND';
    err.expose = true;
    throw err;
  }

  const { data: result, error } = await sb.rpc('apply_wallet_deposit', {
    p_deposit_id: depositId,
    p_user_id: user.id,
    p_status: status,
    p_verified_by: cleanStr(body.verified_by || '', 60) || null,
    p_note: cleanStr(body.note || '', 300) || null
  });

  if (error) throw error;

  const settled = Array.isArray(result) ? result[0] : result;
  if (!settled || settled.ok === false) {
    const err = new Error(settled?.status === 'insufficient_funds' ? 'Not enough wallet balance.' : 'Deposit could not be updated.');
    err.status = 400;
    err.code = cleanStr(settled?.status || 'DEPOSIT_FAILED', 60).toUpperCase();
    err.expose = true;
    throw err;
  }

  return { ok: true, result: settled, wallet: await buildWalletView(sb, user, req) };
}

async function listDeposits(sb, user) {
  const { data, error } = await sb
    .from('wallet_deposits')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return { ok: true, deposits: data || [] };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);

  try {
    const user = await requireUser(req);
    const sb = adminClient();

    if (req.method === 'GET') {
      return json(res, 200, await listDeposits(sb, user));
    }
    if (req.method !== 'POST') {
      return json(res, 405, { error: 'Method not allowed.' });
    }

    const body = await readJsonBody(req);
    const action = cleanStr(body.action || 'create', 20).toLowerCase();
    if (action === 'confirm') return json(res, 200, await confirmDeposit(sb, user, body, req));
    if (action === 'list') return json(res, 200, await listDeposits(sb, user));
    return json(res, 200, await createDeposit(sb, user, body, req));
  } catch (err) {
    if (sqlMissing(err) || err.code === 'WALLET_SQL_NOT_APPLIED') {
      return json(res, 500, { error: 'Wallet deposits database setup is missing. Run supabase/wallet-payments.sql.', code: 'WALLET_SQL_NOT_APPLIED' });
    }
    const { status, body: errorBody } = safeError(err);
    return json(res, status, errorBody);
  }
}
