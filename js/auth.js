// js/auth.js
import { supabase, isSupabaseConfigured } from './supabase-client.js';
import { PUBLIC_CONFIG } from './config.js';
import { showToast, getInitials } from './app.js';
import { renderSidebarPlanTag } from './subscription.js';

const SESSION_KEY = 'nutriscan_demo_user';

export function getDemoUser() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; }
}
export function setDemoUser(user) {
  if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  else localStorage.removeItem(SESSION_KEY);
}

export function isDemoMode() {
  return !isSupabaseConfigured || PUBLIC_CONFIG.DEMO_MODE;
}

export async function getCurrentUser() {
  if (isDemoMode()) return getDemoUser();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) return null;
  return user;
}

export async function getSession() {
  if (isDemoMode()) {
    const u = getDemoUser();
    return u ? { user: u } : null;
  }
  const { data: { session } } = await supabase.auth.getSession();
  return session;
}

export async function requireAuth({ redirectTo = 'login.html' } = {}) {
  const session = await getSession();
  if (!session) {
    const next = encodeURIComponent(location.pathname.split('/').pop() + location.search);
    location.replace(`${redirectTo}?next=${next}`);
    return null;
  }
  // Ensure profile row exists
  await ensureProfile(session.user).catch(() => {});
  return session;
}

export async function redirectIfAuthed(to = 'dashboard.html') {
  const session = await getSession();
  if (session) location.replace(to);
}

export async function ensureProfile(user) {
  if (isDemoMode() || !user) return;
  const name = user.user_metadata?.full_name || user.user_metadata?.name || '';
  const { error } = await supabase.from('profiles').upsert({
    id: user.id,
    email: user.email,
    full_name: name,
    updated_at: new Date().toISOString()
  }, { onConflict: 'id' });
  if (error) console.warn('Profile upsert warning:', error.message);
}

export async function signUp({ fullName, email, password }) {
  if (isDemoMode()) {
    const users = JSON.parse(localStorage.getItem('nutriscan_demo_users') || '[]');
    if (users.find(u => u.email.toLowerCase() === email.toLowerCase())) {
      throw new Error('An account with this email already exists in demo mode.');
    }
    const user = { id: 'demo_' + Date.now(), email, user_metadata: { full_name: fullName }, created_at: new Date().toISOString() };
    users.push({ ...user, password });
    localStorage.setItem('nutriscan_demo_users', JSON.stringify(users));
    setDemoUser(user);
    return { user, session: { user }, needsEmailConfirm: false, demo: true };
  }
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } }
  });
  if (error) throw error;
  if (data.user) await ensureProfile(data.user);
  return { user: data.user, session: data.session, needsEmailConfirm: !data.session };
}

export async function signIn({ email, password }) {
  if (isDemoMode()) {
    const users = JSON.parse(localStorage.getItem('nutriscan_demo_users') || '[]');
    const found = users.find(u => u.email.toLowerCase() === email.toLowerCase() && u.password === password);
    if (!found) throw new Error('Invalid demo credentials. Create an account first, or configure Supabase in js/config.js.');
    const user = { id: found.id, email: found.email, user_metadata: found.user_metadata, created_at: found.created_at };
    setDemoUser(user);
    return { user, session: { user }, demo: true };
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await ensureProfile(data.user);
  return data;
}

export async function signOut() {
  if (isDemoMode()) { setDemoUser(null); return; }
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function resetPassword(email) {
  if (isDemoMode()) {
    throw new Error('Password reset requires Supabase to be configured. Update js/config.js with your Supabase project details.');
  }
  const redirectTo = location.origin + location.pathname.replace(/[^/]*$/, '') + 'login.html?reset=1';
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

export async function updatePassword(newPassword) {
  if (isDemoMode()) throw new Error('Password update requires Supabase to be configured.');
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

export async function updateProfile({ fullName }) {
  const session = await getSession();
  if (!session) throw new Error('Not signed in.');
  if (isDemoMode()) {
    const user = getDemoUser();
    user.user_metadata = { ...(user.user_metadata || {}), full_name: fullName };
    setDemoUser(user);
    const users = JSON.parse(localStorage.getItem('nutriscan_demo_users') || '[]');
    const idx = users.findIndex(u => u.id === user.id);
    if (idx >= 0) { users[idx].user_metadata.full_name = fullName; localStorage.setItem('nutriscan_demo_users', JSON.stringify(users)); }
    return user;
  }
  const { error: authErr } = await supabase.auth.updateUser({ data: { full_name: fullName } });
  if (authErr) throw authErr;
  const { error } = await supabase.from('profiles').update({ full_name: fullName, updated_at: new Date().toISOString() }).eq('id', session.user.id);
  if (error) throw error;
}

export function getDisplayName(user) {
  if (!user) return 'Guest';
  return user.user_metadata?.full_name || user.user_metadata?.name || (user.email ? user.email.split('@')[0] : 'User');
}
export function getUserEmail(user) { return user?.email || ''; }
export function getUserInitials(user) { return getInitials(getDisplayName(user) || getUserEmail(user)); }

export function getUserRole(user) {
  if (!user) return 'user';
  const email = String(user.email || '').toLowerCase();
  const admins = Array.isArray(PUBLIC_CONFIG.ADMIN_EMAILS) ? PUBLIC_CONFIG.ADMIN_EMAILS : [];
  if (admins.map(e => String(e).toLowerCase()).includes(email)) return 'admin';
  return user.role || user.user_metadata?.role || 'user';
}

export async function getUserProfile(user) {
  user = user || await getCurrentUser();
  if (!user) return null;
  
  // Return profile data from user metadata and session
  const picture = user.user_metadata?.picture || user.picture || '';
  const email = user.email || '';
  const name = user.user_metadata?.full_name || user.user_metadata?.name || email.split('@')[0] || 'User';
  
  return { picture, email, name };
}

export function isAdmin(user) {
  return getUserRole(user) === 'admin';
}

export async function handleLogoutClick(e) {
  if (e) e.preventDefault();
  try {
    await signOut();
    location.href = 'login.html';
  } catch (err) {
    showToast(err.message || 'Could not log out.', 'error');
  }
}

export function initAuthPageGuard(type) {
  // type: 'guest' (login/signup) or 'protected'
  if (type === 'guest') return redirectIfAuthed('dashboard.html');
  return requireAuth();
}

export function applyUserToShell(user) {
  const name = getDisplayName(user);
  const email = getUserEmail(user);
  const initials = getUserInitials(user);
  document.querySelectorAll('[data-user-name]').forEach(el => el.textContent = name);
  document.querySelectorAll('[data-user-email]').forEach(el => el.textContent = email);
  document.querySelectorAll('[data-user-initials]').forEach(el => el.textContent = initials);
  renderSidebarPlanTag(user);
  document.querySelectorAll('[data-admin-only]').forEach(el => {
    el.style.display = isAdmin(user) ? '' : 'none';
  });
  document.querySelectorAll('[data-user-greeting]').forEach(el => {
    const h = new Date().getHours();
    const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    el.textContent = `${part}, ${name.split(/\s+/)[0] || 'there'}`;
  });
}

export function wireLogoutButtons() {
  document.querySelectorAll('[data-logout]').forEach(btn => btn.addEventListener('click', handleLogoutClick));
}
