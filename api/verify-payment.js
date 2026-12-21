// api/verify-payment.js
// AI screenshot check for manual wallet payments (JazzCash / SadaPay / Zindigi / Easypaisa).
// This inspects a screenshot only. It is not bank proof and must not be treated as
// fraud-proof verification. Real verification needs the wallet/bank statement or API.
import { CONFIG } from './_config.js';
import { json, options, readJsonBody, cleanStr, clampNum, assertConfigured, validateImageDataUrl, safeError } from './_utils.js';
import { createClient } from '@supabase/supabase-js';

const SYSTEM_PROMPT = `You are a payment-receipt reader. You only read what is visible in the image.

Rules:
- Never guess. If a value is not clearly visible, return null for that field.
- Read amounts exactly as shown (numbers only, no currency symbol needed).
- Read the recipient/beneficiary name exactly as printed.
- Read the date and time of the transaction. Prefer ISO 8601 with date and time. If only a time is visible, return "HH:MM".
- Recognise Pakistani wallets: JazzCash, SadaPay, Zindigi (ZindigiPay), Easypaisa, and bank transfer receipts.
- is_payment_receipt is true only for a money-transfer/payment success screen or receipt, not for a random photo.
- Return ONLY valid JSON.`;

function buildPrompt(expected) {
  return `Read this payment screenshot and return JSON with this exact shape:
{
  "is_payment_receipt": boolean,
  "payment_app": string | null,
  "amount_pkr": number | null,
  "recipient_name": string | null,
  "sender_name": string | null,
  "transaction_time": string | null,
  "status_text": string | null,
  "transaction_id": string | null,
  "confidence": number,
  "notes": string
}

Context to compare against (do not copy these values unless they are visible in the image):
- Expected amount: PKR ${expected.amount}
- Expected recipient: ${expected.recipient}
- Payment window started: ${expected.windowStart}
- Payment window ends: ${expected.windowEnd}

Rules:
- confidence: 0 to 1, how sure you are that the fields are read correctly.
- status_text: the visible status word, e.g. "Success", "Completed", "Pending", "Failed".
- transaction_time: include the full date and time when visible.
- notes: short note about anything unclear.`;
}

function extractJson(text) {
  if (!text) throw new Error('Empty AI response.');
  let s = String(text).trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try { return JSON.parse(s); } catch {}
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start >= 0 && end > start) return JSON.parse(s.slice(start, end + 1));
  throw new Error('AI returned an unreadable response.');
}

function normName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nameMatches(value, expected) {
  const got = normName(value);
  const want = normName(expected);
  if (!got || !want) return false;
  if (got === want || got.includes(want) || want.includes(got)) return true;
  const wantTokens = want.split(' ').filter(t => t.length > 2);
  const gotTokens = new Set(got.split(' ').filter(Boolean));
  const matched = wantTokens.filter(t => gotTokens.has(t)).length;
  return matched > 0;
}

