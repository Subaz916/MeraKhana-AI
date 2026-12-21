// js/scanner.js
import { requireAuth, applyUserToShell, wireLogoutButtons } from './auth.js';
import { initSidebar, setActiveNav, qs, showToast, setButtonLoading, validateImageFile, readFileAsDataURL, compressImage, dataUrlBytes, formatBytes, todayISO, fmtNumber } from './app.js';
import { analyzeFoodImage, lookupNutrition, lookupNutritionItems, buildResultRecord } from './nutrition.js';
import { renderInsightsHTML } from './nutrition-insights.js';
import { saveScan, saveDiaryEntry } from './history.js';
import { enforceAppAccess } from './plan-gate.js';

const session = await requireAuth();
if (session) applyUserToShell(session.user);
if (!enforceAppAccess(session)) throw new Error('Plan required');
wireLogoutButtons();
initSidebar();
setActiveNav();

const uploadZone = qs('#uploadZone');
const fileInput = qs('#fileInput');
const previewImage = qs('#previewImage');
const removeImageBtn = qs('#removeImageBtn');
const chooseImageBtn = qs('#chooseImageBtn');
const analyzeBtn = qs('#analyzeBtn');
const scanError = qs('#scanError');
const analysisState = qs('#analysisState');
const fileNameEl = qs('#fileName');
const fileSizeEl = qs('#fileSize');

const cameraBtn = qs('#cameraBtn');
const cameraWrap = qs('#cameraWrap');
const cameraVideo = qs('#cameraVideo');
const captureBtn = qs('#captureBtn');
const closeCameraBtn = qs('#closeCameraBtn');
const flipCameraBtn = qs('#flipCameraBtn');
const nativeCameraInput = qs('#nativeCameraInput');

const quantityModal = qs('#quantityModal');
const quantityValue = qs('#quantityValue');
const quantityUnit = qs('#quantityUnit');
const quantityMeal = qs('#quantityMeal');
const quantityError = qs('#quantityError');
const detectedFoodName = qs('#detectedFoodName');
const quantityModalSub = qs('#quantityModalSub');
const quantityConfirmBtn = qs('#quantityConfirmBtn');

const scanResultCard = qs('#scanResultCard');
const saveScanToDiaryBtn = qs('#saveScanToDiaryBtn');
const openFullResultBtn = qs('#openFullResultBtn');

let currentDataUrl = null;
let currentFileName = '';
let cameraStream = null;
let pendingAnalysis = null;
let lastRecord = null;
let currentFacingMode = 'environment';
let switchingCamera = false;

function showError(msg) {
  scanError.classList.add('show');
  scanError.style.display = '';
  const t = qs('#scanErrorText');
  if (t) t.textContent = msg;
  else scanError.textContent = msg;
}
function clearError() {
  scanError.classList.remove('show');
  scanError.style.background = '';
  scanError.style.borderColor = '';
  scanError.style.color = '';
  scanError.style.display = '';
  scanError.style.alignItems = '';
  scanError.style.gap = '';
  scanError.style.flexWrap = '';
  const t = qs('#scanErrorText');
  if (t) t.textContent = '';
  else scanError.innerHTML = '<div id="scanErrorText"></div>';
}

function setPreview(dataUrl, name = 'image.jpg') {
  currentDataUrl = dataUrl;
  currentFileName = name;
  previewImage.src = dataUrl;
  uploadZone.classList.add('has-image');
  fileNameEl.textContent = name;
  fileSizeEl.textContent = formatBytes(dataUrlBytes(dataUrl));
  analyzeBtn.disabled = false;
  clearError();
}

function clearPreview() {
  currentDataUrl = null;
  currentFileName = '';
  previewImage.removeAttribute('src');
  uploadZone.classList.remove('has-image');
  fileInput.value = '';
  fileNameEl.textContent = '';
  fileSizeEl.textContent = '';
  analyzeBtn.disabled = true;
  clearError();
}

