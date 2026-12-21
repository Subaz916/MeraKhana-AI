// js/pwa.js
import { showToast } from './app.js';

let deferredPrompt = null;

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

async function registerSw() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    return reg;
  } catch (e) {
    console.warn('SW register failed', e);
    return null;
  }
}

function updateInstallButtons() {
  const btns = document.querySelectorAll('[data-pwa-install]');
  const installed = isStandalone();
  btns.forEach((btn) => {
    const show = !installed && !!deferredPrompt;
    btn.hidden = !show;
    btn.style.display = show ? '' : 'none';
  });
  const status = document.querySelector('[data-pwa-install-status]');
  if (status) status.textContent = installed ? 'Installed' : (deferredPrompt ? 'Ready to install' : 'Install from browser menu if available');
}

export async function promptPwaInstall() {
  if (isStandalone()) { showToast('App is already installed.', 'info'); return false; }
  if (!deferredPrompt) { showToast('Install not available now. Use browser menu: Add to Home Screen / Install app.', 'warning', 4500); return false; }
  deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice.catch(() => null);
  deferredPrompt = null;
  updateInstallButtons();
  if (choice?.outcome === 'accepted') { showToast('App install started.', 'success'); return true; }
  return false;
}

export function initPwa() {
  registerSw();
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    updateInstallButtons();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    updateInstallButtons();
    showToast('MeraKhana AI installed.', 'success');
  });
  document.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('[data-pwa-install]');
    if (!btn) return;
    e.preventDefault();
    promptPwaInstall();
  });
  updateInstallButtons();
  setTimeout(updateInstallButtons, 1200);
}

initPwa();
