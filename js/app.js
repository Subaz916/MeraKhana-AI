// js/app.js
import { PUBLIC_CONFIG } from './config.js';

export const APP_NAME = PUBLIC_CONFIG.APP_NAME || 'MeraKhana AI';

export function qs(sel, root = document) { return root.querySelector(sel); }
export function qsa(sel, root = document) { return [...root.querySelectorAll(sel)]; }

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fmtNumber(n, digits = 0) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
export function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
export function todayISO() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  const local = new Date(d.getTime() - off * 60000);
  return local.toISOString().slice(0, 10);
}
export function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }

export function getInitials(nameOrEmail = '') {
  const s = String(nameOrEmail).trim();
  if (!s) return 'U';
  if (s.includes('@')) return s.slice(0, 2).toUpperCase();
  const parts = s.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase();
}

export function showToast(message, type = 'info', timeout = 3200) {
  let container = qs('#toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.innerHTML = `<div class="toast-msg">${escapeHtml(message)}</div>`;
  container.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateY(-6px)'; setTimeout(() => t.remove(), 180); }, timeout);
}

export function setButtonLoading(btn, loading, loadingText = 'Working...') {
  if (!btn) return;
  if (loading) {
    btn.dataset.original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner spinner-white" aria-hidden="true"></span><span>${escapeHtml(loadingText)}</span>`;
  } else {
    btn.disabled = false;
    if (btn.dataset.original) btn.innerHTML = btn.dataset.original;
  }
}

export function openModal(id) { const el = qs('#' + id); if (el) el.classList.add('open'); }
export function closeModal(id) { const el = qs('#' + id); if (el) el.classList.remove('open'); }
export function wireModalClosers() {
  qsa('[data-close-modal]').forEach(btn => btn.addEventListener('click', () => closeModal(btn.dataset.closeModal)));
  qsa('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.classList.remove('open'); });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') qsa('.modal-overlay.open').forEach(m => m.classList.remove('open')); });
}

export function initMobileNav() {
  const toggle = qs('#mobileMenuToggle');
  const links = qs('#navLinks');
  const scrim = qs('[data-nav-scrim]');
  if (!toggle || !links) return;

  const setOpen = (open) => {
    links.classList.toggle('open', open);
    document.body.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (scrim) scrim.classList.toggle('open', open);
  };

  toggle.addEventListener('click', () => setOpen(!links.classList.contains('open')));
  scrim?.addEventListener('click', () => setOpen(false));
  qsa('a', links).forEach((link) => link.addEventListener('click', () => setOpen(false)));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && links.classList.contains('open')) {
      setOpen(false);
      toggle.focus();
    }
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 720 && links.classList.contains('open')) setOpen(false);
  });
}

export function initSidebar() {
  const toggle = qs('#sidebarToggle') || qs('.mobile-sidebar-toggle');
  const sidebar = qs('#sidebar') || qs('.sidebar');
  const overlay = qs('#sidebarOverlay') || qs('.sidebar-overlay');
  const close = () => { sidebar?.classList.remove('open'); overlay?.classList.remove('open'); };
  const open = () => { sidebar?.classList.add('open'); overlay?.classList.add('open'); };
  toggle?.addEventListener('click', open);
  overlay?.addEventListener('click', close);
  qsa('.side-link').forEach(a => a.addEventListener('click', close));
}

export function initShell() {
  initSidebar();
  setActiveNav();
}

export function setActiveNav() {
  const path = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  qsa('[data-nav]').forEach(a => {
    const href = (a.getAttribute('href') || '').toLowerCase();
    if (href === path) a.classList.add('active');
  });
}

