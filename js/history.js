// js/history.js
// Data/storage module for scans + diary. Also runs history-page init when on history.html.
import { supabase, isSupabaseConfigured } from './supabase-client.js';
import { PUBLIC_CONFIG } from './config.js';
import { todayISO } from './app.js';

function demoKey(userId, name) { return `nutriscan_${name}_${userId || 'guest'}`; }
function readLocal(key) { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } }
function writeLocal(key, val) { localStorage.setItem(key, JSON.stringify(val)); }

export function isDemo() { return !isSupabaseConfigured || PUBLIC_CONFIG.DEMO_MODE; }

function cleanRecordForDb(record, userId) {
  return {
    user_id: userId,
    food_name: record.food_name,
    food_name_local: record.food_name_local || null,
    category: record.category || null,
    cuisine: record.cuisine || null,
    ingredients: record.ingredients || [],
    serving_grams: Number(record.serving_grams) || 0,
    serving_description: record.serving_description || null,
    cooking_method: record.cooking_method || null,
    confidence: record.confidence ?? null,
    multiple_items: Boolean(record.multiple_items),
    items: record.items || [],
    notes: record.notes || null,
    image_url: record.image_url || null,
    nutrition: record.nutrition || {},
    source: record.source || null,
    source_details: record.source_details || null,
    match_name: record.match_name || null,
    is_estimate: record.is_estimate !== false,
    is_fallback: Boolean(record.is_fallback),
    model: record.model || null,
    scanned_at: record.scanned_at || new Date().toISOString()
  };
}

