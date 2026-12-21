// js/history-page.js
import { requireAuth, applyUserToShell, wireLogoutButtons } from './auth.js';
import { initSidebar, setActiveNav, qs, showToast, fmtNumber, fmtDate, escapeHtml, debounce } from './app.js';
import { getScans, deleteScan, getDiaryEntries } from './history.js';
import { enforceAppAccess, canUseCsvExport } from './plan-gate.js';

const session = await requireAuth();
if (!enforceAppAccess(session)) throw new Error('Plan required');
if (!session) throw new Error('Auth required');
applyUserToShell(session.user);
wireLogoutButtons();
initSidebar();
setActiveNav();

const userId = session.user.id;
let allScans = [];

function render(list) {
  const tbody = qs('#historyTableBody');
  qs('#historyCount').textContent = `${list.length} scan${list.length === 1 ? '' : 's'}`;
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="6">
      <div class="empty-state" style="padding:28px 0;">
        <div class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></div>
        <h3>No scans found</h3>
        <p>Try a different filter, or scan a food photo.</p>
        <a class="btn btn-primary btn-sm" href="scanner.html">Scan food</a>
      </div>
    </td></tr>`;
    return;
  }
  tbody.innerHTML = list.map(s => {
    const img = s.image_url || s.image_data_url;
    const thumb = img
      ? `<div class="food-thumb"><img src="${escapeHtml(img)}" alt=""></div>`
      : `<div class="food-thumb" aria-hidden="true">🍽️</div>`;
    const date = fmtDate(s.scanned_at || s.created_at);
    const cal = s.nutrition?.calories ?? 0;
    const hUnit = s.nutrition?.serving_unit === 'ml' ? 'ml' : 'g';
    const hAmt = hUnit === 'ml' ? (s.nutrition?.serving_ml ?? s.serving_grams) : s.serving_grams;
    const serving = hAmt ? `${fmtNumber(hAmt, 0)} ${hUnit}` : '—';
    const source = s.source || '—';
    const id = escapeHtml(String(s.id));
    return `
      <tr>
        <td>
          <div class="td-food">
            ${thumb}
            <div>
              <div class="food-name">${escapeHtml(s.food_name || 'Food')}</div>
              <div class="food-meta">${escapeHtml(s.category || 'Scan')}${s.is_fallback ? ' · estimate' : ''}</div>
            </div>
          </div>
        </td>
        <td>${date}</td>
        <td>${serving}</td>
        <td>${fmtNumber(cal, 0)} kcal</td>
        <td><span class="small muted">${escapeHtml(source)}</span></td>
        <td class="td-actions">
          <a class="table-link" href="results.html?id=${encodeURIComponent(s.id)}">View</a>
          <button class="btn btn-ghost btn-sm" data-delete-scan="${id}" style="margin-left:6px;color:#c45;">Delete</button>
        </td>
      </tr>`;
  }).join('');

  tbody.querySelectorAll('[data-delete-scan]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-delete-scan');
      if (!confirm('Delete this scan from history?')) return;
      try {
        await deleteScan(userId, id);
        allScans = allScans.filter(s => String(s.id) !== String(id));
        applyFilters();
        showToast('Scan deleted.', 'success');
      } catch (err) {
        showToast(err.message || 'Could not delete scan.', 'error');
      }
    });
  });
}

function csvCell(v) {
  const s = String(v ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}
function downloadCsv(filename, rows) {
  const csv = rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}

async function exportMyDataCsv() {
  const btn = qs('#exportCsvBtn');
  if (!btn) return;
  if (!canUseCsvExport(session)) {
    showToast(btn.dataset.lockedReason || 'CSV export is available on Plus/Pro plans.', 'error', 4200);
    return;
  }
  btn.disabled = true; const oldHtml = btn.innerHTML; btn.querySelector('span:not(.mk-export-lock)')?.replaceChildren(document.createTextNode('Exporting...'));
  try {
    const diary = await getDiaryEntries(userId, { limit: 1000 }).catch(() => []);
    const rows = [['type','date','name','meal_category','serving_grams','calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg','potassium_mg','source','notes']];
    for (const s of allScans) {
      const n = s.nutrition || {};
      rows.push(['scan', s.scanned_at || s.created_at || '', s.food_name || '', '', s.serving_grams || '', n.calories ?? '', n.protein_g ?? '', n.carbs_g ?? '', n.fat_g ?? '', n.fiber_g ?? '', n.sugar_g ?? '', n.sodium_mg ?? '', n.potassium_mg ?? '', s.source || '', s.notes || '']);
    }
    for (const e of diary) {
      const n = e.nutrition || {};
      rows.push(['diary', e.eaten_date || e.eaten_at || e.created_at || '', e.food_name || '', e.meal_category || '', e.serving_grams || '', n.calories ?? '', n.protein_g ?? '', n.carbs_g ?? '', n.fat_g ?? '', n.fiber_g ?? '', n.sugar_g ?? '', n.sodium_mg ?? '', n.potassium_mg ?? '', e.source || '', e.notes || '']);
    }
    downloadCsv(`merakhana-export-${new Date().toISOString().slice(0,10)}.csv`, rows);
    showToast('CSV exported.', 'success');
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Could not export CSV.', 'error');
  } finally {
    btn.disabled = false; btn.innerHTML = oldHtml;
  }
}

function applyFilters() {
  const q = qs('#historySearch').value.trim().toLowerCase();
  const date = qs('#historyDate').value;
  const sort = qs('#historySort').value;
  let list = [...allScans];
  if (q) list = list.filter(s => (s.food_name || '').toLowerCase().includes(q) || (s.category || '').toLowerCase().includes(q));
  if (date) list = list.filter(s => String(s.scanned_at || s.created_at || '').slice(0,10) === date);

  list.sort((a,b) => {
    const da = new Date(a.scanned_at || a.created_at || 0).getTime();
    const db = new Date(b.scanned_at || b.created_at || 0).getTime();
    const ca = Number(a.nutrition?.calories) || 0;
    const cb = Number(b.nutrition?.calories) || 0;
    if (sort === 'oldest') return da - db;
    if (sort === 'calories_desc') return cb - ca;
    if (sort === 'calories_asc') return ca - cb;
    return db - da; // newest
  });
  render(list);
}

async function load() {
  try {
    allScans = await getScans(userId, { limit: 200 });
    // also merge any local-only scans not returned (demo)
    try {
      const local = JSON.parse(localStorage.getItem(`nutriscan_scans_${userId}`) || '[]');
      const ids = new Set(allScans.map(s => String(s.id)));
      for (const s of local) if (!ids.has(String(s.id))) allScans.push(s);
    } catch {}
    applyFilters();
  } catch (err) {
    console.error(err);
    qs('#historyTableBody').innerHTML = `<tr><td colspan="6" style="padding:24px;color:#c44;">Could not load history. ${escapeHtml(err.message || '')}</td></tr>`;
  }
}

qs('#historySearch').addEventListener('input', debounce(applyFilters, 200));
qs('#historyDate').addEventListener('change', applyFilters);
qs('#historySort').addEventListener('change', applyFilters);
qs('#clearFiltersBtn').addEventListener('click', () => {
  qs('#historySearch').value = '';
  qs('#historyDate').value = '';
  qs('#historySort').value = 'newest';
  applyFilters();
});

const exportBtn = qs('#exportCsvBtn');
if (exportBtn) {
  const allowed = canUseCsvExport(session);
  exportBtn.classList.toggle('is-locked-feature', !allowed);
  exportBtn.dataset.lockedReason = allowed ? '' : 'CSV export is available on Plus/Pro plans. Starter plan: locked.';
  exportBtn.title = allowed ? 'Export scans and diary as CSV' : 'Locked on Starter plan. Available on Plus/Pro.';
  exportBtn.addEventListener('click', exportMyDataCsv);
}

await load();