function parseAmount(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value * 100) / 100;
  const cleaned = String(value).replace(/[^0-9.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function parseTime(value, windowStartIso) {
  const s = cleanStr(value, 80);
  if (!s) return null;

  // ISO 8601 without a timezone: wallet screenshots are Pakistan local time (UTC+5).
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (iso) {
    const [, y, mo, d, hh, mm, ss = '00', zone] = iso;
    const t = Date.parse(`${y}-${mo}-${d}T${String(hh).padStart(2, '0')}:${mm}:${ss}${zone || '+05:00'}`);
    if (!Number.isNaN(t)) return t;
  }

  // DD/MM/YYYY HH:MM (common on wallet screenshots, Pakistan uses day-first)
  let m = s.match(/(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})[ ,T]+(\d{1,2}):(\d{2})/);
  if (m) {
    let [, d, mo, y, hh, mm] = m;
    y = Number(y);
    if (y < 100) y += 2000;
    const t = Date.parse(`${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${mm}:00+05:00`);
    if (!Number.isNaN(t)) return t;
  }

  let t = Date.parse(s);
  if (!Number.isNaN(t)) return t;

  // Time only: assume the same date as the payment window start (PKT, UTC+5).
  m = s.match(/(\d{1,2}):(\d{2})/);
  const start = Date.parse(windowStartIso);
  if (m && !Number.isNaN(start)) {
    const pkt = new Date(start + 5 * 60 * 60 * 1000);
    const ymd = pkt.toISOString().slice(0, 10);
    t = Date.parse(`${ymd}T${String(m[1]).padStart(2, '0')}:${m[2]}:00+05:00`);
    if (!Number.isNaN(t)) return t;
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    assertConfigured('GROQ_API_KEY', CONFIG.GROQ_API_KEY);
    const body = await readJsonBody(req);

    const imageDataUrl = String(body.imageDataUrl || '');
    const expectedAmount = clampNum(body.expected_amount_pkr, 1, 1000000, 0);
    const recipient = cleanStr(body.recipient_name || 'Muhammad Jamil', 80);
    const windowStartIso = cleanStr(body.window_start, 40);
    const windowEndIso = cleanStr(body.window_end, 40);
    const selectedApp = cleanStr(body.payment_app, 40);
    const userId = cleanStr(body.user_id || '', 60);
    const referralCode = cleanStr(body.referral_code || '', 40);

    if (!expectedAmount) return json(res, 400, { error: 'Expected amount is required.', code: 'BAD_REQUEST' });
    if (!recipient) return json(res, 400, { error: 'Expected recipient is required.', code: 'BAD_REQUEST' });

    const start = Date.parse(windowStartIso);
    const end = Date.parse(windowEndIso);
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
      return json(res, 400, { error: 'Invalid payment window.', code: 'BAD_REQUEST' });
    }
    if (end - start > 2 * 60 * 60 * 1000) {
      return json(res, 400, { error: 'Payment window is too long.', code: 'BAD_REQUEST' });
    }

    const valid = validateImageDataUrl(imageDataUrl);
    if (!valid.ok) return json(res, 400, { error: valid.error, code: 'INVALID_IMAGE' });

    const dataUrl = `data:${valid.mime};base64,${valid.base64}`;
    const payload = {
      model: CONFIG.GROQ_MODEL,
      temperature: 0,
      max_tokens: 600,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: buildPrompt({ amount: expectedAmount, recipient, windowStart: windowStartIso, windowEnd: windowEndIso }) },
            { type: 'image_url', image_url: { url: dataUrl } }
          ]
        }
      ]
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 28000);
    let groqRes;
    try {
      groqRes = await fetch(CONFIG.GROQ_ENDPOINT, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${CONFIG.GROQ_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }

    const rawText = await groqRes.text();
    let groqJson = null;
    try { groqJson = JSON.parse(rawText); } catch {}
    if (!groqRes.ok) {
      const msg = groqJson?.error?.message || `Groq API error (${groqRes.status}).`;
      return json(res, groqRes.status === 429 ? 429 : 502, { error: msg, code: 'GROQ_ERROR' });
    }

    const content = groqJson?.choices?.[0]?.message?.content;
    const text = Array.isArray(content) ? content.map(p => p?.text || '').join('\n') : String(content || '');

    let parsed;
    try {
      parsed = extractJson(text);
    } catch {
      return json(res, 502, { error: 'Could not read the payment screenshot. Please upload a clearer image.', code: 'AI_PARSE_ERROR' });
    }

    const amount = parseAmount(parsed.amount_pkr);
    const txnTime = parseTime(parsed.transaction_time, windowStartIso);
    const statusText = cleanStr(parsed.status_text, 40);
    const confidenceRaw = Number(parsed.confidence);

    const amountOk = amount !== null && Math.abs(amount - expectedAmount) <= 1;
    const recipientOk = nameMatches(parsed.recipient_name, recipient);
    const statusOk = statusText ? !/(fail|declin|pending|unpaid|cancel|revers)/i.test(statusText) : true;
    const receiptOk = Boolean(parsed.is_payment_receipt) || (amountOk && recipientOk && statusOk);
    const timeOk = txnTime !== null
      ? (txnTime >= start - 10 * 60 * 1000 && txnTime <= end + 10 * 60 * 1000)
      : (amountOk && recipientOk && statusOk);
    const confidence = Number.isFinite(confidenceRaw) ? Math.max(0, Math.min(1, confidenceRaw)) : 0.5;
    const confidenceOk = confidence >= 0.2;
    const appOk = selectedApp
      ? !parsed.payment_app || normName(parsed.payment_app).includes(normName(selectedApp).replace(/pay$/, '')) || normName(selectedApp).includes(normName(parsed.payment_app))
      : true;

    const checks = {
      receipt: receiptOk,
      amount: amountOk,
      recipient: recipientOk,
      time: timeOk,
      status: statusOk,
      confidence: confidenceOk,
      app: appOk
    };

    const failures = [];
    if (!receiptOk) failures.push('The image does not look like a payment receipt.');
    if (!amountOk) failures.push(`Amount does not match ${expectedAmount} PKR.`);
    if (!recipientOk) failures.push(`Recipient is not "${recipient}".`);
    if (!timeOk) failures.push('Transaction time is missing or outside the payment window.');
    if (!statusOk) failures.push(`Payment status is "${statusText}".`);
    if (!confidenceOk) failures.push('The screenshot is too unclear to verify.');
    if (!appOk) failures.push('The payment app does not match the selected method.');

    const hardChecks = [amountOk, recipientOk, statusOk];
    const softChecks = [receiptOk, timeOk, confidenceOk, appOk];
    const verified = hardChecks.every(Boolean) && softChecks.filter(Boolean).length >= 2;
    if (verified) failures.length = 0;

    // Record affiliate conversion on verified payment (server-side, idempotent)
    if (verified && referralCode) {
      try {
        const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_SERVICE_ROLE_KEY, {
          auth: { autoRefreshToken: false, persistSession: false }
        });
        const { data: affData } = await sb
          .from('affiliate_profiles')
          .select('user_id, commission_rate, total_referrals, active_referrals, total_earned')
          .eq('referral_code', referralCode)
          .maybeSingle();

        if (affData && (!userId || affData.user_id !== userId)) {
          const orderId = cleanStr(body.order_ref || '', 80) || null;
          if (orderId) {
            const { data: existing } = await sb.from('affiliate_conversions').select('id').eq('order_id', orderId).maybeSingle();
            if (existing) {
              // already recorded
            } else {
              const commissionAmount = Math.round((expectedAmount * Number(affData.commission_rate || 10)) / 100);
              const { error: convErr } = await sb.from('affiliate_conversions').insert({
                affiliate_user_id: affData.user_id,
                referred_user_id: userId || null,
                referred_email: cleanStr(body.email || '', 120) || null,
                referral_code: referralCode,
                order_id: orderId,
                commission_amount: commissionAmount,
                order_amount: expectedAmount,
                plan_id: cleanStr(body.plan_id || '', 40) || null,
                plan_name: cleanStr(body.plan_name || '', 80) || null,
                cycle: cleanStr(body.cycle || '', 20) || null,
                status: 'verified',
                verified_at: new Date().toISOString()
              });
              if (!convErr) {
                await sb.from('affiliate_profiles').update({
                  total_referrals: Number(affData.total_referrals || 0) + 1,
                  active_referrals: Number(affData.active_referrals || 0) + 1,
                  total_earned: Number(affData.total_earned || 0) + commissionAmount,
                  updated_at: new Date().toISOString()
                }).eq('user_id', affData.user_id);
              }
            }
          }
        }
      } catch { /* conversion recording failures are non-fatal */ }
    }

    return json(res, 200, {
      ok: true,
      verified,
      verified_by: 'ai_screenshot',
      checks,
      failures,
      extracted: {
        is_payment_receipt: receiptOk,
        payment_app: cleanStr(parsed.payment_app, 60) || null,
        amount_pkr: amount,
        recipient_name: cleanStr(parsed.recipient_name, 80) || null,
        sender_name: cleanStr(parsed.sender_name, 80) || null,
        transaction_time: cleanStr(parsed.transaction_time, 80) || null,
        transaction_time_iso: txnTime !== null ? new Date(txnTime).toISOString() : null,
        status_text: statusText || null,
        transaction_id: cleanStr(parsed.transaction_id, 60) || null,
        confidence,
        notes: cleanStr(parsed.notes, 300) || null
      },
      expected: {
        amount_pkr: expectedAmount,
        recipient,
        window_start: new Date(start).toISOString(),
        window_end: new Date(end).toISOString(),
        payment_app: selectedApp || null
      }
    });
  } catch (err) {
    if (err?.name === 'AbortError') return json(res, 504, { error: 'Payment check timed out. Please try again.', code: 'TIMEOUT' });
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
