import { $, esc } from './utils.ts';
import { readJson } from './store.ts';
import { hasValue } from './training.ts';
import { toast } from './scanner.ts';
import { round1 } from './nutrition.ts';

// ---------- Lista de compras (solo local, no se sincroniza) ----------

export const SHOP_KEY = 'fittracker-shopping';
export let shopping: ShopItem[] = readJson(SHOP_KEY) || [];

export function saveShopping() {
  localStorage.setItem(SHOP_KEY, JSON.stringify(shopping));
  renderShopping();
}

export function renderShopping() {
  $('shopCount').textContent = shopping.length ? `(${shopping.filter(i => !i.done).length} pendientes)` : '';
  $('shopEmpty').hidden = shopping.length > 0;
  $('shopFoot').hidden = !shopping.length;
  $('shopList').innerHTML = shopping.map(i => {
    const detail = [i.store, i.price ? `S/ ${i.price.toFixed(2)}` : 'sin precio', i.deal ? 'en oferta' : ''].filter(Boolean).map(esc).join(' · ');
    const name = i.url ? `<a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.name)}</a>` : esc(i.name);
    return `<div class="shop-item ${i.done ? 'done' : ''}"><input type="checkbox" data-shop-toggle="${i.id}" ${i.done ? 'checked' : ''} aria-label="Comprado"><div>${name}<small>${detail}</small></div><button type="button" class="secondary shop-del" data-shop-del="${i.id}" aria-label="Quitar">✕</button></div>`;
  }).join('');
  const total = shopping.filter(i => !i.done).reduce((t, i) => t + (i.price || 0), 0);
  $('shopTotal').textContent = `Total pendiente: S/ ${total.toFixed(2)}`;
}

export function addToShopping(r: StoreResult) {
  const id = `${r.store}|${r.ean || r.name}`;
  if (shopping.some(i => i.id === id)) { toast('Ya está en tu lista 🛒'); return; }
  shopping.push({ id, name: r.name, store: r.store, price: r.price, deal: !!r.listPrice, url: r.url, done: false });
  saveShopping();
  $('shopPanel').open = true;
}

export function removeShopItem(id: string | undefined) { shopping = shopping.filter(i => i.id !== id); saveShopping(); }

export function clearDoneShopping() { shopping = shopping.filter(i => !i.done); saveShopping(); }

export let nameResults: StoreResult[] = [];

export async function searchByName() {
  const q = $('scanName').value.trim();
  const box = $('scanResults');
  if (q.length < 2) { box.replaceChildren(); return; }
  box.innerHTML = '<div class="scan-skel"></div>'.repeat(3);
  try {
    const res = await fetch(`/api/tienda?q=${encodeURIComponent(q)}`);
    if (!res.ok) throw new Error();
    nameResults = (await res.json()).results || [];
  } catch {
    box.innerHTML = '<p class="muted scan-state">📡 No pude buscar (sin internet o servicio caído). Toca Buscar para reintentar.</p>';
    return;
  }
  nameResults.sort((a, b) => Number(hasValue(b.per100?.k)) - Number(hasValue(a.per100?.k)));
  box.innerHTML = nameResults.length
    ? nameResults.map((r, i) => {
        const p = r.per100 || {};
        const chips = hasValue(p.k)
          ? `<i>${round1(p.k)} kcal</i><i>P ${round1(p.p ?? 0)}</i><i>C ${round1(p.c ?? 0)}</i><i>G ${round1(p.f ?? 0)}</i><i class="store">/100 ${r.unit || 'g'}</i>`
          : '<i class="off">sin macros · los completas tú</i>';
        const meta = [r.quantity, r.store].filter(Boolean).map(esc).join(' · ');
        const off = r.listPrice && r.price ? Math.round((1 - r.price / r.listPrice) * 100) : 0;
        const price = r.price
          ? `<span class="scan-price"><b>S/ ${r.price.toFixed(2)}</b>${off ? `<s>S/ ${(r.listPrice as number).toFixed(2)}</s>` : ''}</span>`
          : '';
        const deal = off ? '<i class="deal">OFERTA -' + off + '%</i>' : '';
        return `<div class="scan-row"><button type="button" class="tpca-item scan-result" data-result="${i}"><span><b>${esc(r.name)}</b>${price}<span class="scan-chips">${deal}${chips}</span>${meta ? `<small>${meta}</small>` : ''}</span><span aria-hidden="true">›</span></button><button type="button" class="secondary scan-cart" data-cart="${i}" aria-label="Agregar a la lista de compras">🛒</button></div>`;
      }).join('')
    : '<p class="muted scan-state">Sin resultados para esa palabra. Prueba más corta (ej. "galleta").</p>';
}