export function getGreeting(name) {
  const h = new Date().getHours();
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const first = (name || '').trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

export function mealIcon(meal) {
  const m = (meal || '').toLowerCase();
  if (m === 'breakfast') return '🍳';
  if (m === 'lunch') return '🥗';
  if (m === 'dinner') return '🍽️';
  if (m === 'snack') return '🍎';
  return '🍴';
}

export function confidenceLabel(c) {
  const n = Number(c);
  if (!Number.isFinite(n)) return { label: 'Unknown', tone: 'muted' };
  if (n >= 0.8) return { label: 'High confidence', tone: 'good' };
  if (n >= 0.55) return { label: 'Medium confidence', tone: 'warn' };
  return { label: 'Low confidence', tone: 'bad' };
}

export function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

export function debounce(fn, ms = 250) {
  let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function compressImage(dataUrl, maxDim = 1280, quality = 0.82) {
  const img = await loadImage(dataUrl);
  let { width, height } = img;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  width = Math.round(width * scale);
  height = Math.round(height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  // Use jpeg for smaller payload; preserve png transparency would be lost but food photos are fine.
  return canvas.toDataURL('image/jpeg', quality);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image for processing.'));
    img.src = src;
  });
}

export function dataUrlBytes(dataUrl) {
  const base64 = String(dataUrl).split(',')[1] || '';
  return Math.floor((base64.length * 3) / 4);
}

export function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

export function normalizeFoodName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ');
}

export function calcKcalFromMacros(macros = {}) {
  const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const p = num(macros.protein_g);
  const c = num(macros.carbs_g);
  const f = num(macros.fat_g);
  if (p === null && c === null && f === null) return null;
  const protein = Math.max(0, p || 0);
  const carbs = Math.max(0, c || 0);
  const fat = Math.max(0, f || 0);
  const fiberRaw = num(macros.fiber_g);
  const fiber = fiberRaw === null ? 0 : Math.min(carbs, Math.max(0, fiberRaw));
  const alcohol = Math.max(0, num(macros.alcohol_g) || 0);
  const availableCarbs = Math.max(0, carbs - fiber);
  return 4 * protein + 4 * availableCarbs + 9 * fat + 2 * fiber + 7 * alcohol;
}

export function calcNutritionFromPer100g(per100g, grams) {
  const factor = (Number(grams) || 0) / 100;
  const raw = {};
  for (const [k, v] of Object.entries(per100g || {})) {
    raw[k] = (v === null || v === undefined || v === '') ? null : (Number(v) || 0) * factor;
  }
  if (raw.calories === null || raw.calories === undefined) {
    const derived = calcKcalFromMacros(raw);
    if (derived !== null) raw.calories = derived;
  }
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === null || v === undefined) { out[k] = null; continue; }
    out[k] = k === 'calories' ? round0(v) : round1(v);
  }
  return out;
}
export function round1(n) { return Math.round((Number(n) || 0) * 10) / 10; }
export function round0(n) { return Math.round(Number(n) || 0); }

export function sumNutrition(items) {
  const total = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 0 };
  for (const it of items) {
    const n = it.nutrition || it;
    total.calories += Number(n.calories) || 0;
    total.protein_g += Number(n.protein_g) || 0;
    total.carbs_g += Number(n.carbs_g) || 0;
    total.fat_g += Number(n.fat_g) || 0;
    total.fiber_g += Number(n.fiber_g) || 0;
    total.sugar_g += Number(n.sugar_g) || 0;
    total.sodium_mg += Number(n.sodium_mg) || 0;
  }
  for (const k of Object.keys(total)) total[k] = round1(total[k]);
  total.calories = round0(total.calories);
  return total;
}

export function validateImageFile(file) {
  if (!file) return 'No file selected.';
  const allowed = PUBLIC_CONFIG.ALLOWED_IMAGE_TYPES;
  if (!allowed.includes(file.type)) return 'Unsupported file type. Please upload a JPG, PNG, or WEBP image.';
  if (file.size > PUBLIC_CONFIG.MAX_IMAGE_BYTES * 2) return `Image is too large (${formatBytes(file.size)}). Please use an image under ${formatBytes(PUBLIC_CONFIG.MAX_IMAGE_BYTES * 2)}.`;
  return null;
}

export function escapeAttr(str = '') {
  return escapeHtml(str).replace(/`/g, '&#96;');
}

