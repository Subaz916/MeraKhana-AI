// api/analyze-food.js
import { CONFIG } from './_config.js';
import { json, options, readJsonBody, assertConfigured, validateImageDataUrl, cleanStr, safeError } from './_utils.js';

const SYSTEM_PROMPT = `You are a food-only vision analyst for a nutrition tracking app.

Your job: analyze the image and determine if it contains identifiable FOOD or DRINK intended for consumption.

Hard rules:
- FOOD-ONLY. If the image is not identifiable food/drink, set is_food=false.
- Never identify medicines, supplements, pills, packaging alone, people, animals, objects, or scenes as food.
- Do not invent ingredients that cannot be visually supported.
- If uncertain, say so clearly and lower confidence.
- For mixed dishes, list visible components and pick the dominant dish as food_name.
- Estimate serving size in grams from visual cues; if uncertain give a reasonable range midpoint and lower confidence.
- Portion estimation must be systematic: use plate/bowl size as scale (dinner plate ~25 cm wide, small plate ~19 cm, serving bowl ~15 cm wide and ~7 cm deep, tablespoon ~15 ml, cup ~240 ml, human hand palm ~90 g cooked meat). Judge how full the plate/bowl is and its depth, count pieces, and multiply by typical cooked weights: chapati/roti 40 g each, paratha 70 g, naan 90 g, samosa 60 g, pakora 20 g each, seekh kebab 45 g each, tikka piece 35 g, boiled egg 50 g, bread slice 30 g, cooked rice 1 cup (240 ml, heaped) ≈ 160 g, cooked daal/curry 1 cup ≈ 200 g, bone-in chicken piece ≈ 120 g, cooked meat slice ≈ 30 g. Always estimate COOKED weight as eaten. In serving_description state the basis, e.g. "2 chapatis (80 g) + chicken karahi (180 g) on a 25 cm plate".
- If the photo shows more than one food (e.g. biryani + salad + raita, or chapati + karahi + drink), fill items[] with one entry per distinct food with its own estimated weight, and make portion_estimate_grams equal the SUM of the item weights. This per-item breakdown is what makes the calorie total accurate, so do not lump visibly separate foods into one item.
- Be especially careful with Pakistani/South Asian foods (biryani, pulao, nihari, haleem, daal, chapati/roti, paratha, karahi, kebab, tikka, samosa, pakora, chana) but also recognize international foods.
- Return ONLY valid JSON. No markdown, no explanation.`;

function buildUserPrompt() {
  return `Analyze this image and return JSON with this exact shape:
{
  "is_food": boolean,
  "is_liquid": boolean,
  "food_name": string,
  "food_name_local": string | null,
  "category": string,
  "cuisine": string | null,
  "ingredients": string[],
  "portion_estimate_grams": number,
  "portion_estimate_ml": number | null,
  "serving_unit": "g" | "ml",
  "serving_description": string,
  "cooking_method": string | null,
  "confidence": number,
  "multiple_items": boolean,
  "items": [{"name": string, "estimated_grams": number, "estimated_ml": number | null, "serving_unit": "g" | "ml"}],
  "notes": string,
  "reasoning_brief": string
}

Rules for values:
- confidence: 0 to 1.
- is_liquid: true for drinks/liquids (water, juice, milk, tea, coffee, lassi, smoothie, shake, soda, soft drink, soup, broth). false for solid foods.
- For LIQUIDS: serving_unit="ml". portion_estimate_ml must be a reasonable ml value; prefer common sizes 100,150,200,250,300,330,350,500,750,1000,1500,2000. Set portion_estimate_grams equal to portion_estimate_ml (for nutrition lookup approximation). serving_description must include ml (example: "250 ml glass").
- For SOLIDS: serving_unit="g", portion_estimate_ml=null, portion_estimate_grams integer grams > 0.
- ingredients: visible/likely core ingredients only; max 10.
- items: one entry per distinct visible food/drink with its own estimated_grams (or estimated_ml for drinks). The item weights MUST sum to the total portion (within 10%); if they do not, adjust the total to match the sum of items.
- portion_estimate_grams must be the COOKED weight as served/eaten, not raw ingredient weight.
- If not food: set is_food=false, food_name="", ingredients=[], portion_estimate_grams=0, portion_estimate_ml=null, serving_unit="g", confidence=0, and explain in notes.
- notes should mention uncertainty when relevant.`;
}

function extractJson(text) {
  if (!text) throw new Error('Empty AI response.');
  let s = String(text).trim();
  // strip code fences
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  // direct parse
  try { return JSON.parse(s); } catch {}
  // find first JSON object
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const slice = s.slice(start, end + 1);
    return JSON.parse(slice);
  }
  throw new Error('AI returned an unreadable response.');
}

function snapLiquidMl(value) {
  const common = [100,150,200,250,300,330,350,500,750,1000,1500,2000];
  const n = Math.max(30, Math.min(3000, Math.round(Number(value) || 250)));
  let best = common[0], bestDiff = Infinity;
  for (const c of common) { const d = Math.abs(c - n); if (d < bestDiff) { bestDiff = d; best = c; } }
  return bestDiff <= 40 ? best : Math.round(n / 10) * 10;
}

function looksLikeLiquid(text='') {
  const t = String(text).toLowerCase();
  return /(water|juice|milk|tea|coffee|lassi|shake|smoothie|soda|soft drink|cola|drink|beverage|soup|broth|yogurt drink|ayran|sharbat|lemonade|milkshake|chai|kahwa|kefir)/.test(t);
}