async function handleFile(file) {
  if (!file) return;
  const err = validateImageFile(file);
  if (err) { showError(err); return; }
  try {
    setButtonLoading(chooseImageBtn, true, 'Loading...');
    const raw = await readFileAsDataURL(file);
    const compressed = await compressImage(raw, 1280, 0.82);
    setPreview(compressed, file.name || 'food-photo.jpg');
  } catch (e) {
    showError(e.message || 'Could not load image.');
  } finally {
    setButtonLoading(chooseImageBtn, false);
    chooseImageBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:18px;height:18px;" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg><span>Upload image</span>';
  }
}

chooseImageBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); fileInput.click(); });
uploadZone.addEventListener('click', (e) => {
  if (uploadZone.classList.contains('has-image')) return;
  if (e.target.closest('#chooseImageBtn') || e.target.closest('#cameraBtn')) return;
  fileInput.click();
});
uploadZone.addEventListener('dragover', (e) => { e.preventDefault(); uploadZone.classList.add('dragover'); });
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
uploadZone.addEventListener('drop', async (e) => {
  e.preventDefault();
  uploadZone.classList.remove('dragover');
  const file = e.dataTransfer?.files?.[0];
  if (file) await handleFile(file);
});
fileInput.addEventListener('change', async () => { const f = fileInput.files?.[0]; if (f) await handleFile(f); });
removeImageBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); clearPreview(); });

function openFilePickerCamera() {
  if (nativeCameraInput) { nativeCameraInput.value = ''; nativeCameraInput.click(); return true; }
  if (fileInput) { fileInput.value = ''; fileInput.click(); return true; }
  return false;
}

async function startCameraStream(facingMode) {
  return navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false
  });
}

function stopCameraStream() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
    cameraStream = null;
  }
}

async function attachCameraStream(facingMode) {
  const stream = await startCameraStream(facingMode);
  stopCameraStream();
  cameraStream = stream;
  currentFacingMode = facingMode;
  cameraVideo.muted = true;
  cameraVideo.playsInline = true;
  cameraVideo.srcObject = stream;
  try { await cameraVideo.play(); } catch {}
}

async function updateFlipCameraVisibility() {
  if (!flipCameraBtn) return;
  if (!navigator.mediaDevices?.enumerateDevices) { flipCameraBtn.style.display = 'none'; return; }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cams = devices.filter(d => d.kind === 'videoinput');
    flipCameraBtn.style.display = cams.length > 1 ? '' : 'none';
  } catch {
    flipCameraBtn.style.display = '';
  }
}

async function openCamera() {
  if (cameraStream && cameraWrap.classList.contains('open')) return;
  clearError();
  if (!navigator.mediaDevices?.getUserMedia) { openFilePickerCamera(); return; }
  const insecure = (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1');
  if (insecure) {
    showError('Camera needs HTTPS or localhost. Use http://localhost:3000 or upload an image.');
    openFilePickerCamera();
    return;
  }
  try {
    let used = 'user';
    try { await attachCameraStream('user'); used = 'user'; } // front default
    catch { await attachCameraStream('environment'); used = 'environment'; }
    currentFacingMode = used;
    cameraWrap.classList.add('open');
    cameraWrap.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    updateFlipCameraVisibility();
  } catch (err) {
    console.warn('Live camera unavailable:', err);
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      showError('Camera permission blocked. Allow camera in browser site settings, then try again. Or upload a photo.');
      return;
    }
    openFilePickerCamera();
  }
}

