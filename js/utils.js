import * as Nutrition from './nutrition.js';

// ---------- Utilidades ----------

/** @type {(id: string) => AppElement} */
export const $ = id => /** @type {AppElement} */ (document.getElementById(id));
export const scrollBehavior = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
// Copia el texto de cada <th> a data-label para que las tablas apiladas (móvil) muestren su etiqueta.
/** @param {AppElement} tbody */
export const labelCells = tbody => {
  const heads = [.../** @type {AppElement & { tHead: HTMLTableSectionElement }} */ (tbody.closest('table')).tHead.rows[0].cells].map(c => /** @type {string} */ (c.textContent));
  for (const row of tbody.rows) [...row.cells].forEach((c, i) => { if (c.colSpan === 1) c.dataset.label = heads[i]; });
};
export const nowIso = () => new Date().toISOString();
/** @param {unknown} v */
export const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
export const newId = () => (/** @type {Partial<Crypto> | undefined} */ (window.crypto)?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const numOrNull = Nutrition.toNumberOrNull;

/** @param {Date} d */
export function dateKey(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
/** @param {string} k */
export function parseKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
/** @param {Date} d @param {number} n */
export function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
/** @param {string} s */
export function slug(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}
