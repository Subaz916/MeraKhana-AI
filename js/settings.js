// js/settings.js
// Simple reminder settings - no notification permission required

import { requireAuth, applyUserToShell, wireLogoutButtons, updatePassword, handleLogoutClick, isDemoMode, getUserProfile } from './auth.js';
import { initSidebar, setActiveNav, qs, showToast, setButtonLoading } from './app.js';
import { enforceAppAccess } from './plan-gate.js';
import { getReminderSettings, syncReminders, setAllAlarms, openClockApp, DEFAULT_MEAL_TIMES, REMINDER_KEY } from './reminders.js';
import './pwa.js';

const session = await requireAuth();
if (!enforceAppAccess(session)) throw new Error('Plan required');
if (!session) throw new Error('Auth required');
applyUserToShell(session.user);
wireLogoutButtons();
initSidebar();
setActiveNav();

const userId = session.user.id;
const PREF_KEY = 'nutriscan_prefs';

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}'); } catch { return {}; }
}
function savePrefs(p) { localStorage.setItem(PREF_KEY, JSON.stringify(p)); }

const prefs = loadPrefs();
qs('#prefUnit').value = prefs.unit || 'g';
qs('#prefMeal').value = prefs.defaultMeal || 'snack';
qs('#prefCompact').checked = Boolean(prefs.compact);

qs('#savePrefsBtn').addEventListener('click', () => {
  savePrefs({
    unit: qs('#prefUnit').value,
    defaultMeal: qs('#prefMeal').value,
    compact: qs('#prefCompact').checked
  });
  showToast('Preferences saved.', 'success');
});

qs('#passwordForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = qs('#updatePasswordBtn');
  const p1 = qs('#newPassword').value;
  const p2 = qs('#confirmNewPassword').value;
  if (!p1 || p1.length < 6) { showToast('Password must be at least 6 characters.', 'error'); return; }
  if (p1 !== p2) { showToast('Passwords do not match.', 'error'); return; }
  if (isDemoMode()) { showToast('Password update requires Supabase to be configured.', 'error'); return; }
  setButtonLoading(btn, true, 'Updating...');
  try {
    await updatePassword(p1);
    qs('#newPassword').value = '';
    qs('#confirmNewPassword').value = '';
    showToast('Password updated.', 'success');
  } catch (err) {
    showToast(err.message || 'Could not update password.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Update password';
  }
});

qs('#settingsLogoutBtn').addEventListener('click', handleLogoutClick);

// Reminders / Simple Alarm Clock
function loadReminderUI() {
  const r = getReminderSettings(userId);
  // Ensure meal times always have defaults
  const mealTimes = r.mealTimes || DEFAULT_MEAL_TIMES;
  // Normalize time format - ensure HH:MM format for time inputs
  const normalize = (t) => t && String(t).match(/^\d{1,2}:\d{2}$/) ? t : '';
  
  qs('#remMaster').checked = !!r.masterEnabled;
  qs('#remWater').checked = !!r.waterEnabled;
  qs('#remSehri').checked = !!r.sehriEnabled;
  qs('#remIftar').checked = !!r.iftarEnabled;
  qs('#remMeals').checked = !!r.mealLogEnabled;
  qs('#remSehriOffset').value = String(r.sehriOffsetMin ?? 20);
  qs('#remBreakfast').value = normalize(mealTimes.breakfast) || '08:00';
  qs('#remLunch').value = normalize(mealTimes.lunch) || '14:00';
  qs('#remDinner').value = normalize(mealTimes.dinner) || '20:00';
  qs('#remSnack').value = normalize(mealTimes.snack) || '';
}

function readReminderUI() {
  return {
    masterEnabled: !!qs('#remMaster').checked,
    waterEnabled: !!qs('#remWater').checked,
    sehriEnabled: !!qs('#remSehri').checked,
    iftarEnabled: !!qs('#remIftar').checked,
    mealLogEnabled: !!qs('#remMeals').checked,
    sehriOffsetMin: Math.max(5, Math.min(120, Number(qs('#remSehriOffset').value) || 20)),
    mealTimes: {
      breakfast: qs('#remBreakfast').value || '',
      lunch: qs('#remLunch').value || '',
      dinner: qs('#remDinner').value || '',
      snack: qs('#remSnack').value || ''
    }
  };
}