function closeCamera() {
  stopCameraStream();
  cameraVideo.srcObject = null;
  cameraWrap.classList.remove('open');
  cameraWrap.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

async function flipCamera() {
  if (switchingCamera || !cameraWrap.classList.contains('open')) return;
  switchingCamera = true;
  flipCameraBtn && (flipCameraBtn.disabled = true);
  clearError();
  const next = currentFacingMode === 'environment' ? 'user' : 'environment';
  try {
    await attachCameraStream(next);
  } catch (err) {
    console.warn('Flip camera failed:', err);
    try { await attachCameraStream(currentFacingMode); }
    catch { showError('Could not switch camera on this device.'); }
  } finally {
    switchingCamera = false;
    if (flipCameraBtn) flipCameraBtn.disabled = false;
  }
}
cameraBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openCamera(); });
nativeCameraInput?.addEventListener('change', async () => { const f = nativeCameraInput.files?.[0]; if (f) await handleFile(f); nativeCameraInput.value = ''; });
closeCameraBtn.addEventListener('click', (e) => { e.preventDefault(); closeCamera(); });
flipCameraBtn?.addEventListener('click', (e) => { e.preventDefault(); flipCamera(); });
captureBtn.addEventListener('click', async (e) => {
  e.preventDefault();
  if (!cameraVideo.videoWidth) { showError('Camera not ready yet. Please wait a moment.'); return; }
  const canvas = document.createElement('canvas');
  const maxDim = 1280;
  let w = cameraVideo.videoWidth, h = cameraVideo.videoHeight;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  w = Math.round(w * scale); h = Math.round(h * scale);
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(cameraVideo, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  setPreview(dataUrl, `camera-${Date.now()}.jpg`);
  closeCamera();
  await runAnalyze();
});
window.addEventListener('beforeunload', closeCamera);

const cameraAllowed = navigator.mediaDevices?.getUserMedia && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');
if (cameraAllowed) openCamera();

const steps = ['stepDetect', 'stepNutrition', 'stepSave'];
function setStep(activeIndex) {
  steps.forEach((id, i) => {
    const el = qs('#' + id);
    if (!el) return;
    el.classList.toggle('active', i === activeIndex);
    el.classList.toggle('done', i < activeIndex);
  });
}

function normalizeQty(result, inputValue, unit) {
  const isLiquid = result.serving_unit === 'ml' || result.is_liquid;
  const val = Number(inputValue);
  if (!Number.isFinite(val) || val <= 0) throw new Error('Enter a valid quantity.');
  if (isLiquid) {
    const ml = unit === 'l' ? val * 1000 : val;
    if (ml < 10 || ml > 5000) throw new Error('Enter amount between 10 ml and 5000 ml (or 0.01 to 5 liters).');
    return { servingUnit: 'ml', servingAmount: Math.round(ml), servingMl: Math.round(ml), servingGrams: Math.round(ml), isLiquid: true };
  }
  const grams = unit === 'kg' ? val * 1000 : val;
  if (grams < 1 || grams > 5000) throw new Error('Enter amount between 1 g and 5000 g (or 0.001 to 5 kg).');
  return { servingUnit: 'g', servingAmount: Math.round(grams), servingMl: null, servingGrams: Math.round(grams), isLiquid: false };
}

function openQuantityModal(result) {
  const isLiquid = result.serving_unit === 'ml' || result.is_liquid;
  detectedFoodName.textContent = result.food_name || 'Detected food';
  quantityModalSub.textContent = isLiquid
    ? 'Beverage detected. Enter amount in milliliters or liters.'
    : 'Enter food weight in grams or kilograms.';
  quantityUnit.innerHTML = isLiquid
    ? '<option value="ml">milliliters (ml)</option><option value="l">liters (l)</option>'
    : '<option value="g">grams (g)</option><option value="kg">kilograms (kg)</option>';
  const defaultAmount = isLiquid ? (result.portion_estimate_ml || result.portion_estimate_grams || 250) : (result.portion_estimate_grams || 150);
  quantityValue.value = String(defaultAmount);
  quantityUnit.value = isLiquid ? 'ml' : 'g';
  quantityError.textContent = '';
  quantityModal.classList.add('open');
}
function closeQuantityModal() { quantityModal.classList.remove('open'); quantityError.textContent = ''; }

function cancelQuantityFlow(){ closeQuantityModal(); analysisState.classList.remove('show'); }
qs('#quantityCloseBtn').addEventListener('click', cancelQuantityFlow);
qs('#quantityCancelBtn').addEventListener('click', cancelQuantityFlow);
quantityModal.addEventListener('click', (e) => { if (e.target === quantityModal) cancelQuantityFlow(); });

async function computeAndRender(result, qty) {
  setStep(1);
  const detectedItems = (result.multiple_items && Array.isArray(result.items) && result.items.length > 1)
    ? result.items.filter(it => it?.name && ((Number(it.estimated_grams) || 0) > 0 || (Number(it.estimated_ml) || 0) > 0))
    : [];
  const ratio = qty.servingAmount / Math.max(1, (qty.isLiquid ? (result.portion_estimate_ml || result.portion_estimate_grams || qty.servingAmount) : (result.portion_estimate_grams || qty.servingAmount)));
  let nutrition = null;
  try {
    if (detectedItems.length > 1 && !qty.isLiquid && result.serving_unit !== 'ml') {
      nutrition = await lookupNutritionItems(detectedItems.map(it => {
        const iu = it.serving_unit === 'ml' ? 'ml' : 'g';
        const base = iu === 'ml' ? (Number(it.estimated_ml) || Number(it.estimated_grams) || 0) : (Number(it.estimated_grams) || 0);
        const scaled = Math.max(1, Math.round(base * ratio));
        return { foodName: it.name, servingGrams: scaled, servingUnit: iu, servingMl: iu === 'ml' ? scaled : null };
      }));
    } else {
      nutrition = await lookupNutrition({ foodName: result.food_name, servingGrams: qty.servingAmount, servingUnit: qty.servingUnit, servingMl: qty.servingMl });
    }
  } catch (nutErr) {
    console.warn('Nutrition lookup failed:', nutErr);
    nutrition = {
      food_name: result.food_name,
      serving_unit: qty.servingUnit,
      serving_ml: qty.servingMl,
      serving_grams: qty.servingGrams,
      nutrients: { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 0 },
      source: 'Lookup unavailable',
      source_details: { error: nutErr.message || String(nutErr) },
      match_name: null,
      is_estimate: true,
      is_fallback: true
    };
    showToast('Food detected, but nutrition lookup failed. You can open full results and retry.', 'warning', 4500);
  }

  setStep(2);
  const analysis = { ...result, portion_estimate_grams: qty.servingGrams, portion_estimate_ml: qty.servingMl, serving_unit: qty.servingUnit, is_liquid: qty.isLiquid, serving_description: `${qty.servingAmount} ${qty.servingUnit} (user confirmed)` };
  const record = buildResultRecord({ analysis, nutrition, imageDataUrl: currentDataUrl, mealCategory: quantityMeal.value || 'snack' });
  record.model = pendingAnalysis?.model || null;
  record.image_data_url = currentDataUrl || record.image_data_url || null;
  lastRecord = record;
  sessionStorage.setItem('nutriscan_pending_result', JSON.stringify(record));

  try { await saveScan(session?.user?.id || 'guest', record); }
  catch (saveErr) {
    console.warn('Could not save scan to DB:', saveErr);
    const key = `nutriscan_scans_${session?.user?.id || 'guest'}`;
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    list.unshift({ ...record, _local: true });
    localStorage.setItem(key, JSON.stringify(list.slice(0, 100)));
  }

  renderInlineResult(record);
  setStep(3);
  return record;
}

function renderInlineResult(record) {
  const n = record.nutrition || {};
  qs('#scanResultName').textContent = record.food_name || 'Detected food';
  const unit = record.serving_unit || 'g';
  const amount = unit === 'ml' ? (record.serving_ml ?? record.serving_grams) : record.serving_grams;
  qs('#scanResultMeta').textContent = `${fmtNumber(amount || 0, 0)} ${unit} • ${record.category || 'Food'}${record.is_liquid ? ' • Beverage' : ''}`;
  qs('#scanResultBadge').textContent = record.is_liquid ? 'Beverage detected' : 'Food detected';
  qs('#scanCalories').textContent = `${fmtNumber(n.calories || 0, 0)} kcal`;
  qs('#scanProtein').textContent = `${fmtNumber(n.protein_g || 0, 1)} g`;
  qs('#scanCarbs').textContent = `${fmtNumber(n.carbs_g || 0, 1)} g`;
  qs('#scanFat').textContent = `${fmtNumber(n.fat_g || 0, 1)} g`;
  const set = (id, val) => { const el = qs(id); if (el) el.textContent = val; };
  set('#scanFiber', `${fmtNumber(n.fiber_g || 0, 1)} g`);
  set('#scanSugar', `${fmtNumber(n.sugar_g || 0, 1)} g`);
  set('#scanSodium', `${fmtNumber(n.sodium_mg || 0, 0)} mg`);
  set('#scanPotassium', `${fmtNumber(n.potassium_mg || 0, 0)} mg`);
  const extra = [];
  if (record.kcal_method === 'derived_macros') extra.push('Calories adjusted from macros (estimate).');
  extra.push(`Source: ${record.source || 'estimate'}`);
  qs('#scanResultExtra').textContent = extra.join(' • ');
  const insightsEl = qs('#scanInsights');
  if (insightsEl) insightsEl.innerHTML = renderInsightsHTML(n, { mode: 'serving' });
  qs('#scanSaveMeal').value = record.meal_category || 'snack';
  qs('#scanSaveDate').value = todayISO();
  scanResultCard.classList.add('show');
}

async function runAnalyze() {
  clearError();
  if (!currentDataUrl) { showError('Please upload or capture a food image first.'); return; }
  const bytes = dataUrlBytes(currentDataUrl);
  if (bytes > 5 * 1024 * 1024) { showError('Image is too large after processing. Please choose a smaller image.'); return; }

  analysisState.classList.add('show');
  scanResultCard.classList.remove('show');
  setStep(0);
  setButtonLoading(analyzeBtn, true, 'Analyzing...');
  try {
    const ai = await analyzeFoodImage({ imageDataUrl: currentDataUrl });
    const result = ai.result;
    pendingAnalysis = { ...ai, result };
    if (!result || !result.is_food) {
      analysisState.classList.remove('show');
      showError((result && result.notes) || 'This image does not appear to contain identifiable food. Please upload a food image.');
      return;
    }
    showToast(`Detected: ${result.food_name || 'food'}`, 'success', 2200);
    openQuantityModal(result);
  } catch (err) {
    console.error(err);
    analysisState.classList.remove('show');
    const msg = err?.message || 'Something went wrong while analyzing the image.';
    if (err?.code === 'NOT_CONFIGURED') showError(msg + ' (Configure API key in api/_config.js, then restart server.)');
    else if (err?.status === 429) showError('AI rate limit reached. Please wait a moment and try again.');
    else if (String(msg).toLowerCase().includes('failed to fetch') || String(msg).toLowerCase().includes('networkerror')) showError('Could not reach server API. Run local server, then open http://localhost:3000.');
    else showError(msg);
  } finally {
    setButtonLoading(analyzeBtn, false);
    analyzeBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:18px;height:18px;" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg><span>Analyze Food</span>';
  }
}

analyzeBtn.addEventListener('click', runAnalyze);

quantityConfirmBtn.addEventListener('click', async () => {
  if (!pendingAnalysis?.result) { quantityError.textContent = 'No detected food. Please analyze again.'; return; }
  try {
    const qty = normalizeQty(pendingAnalysis.result, quantityValue.value, quantityUnit.value);
    quantityError.textContent = '';
    setButtonLoading(quantityConfirmBtn, true, 'Calculating...');
    closeQuantityModal();
    analysisState.classList.add('show');
    await computeAndRender(pendingAnalysis.result, qty);
    analysisState.classList.remove('show');
    showToast('Nutrition calculated. You can save to diary.', 'success');
  } catch (err) {
    console.error(err);
    analysisState.classList.remove('show');
    quantityError.textContent = err.message || 'Could not calculate nutrition.';
    openQuantityModal(pendingAnalysis.result);
  } finally {
    setButtonLoading(quantityConfirmBtn, false);
    quantityConfirmBtn.textContent = 'Calculate nutrition';
  }
});

saveScanToDiaryBtn?.addEventListener('click', async () => {
  if (!lastRecord) { showToast('Analyze a food photo first.', 'error'); return; }
  const btn = saveScanToDiaryBtn;
  setButtonLoading(btn, true, 'Saving...');
  try {
    const meal = qs('#scanSaveMeal').value || 'snack';
    const date = qs('#scanSaveDate').value || todayISO();
    const nutritionForSave = { ...(lastRecord.nutrition || {}), serving_unit: lastRecord.serving_unit || lastRecord.nutrition?.serving_unit || 'g', serving_ml: lastRecord.serving_ml ?? lastRecord.nutrition?.serving_ml ?? null };
    await saveDiaryEntry(session?.user?.id || 'guest', {
      food_name: lastRecord.food_name,
      serving_grams: lastRecord.serving_grams,
      meal_category: meal,
      nutrition: nutritionForSave,
      source: lastRecord.source,
      image_url: lastRecord.image_url || null,
      scan_id: lastRecord.id && !String(lastRecord.id).startsWith('local_') ? lastRecord.id : null,
      notes: `Saved from scanner (${lastRecord.serving_description || ''})`.trim(),
      eaten_at: new Date(date + 'T12:00:00').toISOString(),
      eaten_date: date
    });
    showToast('Saved to food diary.', 'success');
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Could not save to diary.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Save to diary';
  }
});

openFullResultBtn?.addEventListener('click', () => {
  if (!lastRecord) { showToast('Analyze a food photo first.', 'error'); return; }
  sessionStorage.setItem('nutriscan_pending_result', JSON.stringify(lastRecord));
  location.href = 'results.html';
});

const manualForm = qs('#manualFoodForm');
const manualToggle = qs('#manualToggle');
manualToggle?.addEventListener('click', () => {
  manualForm.classList.toggle('open');
  manualToggle.setAttribute('aria-expanded', String(manualForm.classList.contains('open')));
});

qs('#manualLookupBtn')?.addEventListener('click', async () => {
  const name = qs('#manualName').value.trim();
  const amount = Number(qs('#manualGrams').value) || 100;
  const unit = qs('#manualUnit').value === 'ml' ? 'ml' : 'g';
  if (!name) { showToast('Enter a food name first.', 'error'); return; }
  const max = unit === 'ml' ? 3000 : 5000;
  if (amount < 1 || amount > max) { showToast(`Enter a serving size between 1 and ${max} ${unit}.`, 'error'); return; }
  const btn = qs('#manualLookupBtn');
  setButtonLoading(btn, true, 'Looking up...');
  try {
    const nutrition = await lookupNutrition({ foodName: name, servingGrams: amount, servingUnit: unit, servingMl: unit === 'ml' ? amount : null });
    const isMl = (nutrition.serving_unit || unit) === 'ml';
    const record = buildResultRecord({
      analysis: { food_name: name, category: 'Manual entry', ingredients: [], portion_estimate_grams: Number(nutrition.serving_grams || amount), portion_estimate_ml: isMl ? amount : null, serving_unit: isMl ? 'ml' : 'g', is_liquid: isMl, serving_description: `${amount} ${isMl ? 'ml' : 'g'} (manual)`, confidence: 1, multiple_items: false, items: [], notes: 'Manually entered food.', is_food: true },
      nutrition,
      imageDataUrl: null,
      mealCategory: qs('#manualMeal').value || 'snack'
    });
    record.manual = true;
    sessionStorage.setItem('nutriscan_pending_result', JSON.stringify(record));
    location.href = 'results.html';
  } catch (err) {
    showToast(err.message || 'Nutrition lookup failed.', 'error');
  } finally {
    setButtonLoading(btn, false);
    btn.textContent = 'Look up nutrition';
  }
});