async function maybeUploadImage(userId, record) {
  if (!record.image_data_url || isDemo()) return record.image_url || null;
  // Try Supabase Storage bucket "food-images"
  try {
    const dataUrl = record.image_data_url;
    const [meta, base64] = dataUrl.split(',');
    const mime = (meta.match(/data:(.*);base64/) || [])[1] || 'image/jpeg';
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`;
    const { error } = await supabase.storage.from('food-images').upload(path, bytes, { contentType: mime, upsert: false });
    if (error) throw error;
    const { data } = supabase.storage.from('food-images').getPublicUrl(path);
    return data?.publicUrl || null;
  } catch (e) {
    console.warn('Image upload skipped:', e.message);
    // Fallback: keep no URL (avoid storing huge data URL in DB row)
    return null;
  }
}

function isPermissionError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  return msg.includes('permission denied') || msg.includes('row-level security') || msg.includes('rls') || msg.includes('jwt') || (err?.code === '42501');
}

function saveScanLocal(userId, record) {
  const key = demoKey(userId, 'scans');
  const list = readLocal(key);
  const toSave = { ...record, id: record.id || ('local_' + Date.now()), user_id: userId, _local: true };
  list.unshift(toSave);
  writeLocal(key, list.slice(0, 200));
  return toSave;
}

export async function saveScan(userId, record) {
  if (isDemo()) return saveScanLocal(userId, record);
  try {
    const imageUrl = await maybeUploadImage(userId, record);
    const payload = cleanRecordForDb({ ...record, image_url: imageUrl }, userId);
    const { data, error } = await supabase.from('food_scans').insert(payload).select().single();
    if (error) throw error;
    return { ...record, ...data, image_url: imageUrl || record.image_url || null };
  } catch (err) {
    if (isPermissionError(err) || err?.status === 401 || err?.status === 403) {
      console.warn('Supabase scan save failed, using local fallback:', err.message || err);
      return saveScanLocal(userId, record);
    }
    throw err;
  }
}

export async function getScans(userId, { limit = 50, offset = 0 } = {}) {
  const local = readLocal(demoKey(userId, 'scans'));
  if (isDemo()) return local.slice(offset, offset + limit);
  try {
    const { data, error } = await supabase
      .from('food_scans')
      .select('*')
      .eq('user_id', userId)
      .order('scanned_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;
    // merge local fallback items (e.g. when RLS blocked earlier)
    const ids = new Set((data || []).map(x => String(x.id)));
    const merged = [...(data || []), ...local.filter(x => !ids.has(String(x.id)))];
    merged.sort((a,b)=>String(b.scanned_at||b.created_at||'').localeCompare(String(a.scanned_at||a.created_at||'')));
    return merged.slice(offset, offset + limit);
  } catch (err) {
    if (isPermissionError(err) || err?.status === 401 || err?.status === 403) {
      console.warn('Scans read fallback to local:', err.message || err);
      return local.slice(offset, offset + limit);
    }
    throw err;
  }
}

export async function getScanById(userId, id) {
  const local = readLocal(demoKey(userId, 'scans')).find(s => String(s.id) === String(id)) || null;
  if (isDemo() || String(id).startsWith('local_')) return local;
  try {
    const { data, error } = await supabase.from('food_scans').select('*').eq('id', id).eq('user_id', userId).single();
    if (error) throw error;
    return data;
  } catch (err) {
    if (isPermissionError(err) || err?.status === 401 || err?.status === 403) return local;
    return local;
  }
}

export async function deleteScan(userId, id) {
  if (isDemo() || String(id).startsWith('local_')) {
    const key = demoKey(userId, 'scans');
    writeLocal(key, readLocal(key).filter(s => String(s.id) !== String(id)));
    return;
  }
  try {
    const { error } = await supabase.from('food_scans').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  } catch (err) {
    if (isPermissionError(err) || err?.status === 401 || err?.status === 403) {
      const key = demoKey(userId, 'scans');
      writeLocal(key, readLocal(key).filter(s => String(s.id) !== String(id)));
      return;
    }
    throw err;
  }
}

export async function saveDiaryEntry(userId, entry) {
  const row = {
    user_id: userId,
    food_name: entry.food_name,
    serving_grams: Number(entry.serving_grams) || 0,
    meal_category: entry.meal_category || 'snack',
    nutrition: entry.nutrition || {},
    source: entry.source || null,
    image_url: entry.image_url || null,
    scan_id: entry.scan_id || null,
    notes: entry.notes || null,
    eaten_at: entry.eaten_at || new Date().toISOString(),
    eaten_date: entry.eaten_date || (entry.eaten_at ? String(entry.eaten_at).slice(0,10) : todayISO())
  };
  const saveLocal = () => {
    const key = demoKey(userId, 'diary');
    const list = readLocal(key);
    const toSave = { ...row, id: entry.id || ('local_' + Date.now() + '_' + Math.random().toString(36).slice(2,7)), created_at: new Date().toISOString(), _local: true };
    list.unshift(toSave);
    writeLocal(key, list.slice(0, 500));
    return toSave;
  };
  if (isDemo()) return saveLocal();
  try {
    const { data, error } = await supabase.from('food_diary').insert(row).select().single();
    if (error) throw error;
    return data;
  } catch (err) {
    if (isPermissionError(err) || err?.status === 401 || err?.status === 403) {
      console.warn('Diary save fallback to local:', err.message || err);
      return saveLocal();
    }
    throw err;
  }
}

export async function updateDiaryEntry(userId, id, patch) {
  if (isDemo() || String(id).startsWith('local_')) {
    const key = demoKey(userId, 'diary');
    const list = readLocal(key);
    const idx = list.findIndex(x => String(x.id) === String(id));
    if (idx < 0) throw new Error('Diary entry not found.');
    list[idx] = { ...list[idx], ...patch, updated_at: new Date().toISOString() };
    writeLocal(key, list);
    return list[idx];
  }
  try {
    const { data, error } = await supabase.from('food_diary').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).eq('user_id', userId).select().single();
    if (error) throw error;
    return data;
  } catch (err) {
    if (isPermissionError(err) || err?.status === 401 || err?.status === 403) {
      const key = demoKey(userId, 'diary');
      const list = readLocal(key);
      const idx = list.findIndex(x => String(x.id) === String(id));
      if (idx >= 0) { list[idx] = { ...list[idx], ...patch, updated_at: new Date().toISOString() }; writeLocal(key, list); return list[idx]; }
    }
    throw err;
  }
}

export async function deleteDiaryEntry(userId, id) {
  if (isDemo() || String(id).startsWith('local_')) {
    const key = demoKey(userId, 'diary');
    writeLocal(key, readLocal(key).filter(x => String(x.id) !== String(id)));
    return;
  }
  try {
    const { error } = await supabase.from('food_diary').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  } catch (err) {
    if (isPermissionError(err) || err?.status === 401 || err?.status === 403) {
      const key = demoKey(userId, 'diary');
      writeLocal(key, readLocal(key).filter(x => String(x.id) !== String(id)));
      return;
    }
    throw err;
  }
}

export async function getDiaryEntries(userId, { date = null, from = null, to = null, limit = 200 } = {}) {
  const filterLocal = () => {
    let list = readLocal(demoKey(userId, 'diary'));
    if (date) list = list.filter(x => x.eaten_date === date);
    if (from) list = list.filter(x => x.eaten_date >= from);
    if (to) list = list.filter(x => x.eaten_date <= to);
    list.sort((a,b) => String(b.eaten_at||b.created_at||'').localeCompare(String(a.eaten_at||a.created_at||'')));
    return list.slice(0, limit);
  };
  if (isDemo()) return filterLocal();
  try {
    let q = supabase.from('food_diary').select('*').eq('user_id', userId).order('eaten_at', { ascending: false }).limit(limit);
    if (date) q = q.eq('eaten_date', date);
    if (from) q = q.gte('eaten_date', from);
    if (to) q = q.lte('eaten_date', to);
    const { data, error } = await q;
    if (error) throw error;
    const local = filterLocal();
    const ids = new Set((data || []).map(x => String(x.id)));
    const merged = [...(data || []), ...local.filter(x => !ids.has(String(x.id)))];
    merged.sort((a,b) => String(b.eaten_at||b.created_at||'').localeCompare(String(a.eaten_at||a.created_at||'')));
    return merged.slice(0, limit);
  } catch (err) {
    if (isPermissionError(err) || err?.status === 401 || err?.status === 403) {
      console.warn('Diary read fallback to local:', err.message || err);
      return filterLocal();
    }
    throw err;
  }
}

export async function getRecentScans(userId, limit = 5) {
  return getScans(userId, { limit, offset: 0 });
}