async function refreshReminderStatus() {
  const s = getReminderSettings(userId);
  const parts = [];
  parts.push(`Reminders: ${masterEnabled ? 'enabled' : 'disabled'}`);
  parts.push(`Water: ${waterEnabled ? 'enabled' : 'disabled'}`);
  parts.push(`Meals: ${mealLogEnabled ? 'enabled' : 'disabled'}`);
  const el = qs('#reminderStatusText');
  if (el) el.textContent = 'Status: ' + parts.join(' | ');
}

// Load UI and sync data
loadReminderUI();
syncReminders(userId);
refreshReminderStatus();

// Load profile data
loadProfileData();

// Set Clock Alarm button
qs('#setAlarmBtn')?.addEventListener('click', async () => {
  const btn = qs('#setAlarmBtn');
  setButtonLoading(btn, true, 'Opening...');
  try {
    const opened = setAllAlarms(userId);
    if (!opened) {
      showToast('Please open your device Clock app manually to set alarms', 'info');
    }
  } catch (err) {
    showToast(err.message || 'Failed to open clock app', 'error', 5000);
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Set Clock Alarm';
  }
});

// Reminders saved locally - no push sync needed
qs('#saveRemindersBtn')?.addEventListener('click', async () => {
  const btn = qs('#saveRemindersBtn');
  setButtonLoading(btn, true, 'Saving...');
  try {
    const r = readReminderUI();
    if (r.masterEnabled === undefined) r.masterEnabled = true;
    await syncReminders(userId);
    showToast('Reminder settings saved locally.', 'success');
    loadReminderUI();
    refreshReminderStatus();
  } catch (err) {
    showToast(err.message || 'Could not save reminders.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Save reminders';
  }
});

// Delete user account
async function deleteUserAccount() {
  if (!session) return;
  if (!confirm('Are you sure you want to delete your account? This will permanently delete all your data including meal times, water reminders, alarm settings, and diary entries.')) return;
  
  try {
    // Delete local data
    const key = REMINDER_KEY + (userId || 'anon');
    localStorage.removeItem(key);
    
    // Clear preferences
    localStorage.removeItem(PREF_KEY);
    
    // Sign out the user
    await handleLogoutClick();
    
    // Show success message
    showToast('Account deleted successfully. All local data has been removed.', 'success');
  } catch (err) {
    showToast(err.message || 'Failed to delete account.', 'error', 5000);
  }
}

// Add delete button event listener
qs('#deleteAccountBtn')?.addEventListener('click', deleteUserAccount);

// Profile data loading
async function loadProfileData() {
  try {
    const profile = await getUserProfile();
    if (profile) {
      // Set profile name
      const nameEl = qs('#profileName');
      if (nameEl) {
        nameEl.textContent = profile.name || 'User';
      }
      
      // Set profile email (unchangeable - display only)
      const emailEl = qs('#profileEmail');
      if (emailEl) {
        emailEl.textContent = profile.email || '';
        emailEl.style.color = 'var(--muted)';
      }
      
      // Set profile picture
      const imgEl = qs('#profileImage');
      if (imgEl) {
        if (profile.picture) {
          imgEl.src = profile.picture;
          imgEl.style.display = 'block';
        } else {
          imgEl.style.display = 'none';
        }
      }
      
      // Set initials
      const initialsEl = qs('#initialsInitials');
      if (initialsEl) {
        const name = profile.name || 'User';
        const initials = name.split(' ').map(n => n[0]).join('').toUpperCase() || 'U';
        initialsEl.textContent = initials;
        initialsEl.style.display = 'flex';
      }
    }
  } catch (err) {
    console.error('Failed to load profile:', err);
    // Show default profile on error
    const nameEl = qs('#profileName');
    if (nameEl) nameEl.textContent = 'User';
    const emailEl = qs('#profileEmail');
    if (emailEl) emailEl.textContent = 'Email not available';
  }
}