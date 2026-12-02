import { $, scrollBehavior } from './utils.js';
import { db } from './store.js';
import { goTab, hasValue } from './training.js';
import { updateUnit } from './render.js';
import { FOOD_INPUTS, resetFoodForm } from './actions.js';
import { round1 } from './nutrition.js';

// ---------- Código de barras ----------

export const ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
/** @type {MediaStream | null} */
export let scanStream = null;
export let scanRunning = false;
/** @type {string | null} */
export let pendingFoodSource = null;

/** @type {ReturnType<typeof setTimeout> | undefined} */
export let toastTimer;

/** @param {string | null} source */
export function setPendingFoodSource(source) { pendingFoodSource = source; }
/** @param {string} text */
export function toast(text, ms = 5000) {
  // Con el escáner (modal) abierto el aviso quedaría detrás e inerte: se muestra dentro del diálogo.
  if ($('scanDialog').open) { setScanStatus(text); return; }
  let el = $('toast');
  if (!el) {
    el = /** @type {AppElement} */ (document.createElement('div'));
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/** @param {string} text */
export const setScanStatus = text => { $('scanStatus').textContent = text; };

/** @param {string} src */
export function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
}

// BarcodeDetector nativo (Chrome/Android); si no existe, ZXing cargado bajo demanda (Safari/iOS).
export async function makeDetector() {
  if ('BarcodeDetector' in window) {
    const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    return /** @param {AppElement} video */ async video => (await detector.detect(video))[0]?.rawValue;
  }
  if (!window.ZXing) await loadScript(ZXING_URL);
  const hints = new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E]]]);
  const reader = new ZXing.MultiFormatReader();
  reader.setHints(hints);
  const canvas = document.createElement('canvas');
  return /** @param {AppElement} video */ async video => {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).drawImage(video, 0, 0);
    try {
      const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(canvas)));
      return reader.decode(bitmap).getText();
    } catch { return null; }
  };
}

export function stopScan() {
  scanRunning = false;
  scanStream?.getTracks().forEach(t => t.stop());
  scanStream = null;
  $('scanVideo').srcObject = null;
}

export function closeScan() {
  stopScan();
  if ($('scanDialog').open) $('scanDialog').close();
}

export async function startScan() {
  $('scanCode').value = '';
  $('scanName').value = '';
  $('scanResults').replaceChildren();
  setScanStatus('');
  $('scanCam').hidden = false;
  $('scanDialog').showModal();
  if (!navigator.mediaDevices?.getUserMedia) {
    noCamera('Sin cámara disponible. Busca por nombre o escribe el código.');
    return;
  }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
    if (!$('scanDialog').open) { stopScan(); return; }
    const video = $('scanVideo');
    video.srcObject = scanStream;
    await video.play();
    setScanStatus('Apunta al código de barras…');
    scanRunning = true;
    const detect = await makeDetector();
    while (scanRunning) {
      const code = await detect(video).catch(() => null);
      if (code) { navigator.vibrate?.(60); closeScan(); lookupBarcode(code); return; }
      await new Promise(r => setTimeout(r, 250));
    }
  } catch {
    stopScan();
    noCamera('No pude usar la cámara. Busca por nombre o escribe el código.');
  }
}

/** @param {string} msg */
export function noCamera(msg) {
  $('scanCam').hidden = true;
  setScanStatus(msg);
  $('scanName').focus();
}

/** @param {string} message */
export function showFoodForm(message) {
  goTab('ajustes');
  $('foodsPanel').open = true;
  $('foodForm').scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
  $('foodName').focus({ preventScroll: true });
  toast(message);
}

/** @param {string} code */
export async function lookupBarcode(code) {
  const mine = db.foods.find(f => f.active !== false && f.source?.includes(`EAN ${code}`));
  if (mine) {
    $('food').value = mine.id;
    updateUnit(true);
    toast(`✅ Ya lo tienes: ${mine.name}. Quedó elegido en "Registrar alimento".`);
    $('add').scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    return;
  }
  toast('🔎 Buscando producto…', 10000);
  resetFoodForm();
  const sources = [];
  let name = '';
  /** @type {Record<string, any>} */
  let values = {};
  let networkError = false;

  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=product_name,brands,nutriments`);
    const data = await res.json();
    if (data.status === 1) {
      const n = data.product.nutriments || {};
      const brand = data.product.brands?.split(',')[0]?.trim();
      name = [data.product.product_name, brand].filter(Boolean).join(' · ');
      values = {
        k: n['energy-kcal_100g'] ?? (n.energy_100g != null ? n.energy_100g / 4.184 : null),
        p: n.proteins_100g, c: n.carbohydrates_100g, f: n.fat_100g, fiber: n.fiber_100g, sugar: n.sugars_100g
      };
      sources.push('Open Food Facts');
    }
  } catch { networkError = true; }

  // Si Open Food Facts no lo tiene o le faltan macros, completa con supermercados (/api/tienda).
  if (!['k', 'p', 'c', 'f'].every(k => hasValue(values[k]))) {
    try {
      const res = await fetch(`/api/tienda?ean=${encodeURIComponent(code)}`);
      const store = res.ok ? await res.json() : null;
      if (store?.found) {
        name ||= [store.name, store.brand].filter(Boolean).join(' · ');
        Object.entries(store.per100 || {}).forEach(([k, v]) => { if (!hasValue(values[k]) && hasValue(v)) values[k] = v; });
        sources.push(store.store);
      }
    } catch { networkError = true; }
  }

  if (!sources.length) {
    pendingFoodSource = `Código de barras · EAN ${code}`;
    showFoodForm(networkError
      ? '📡 No pude consultar los catálogos (¿sin internet?). Puedes llenarlo a mano.'
      : `❌ No encontré el código ${code}. Llénalo a mano desde la etiqueta y quedará guardado con ese código.`);
    return;
  }
  presentFood(name, values, sources, code);
}

/** @param {string} name @param {Record<string, any>} values @param {string[]} sources @param {string} [code] */
export function presentFood(name, values, sources, code) {
  resetFoodForm();
  pendingFoodSource = `${sources.join(' + ')}${code ? ` · EAN ${code}` : ''}`;
  $('foodName').value = name;
  $('foodUnit').value = 'g';
  Object.entries(FOOD_INPUTS).forEach(([k, input]) => { $(input).value = hasValue(values[k]) ? String(round1(values[k])) : ''; });
  const missing = ['k', 'p', 'c', 'f'].filter(k => !hasValue(values[k])).length;
  showFoodForm(missing
    ? `⚠️ Encontrado en ${sources.join(' y ')}, pero faltan datos. Completa los macros desde la etiqueta (por 100 g).`
    : `✅ Encontrado en ${sources.join(' y ')}. Revisa los valores (por 100 g) y toca "Añadir alimento".`);
}
