// js/supabase-client.js
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { PUBLIC_CONFIG } from './config.js';

const url = PUBLIC_CONFIG.SUPABASE_URL;
const key = PUBLIC_CONFIG.SUPABASE_ANON_KEY;
export const isSupabaseConfigured = Boolean(url && key && !url.includes('YOUR_PROJECT') && !key.includes('YOUR_SUPABASE'));

export const supabase = isSupabaseConfigured ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

export function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add your SUPABASE_URL and SUPABASE_ANON_KEY in js/config.js and api/_config.js.');
  }
  return supabase;
}
