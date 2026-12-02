import * as Nutrition from './nutrition.js';
import { $, esc } from './utils.js';
import { change, db } from './store.js';
import { activeFoods, hasValue } from './training.js';
import { alertTag, alertText, importedTag, normalizeText, updateUnit } from './render.js';
import { round1 } from './nutrition.js';

// ---------- Tabla Peruana de Composición de Alimentos ----------

/** @type {CatalogFood[] | null} */
export let catalog = null;
/** @type {Promise<void> | null} */
export let catalogLoading = null;

export function loadCatalog() {
  catalogLoading ||= fetch('data/tabla-peruana.json')
    .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then(data => {
      catalog = data.foods.map(/** @param {[string, string, number, Nutrient, Nutrient, Nutrient, Nutrient, Nutrient]} row */ ([code, name, group, k, p, c, f, fiber]) => ({
        code, id: catalogId(code), name, group: data.groups[group], k, p, c, f, fiber, unit: 'g',
        source: `Tabla Peruana INS · ${code}`, search: normalizeText(name)
      }));
      renderCatalog();
    })
    .catch(() => {
      catalogLoading = null;
      $('tpcaResults').innerHTML = '<p class="muted">No se pudo cargar la tabla. Revisa tu conexión.</p>';
    });
  return catalogLoading;
}

/** @param {string} code */
export const catalogId = code => `tpca-${code.toLowerCase()}`;

export function renderCatalog() {
  const query = normalizeText($('tpcaSearch').value.trim());
  if (!query) { $('tpcaResults').replaceChildren(); return; }
  if (!catalog) { $('tpcaResults').innerHTML = '<p class="muted">Cargando tabla…</p>'; loadCatalog(); return; }
  const words = query.split(/\s+/);
  const matches = catalog.filter(x => words.every(w => x.search.includes(w)))
    .sort((a, b) => (/** @type {number} */ (/** @type {unknown} */ (b.search.startsWith(words[0]))) - /** @type {number} */ (/** @type {unknown} */ (a.search.startsWith(words[0])))) || a.name.length - b.name.length)
    .slice(0, 30);
  const mine = new Set(activeFoods().map(f => f.id));
  /** @param {unknown} v */
  const val = (v, unit = ' g') => (hasValue(v) ? round1(v) + unit : '—');
  $('tpcaResults').innerHTML = matches.length ? matches.map(x => `<div class="tpca-item"><div><b>${esc(x.name)}</b>${importedTag(x)}` +
    `<small>${esc(x.group)} · ${val(x.k, ' kcal')} · P ${val(x.p)} · C ${val(x.c)} · G ${val(x.f)} · Fibra ${val(x.fiber)}${alertTag(Nutrition.foodAlerts(x))}</small></div>` +
    (mine.has(catalogId(x.code))
      ? '<span class="tpca-added">✓ En tu lista</span>'
      : `<button class="secondary" data-tpca="${esc(x.code)}" aria-label="Agregar ${esc(x.name)}">+ Agregar</button>`) +
    '</div>').join('') + (matches.length === 30 ? '<p class="hint">Mostrando 30 resultados. Escribe más para afinar.</p>' : '')
    : '<p class="muted">Sin resultados. Prueba con otra palabra (ej. "pechuga" en vez de "pechuga de pollo").</p>';
}

/** @param {string | undefined} code */
export function addFromCatalog(code) {
  const x = catalog?.find(item => item.code === code);
  if (!x) return;
  const id = catalogId(/** @type {string} */ (code));
  const existing = db.foods.find(f => f.id === id);
  // Un dato que la tabla no trae queda como null (sin dato), no como 0.
  const food = {
    ...(existing || {}), id, name: x.name, unit: 'g', k: x.k ?? null, p: x.p ?? null, c: x.c ?? null, f: x.f ?? null,
    fiber: x.fiber ?? null, sugar: existing?.sugar ?? null, state: Nutrition.normalizeState(existing?.state) || Nutrition.inferState(x.name),
    source: x.source, active: true
  };
  change('Alimentos', food);
  $('food').value = id;
  updateUnit(true);
  renderCatalog();
  $('tpcaStatus').textContent = [`Agregado: ${x.name}. Ya está elegido en "Registrar alimento".`, alertText(Nutrition.foodAlerts(food))].filter(Boolean).join(' ');
}
