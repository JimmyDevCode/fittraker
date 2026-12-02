import * as Nutrition from './nutrition.ts';

// ---------- Utilidades ----------

export const $ = (id: string) => document.getElementById(id) as AppElement;
export const scrollBehavior = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
// Copia el texto de cada <th> a data-label para que las tablas apiladas (móvil) muestren su etiqueta.
export const labelCells = (tbody: AppElement) => {
  const heads = [...(tbody.closest('table') as AppElement & { tHead: HTMLTableSectionElement }).tHead.rows[0].cells].map(c => c.textContent as string);
  for (const row of tbody.rows) [...row.cells].forEach((c, i) => { if (c.colSpan === 1) c.dataset.label = heads[i]; });
};
export const nowIso = () => new Date().toISOString();
export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[ch]);
export const newId = () => ((window.crypto as Partial<Crypto> | undefined)?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const numOrNull = Nutrition.toNumberOrNull;

export function dateKey(d: Date) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function parseKey(k: string) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
export function slug(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}