function normalizeResult(raw) {
  const isFood = Boolean(raw?.is_food);
  if (!isFood) {
    return {
      is_food: false,
      is_liquid: false,
      food_name: '',
      food_name_local: null,
      category: '',
      cuisine: null,
      ingredients: [],
      portion_estimate_grams: 0,
      portion_estimate_ml: null,
      serving_unit: 'g',
      serving_description: '',
      cooking_method: null,
      confidence: 0,
      multiple_items: false,
      items: [],
      notes: cleanStr(raw?.notes || 'This image does not appear to contain identifiable food. Please upload a food image.', 300),
      reasoning_brief: cleanStr(raw?.reasoning_brief || '', 200)
    };
  }
  const conf = Math.max(0, Math.min(1, Number(raw.confidence) || 0));
  const name = cleanStr(raw.food_name, 120) || 'Unknown food';
  const category = cleanStr(raw.category, 60) || 'Food';
  const liquidHint = Boolean(raw?.is_liquid) || /liquid|drink|beverage/.test(String(raw?.category||'').toLowerCase()) || looksLikeLiquid(name) || looksLikeLiquid(category);
  let servingUnit = (String(raw?.serving_unit || '').toLowerCase() === 'ml' || liquidHint) ? 'ml' : 'g';
  let ml = null;
  let grams = Math.max(1, Math.min(5000, Math.round(Number(raw.portion_estimate_grams) || 0)));

  if (servingUnit === 'ml') {
    ml = snapLiquidMl(raw.portion_estimate_ml ?? raw.portion_estimate_grams ?? 250);
    grams = ml; // density approximation for nutrition lookup/storage
    servingUnit = 'ml';
  } else {
    grams = grams || 150;
    ml = null;
  }

  const ingredients = Array.isArray(raw.ingredients)
    ? raw.ingredients.map(x => cleanStr(x, 60)).filter(Boolean).slice(0, 10)
    : [];
  const items = Array.isArray(raw.items)
    ? raw.items.map(it => {
        const itemName = cleanStr(it?.name, 80);
        const itemLiquid = (String(it?.serving_unit||'').toLowerCase() === 'ml') || looksLikeLiquid(itemName);
        const itemMl = itemLiquid ? snapLiquidMl(it?.estimated_ml ?? it?.estimated_grams ?? ml ?? 250) : null;
        const itemGrams = itemLiquid ? itemMl : Math.max(1, Math.min(5000, Math.round(Number(it?.estimated_grams) || 0)));
        return { name: itemName, estimated_grams: itemGrams || 0, estimated_ml: itemMl, serving_unit: itemLiquid ? 'ml' : 'g' };
      }).filter(it => it.name).slice(0, 6)
    : [];

  if (items.length > 1) {
    const allMl = items.every(it => it.serving_unit === 'ml');
    const allG = items.every(it => it.serving_unit === 'g');
    if (servingUnit === 'ml' && allMl) {
      const sumMl = items.reduce((s, it) => s + (Number(it.estimated_ml) || 0), 0);
      if (sumMl > 0) { ml = snapLiquidMl(sumMl); grams = ml; }
    } else if (servingUnit === 'g' && allG) {
      const sumG = items.reduce((s, it) => s + (Number(it.estimated_grams) || 0), 0);
      if (sumG > 0) grams = Math.min(5000, sumG);
    }
  }

  const servingDescDefault = servingUnit === 'ml' ? `${ml} ml estimated serving` : `${grams || 150} g estimated serving`;
  return {
    is_food: true,
    is_liquid: servingUnit === 'ml',
    food_name: name,
    food_name_local: cleanStr(raw.food_name_local, 120) || null,
    category,
    cuisine: cleanStr(raw.cuisine, 60) || null,
    ingredients,
    portion_estimate_grams: grams || (ml || 150),
    portion_estimate_ml: ml,
    serving_unit: servingUnit,
    serving_description: cleanStr(raw.serving_description, 120) || servingDescDefault,
    cooking_method: cleanStr(raw.cooking_method, 60) || null,
    confidence: conf,
    multiple_items: Boolean(raw.multiple_items || items.length > 1),
    items,
    notes: cleanStr(raw.notes, 300),
    reasoning_brief: cleanStr(raw.reasoning_brief, 200)
  };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return options(res);
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  try {
    assertConfigured('GROQ_API_KEY', CONFIG.GROQ_API_KEY);
    const body = await readJsonBody(req);
    const imageDataUrl = String(body.imageDataUrl || '');
    const hint = cleanStr(body.hint || '', 120);

    const valid = validateImageDataUrl(imageDataUrl);
    if (!valid.ok) return json(res, 400, { error: valid.error, code: 'INVALID_IMAGE' });

    const dataUrl = `data:${valid.mime};base64,${valid.base64}`;

    const payload = {
      model: CONFIG.GROQ_MODEL,
      temperature: 0.1,
      max_tokens: 900,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: buildUserPrompt() + (hint ? `\nUser hint (may be wrong): ${hint}` : '') },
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
      const status = groqRes.status === 429 ? 429 : (groqRes.status >= 400 && groqRes.status < 500 ? groqRes.status : 502);
      return json(res, status, { error: msg, code: 'GROQ_ERROR' });
    }

    const content = groqJson?.choices?.[0]?.message?.content;
    const text = Array.isArray(content) ? content.map(p => p?.text || '').join('\n') : String(content || '');
    let parsed;
    try {
      parsed = extractJson(text);
    } catch (e) {
      return json(res, 502, { error: 'AI response could not be parsed. Please try another photo.', code: 'AI_PARSE_ERROR' });
    }

    const result = normalizeResult(parsed);
    return json(res, 200, { ok: true, result, model: CONFIG.GROQ_MODEL });
  } catch (err) {
    if (err?.name === 'AbortError') return json(res, 504, { error: 'The AI request timed out. Please try again.', code: 'TIMEOUT' });
    const { status, body } = safeError(err);
    return json(res, status, body);
  }
}
