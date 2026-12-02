import * as Nutrition from './nutrition.js';
import { CONFIG_DESCRIPTIONS, CONFIG_FIELDS, EXTRAS, MACROS, MEALS } from './data.js';
import { $, addDays, dateKey, newId, numOrNull, parseKey, scrollBehavior, slug } from './utils.js';
import { account, change, connectGoogle, db, signOut, sync } from './store.js';
import { startLocal } from './shell.js';
import { bindWorkoutEvents, entriesOn, goTab, hasValue } from './training.js';
import { alertText, fillWeightForm, moveCalendar, renderFoodTable, selectDate, selectedDate, toggleCalendar, updateUnit } from './render.js';
import { addFromCatalog, loadCatalog, renderCatalog } from './catalog.js';
import { closeScan, lookupBarcode, pendingFoodSource, presentFood, setPendingFoodSource, setScanStatus, startScan, stopScan, toast } from './scanner.js';
import { addToShopping, clearDoneShopping, nameResults, removeShopItem, renderShopping, saveShopping, searchByName, shopping } from './shopping.js';
import { macrosFor } from './nutrition.js';
import { GSheets } from './sheets.js';

// ---------- Acciones ----------

/** @type {ReturnType<typeof setTimeout> | undefined} */
export let nameTimer;

/** @type {string | null} */
export let editingFoodId = null;
/** @type {Record<NutrientId, string>} */
export const FOOD_INPUTS = { k: 'foodK', p: 'foodP', c: 'foodC', f: 'foodF', fiber: 'foodFiber', sugar: 'foodSugar' };

/** @param {string | undefined} id */
export function startFoodEdit(id) {
  const food = db.foods.find(f => f.id === id);
  if (!food) return;
  goTab('ajustes');
  editingFoodId = /** @type {string} */ (id);
  setPendingFoodSource(null);
  $('foodName').value = food.name;
  $('foodUnit').value = food.unit;
  Object.entries(FOOD_INPUTS).forEach(([k, input]) => { $(input).value = hasValue(food[/** @type {NutrientId} */ (k)]) ? /** @type {any} */ (food[/** @type {NutrientId} */ (k)]) : ''; });
  $('foodState').value = Nutrition.normalizeState(food.state);
  $('foodFormTitle').textContent = `Editar: ${food.name}`;
  $('foodSubmit').textContent = 'Guardar cambios';
  $('foodCancel').hidden = false;
  $('foodForm').scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
  $('foodK').focus({ preventScroll: true });
}

export function resetFoodForm() {
  editingFoodId = null;
  setPendingFoodSource(null);
  $('foodForm').reset();
  $('foodFormTitle').textContent = 'Añadir alimento a mano';
  $('foodSubmit').textContent = 'Añadir alimento';
  $('foodCancel').hidden = true;
}

export function saveFood() {
  const name = $('foodName').value.trim();
  if (!name) return;
  const values = {
    name, unit: $('foodUnit').value,
    k: numOrNull($('foodK').value), p: numOrNull($('foodP').value),
    c: numOrNull($('foodC').value), f: numOrNull($('foodF').value),
    fiber: numOrNull($('foodFiber').value), sugar: numOrNull($('foodSugar').value),
    state: Nutrition.normalizeState($('foodState').value)
  };
  const warning = alertText(Nutrition.foodAlerts({ id: /** @type {string} */ (editingFoodId), ...values }));
  if (warning) toast(warning, 9000);
  const old = editingFoodId && db.foods.find(f => f.id === editingFoodId);
  if (!old) {
    change('Alimentos', { id: `${slug(name) || 'alimento'}-${Math.random().toString(36).slice(2, 6)}`, ...values, source: pendingFoodSource || 'Manual', active: true });
    resetFoodForm();
    return;
  }
  /** @param {unknown} a @param {unknown} b */
  const same = (a, b) => (hasValue(a) ? Number(a) : null) === (hasValue(b) ? Number(b) : null);
  const valuesChanged = [...MACROS, ...EXTRAS].some(m => !same(old[m.id], values[m.id]));
  const source = valuesChanged && old.source && !/editado/.test(old.source) ? `${old.source} (editado)` : old.source;
  const food = { ...old, ...values, source };
  change('Alimentos', food);

  // Los registros guardan los macros calculados al registrar; se recalculan solo si el usuario lo pide.
  const past = db.entries.filter(e => e.foodId === food.id && e.unit === food.unit);
  if (past.length && (valuesChanged || old.name !== name) &&
      confirm(`¿Actualizar también ${past.length} registro${past.length > 1 ? 's' : ''} anterior${past.length > 1 ? 'es' : ''} de ${name} con los nuevos valores?`)) {
    change('Registros', past.map(e => ({ ...e, food: name, state: Nutrition.normalizeState(food.state), ...macrosFor(food, e.amount) })));
  }
  resetFoodForm();
}

/** @param {string | undefined} id */
export function editEntry(id) {
  const e = db.entries.find(x => x.id === id);
  if (!e) return;
  const input = prompt(`Nueva cantidad (${e.unit}) para ${e.food}`, String(e.amount));
  if (input === null) return;
  const amount = numOrNull(input);
  if (!(/** @type {number} */ (amount) > 0)) { alert('Cantidad inválida'); return; }
  // Si el alimento cambió de base (g ↔ unidad) o ya no existe, se escala desde el propio registro.
  const food = db.foods.find(f => f.id === e.foodId);
  change('Registros', { ...e, amount, ...Nutrition.rescaleEntry(e, food, amount) });
}

/** @param {string | undefined} id */
export function deleteEntry(id) {
  const e = db.entries.find(x => x.id === id);
  if (e && confirm(`¿Eliminar ${e.food} (${e.amount} ${e.unit})?`)) change('Registros', { ...e, deleted: true });
}

export function copyPreviousDay() {
  const prevKey = dateKey(addDays(selectedDate, -1));
  const source = entriesOn(prevKey);
  if (!source.length) { alert('El día anterior no tiene registros.'); return; }
  if (!confirm(`¿Copiar ${source.length} alimentos del ${prevKey} a este día?`)) return;
  const date = dateKey(selectedDate);
  change('Registros', source.map(e => ({ ...e, id: newId(), date, deleted: false })));
}

export function exportCsv() {
  const header = ['fecha', 'comida', 'alimento', 'cantidad', 'unidad', 'kcal', 'proteina_g', 'carbohidratos_g', 'grasas_g', 'fibra_g', 'azucares_g', 'notas'];
  const rows = db.entries.toSorted((a, b) => a.date.localeCompare(b.date) || MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal))
    .map(e => [e.date, e.meal, e.food, e.amount, e.unit, e.k, e.p, e.c, e.f, e.fiber, e.sugar, e.notes || '']);
  const csv = '\ufeff' + [header, ...rows].map(r => r.map(x => '"' + String(x ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'fittracker-registros.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

export function defaultMeal() {
  const h = new Date().getHours();
  return h < 11 ? 'Desayuno' : h < 16 ? 'Almuerzo' : h < 19 ? 'Merienda' : 'Cena';
}

export function bindEvents() {
  $('meal').innerHTML = MEALS.map(m => `<option>${m}</option>`).join('');
  $('meal').value = defaultMeal();

  $('prevMonth').onclick = () => moveCalendar(-1);
  $('nextMonth').onclick = () => moveCalendar(1);
  $('toggleCalendar').onclick = toggleCalendar;
  $('today').onclick = () => selectDate(new Date());
  $('days').onclick = /** @param {DomEvent<PointerEvent>} e */ e => { const b = e.target.closest('[data-date]'); if (b) selectDate(parseKey(/** @type {string} */ (b.dataset.date))); };
  $('food').onchange = () => updateUnit(true);
  $('foodSearch').oninput = renderFoodTable;
  $('tpcaSearch').oninput = renderCatalog;
  $('tpcaSearch').onfocus = loadCatalog;
  $('openCatalog').onclick = () => {
    goTab('ajustes');
    $('foodsPanel').open = true;
    $('tpcaSearch').scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    $('tpcaSearch').focus({ preventScroll: true });
  };
  $('openScan').onclick = startScan;
  $('scanClose').onclick = closeScan;
  $('scanDialog').addEventListener('close', stopScan);
  $('scanName').oninput = () => { clearTimeout(nameTimer); nameTimer = setTimeout(searchByName, 450); };
  $('scanNameForm').onsubmit = e => { e.preventDefault(); clearTimeout(nameTimer); searchByName(); $('scanName').blur(); };
  $('scanX').onclick = closeScan;
  renderShopping();
  $('shopList').onclick = /** @param {DomEvent<PointerEvent>} e */ e => {
    const del = e.target.closest('[data-shop-del]');
    if (del) removeShopItem(del.dataset.shopDel);
  };
  $('shopList').onchange = /** @param {DomEvent} e */ e => {
    const t = e.target.closest('[data-shop-toggle]');
    const item = t && shopping.find(i => i.id === t.dataset.shopToggle);
    if (item) { item.done = t.checked; saveShopping(); }
  };
  $('shopClear').onclick = clearDoneShopping;
  $('scanResults').onclick = /** @param {DomEvent<PointerEvent>} e */ e => {
    const cart = e.target.closest('[data-cart]');
    if (cart) {
      const item = nameResults[/** @type {any} */ (cart.dataset.cart)];
      if (item) { addToShopping(item); cart.textContent = '✓'; }
      return;
    }
    const b = e.target.closest('[data-result]');
    const r = b && nameResults[/** @type {any} */ (b.dataset.result)];
    if (!r) return;
    closeScan();
    presentFood([r.name, r.brand].filter(Boolean).join(' · '), r.per100 || {}, [r.store], r.ean);
  };
  $('scanForm').onsubmit = e => {
    e.preventDefault();
    const code = $('scanCode').value.trim();
    if (!/^\d{8,14}$/.test(code)) { setScanStatus('El código debe tener entre 8 y 14 números.'); return; }
    closeScan();
    lookupBarcode(code);
  };
  $('tpcaResults').onclick = /** @param {DomEvent<PointerEvent>} e */ e => {
    const b = e.target.closest('[data-tpca]');
    if (b) addFromCatalog(b.dataset.tpca);
  };
  $('copyPrev').onclick = copyPreviousDay;
  $('export').onclick = exportCsv;
  $('sync').onclick = () => (account && !GSheets.hasToken() ? connectGoogle() : sync());
  bindWorkoutEvents();

  $('meals').onclick = /** @param {DomEvent<PointerEvent>} e */ e => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-del]');
    const add = e.target.closest('[data-add-meal]');
    if (add) {
      $('meal').value = /** @type {string} */ (add.dataset.addMeal);
      $('add').scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
      $('food').focus({ preventScroll: true });
    }
    if (edit) editEntry(edit.dataset.edit);
    if (del) deleteEntry(del.dataset.del);
  };

  $('weights').onclick = /** @param {DomEvent<PointerEvent>} e */ e => {
    const b = e.target.closest('[data-del-weight]');
    const w = b && db.weights.find(x => x.date === b.dataset.delWeight);
    if (w && confirm(`¿Eliminar el registro de peso del ${w.date}?`)) {
      change('Peso', { ...w, deleted: true });
      fillWeightForm();
    }
  };

  $('foods').onclick = /** @param {DomEvent<PointerEvent>} e */ e => {
    const edit = e.target.closest('[data-edit-food]');
    if (edit) { startFoodEdit(edit.dataset.editFood); return; }
    const b = e.target.closest('[data-hide-food]');
    const f = b && db.foods.find(x => x.id === b.dataset.hideFood);
    if (f && confirm(`¿Eliminar ${f.name}? Tus registros anteriores se conservan y puedes restaurarlo desde "Eliminados".`)) {
      if (editingFoodId === f.id) resetFoodForm();
      change('Alimentos', { ...f, active: false });
    }
  };
  $('deletedFoods').onclick = /** @param {DomEvent<PointerEvent>} e */ e => {
    const b = e.target.closest('[data-restore-food]');
    const f = b && db.foods.find(x => x.id === b.dataset.restoreFood);
    if (f) change('Alimentos', { ...f, active: true });
  };

  $('add').onsubmit = e => {
    e.preventDefault();
    const food = db.foods.find(f => f.id === $('food').value);
    const amount = numOrNull($('amount').value);
    if (!food || !(/** @type {number} */ (amount) > 0)) return;
    change('Registros', {
      id: newId(), date: dateKey(selectedDate), meal: $('meal').value, foodId: food.id, food: food.name,
      amount, unit: food.unit, state: Nutrition.normalizeState(food.state), ...macrosFor(food, amount), notes: '', deleted: false
    });
  };

  $('weightForm').onsubmit = e => {
    e.preventDefault();
    const weight = numOrNull($('weight').value);
    if (!(/** @type {number} */ (weight) > 0)) return;
    change('Peso', {
      date: dateKey(selectedDate), weight, waist: numOrNull($('waist').value), bodyFat: numOrNull($('bodyFat').value),
      note: $('weightNote').value.trim(), deleted: false
    });
    fillWeightForm();
  };

  $('foodForm').onsubmit = e => {
    e.preventDefault();
    saveFood();
  };
  $('foodCancel').onclick = resetFoodForm;

  $('goalsForm').onsubmit = e => {
    e.preventDefault();
    const rows = CONFIG_FIELDS.map(key => ({ key, value: numOrNull($('cfg-' + key).value) }))
      .filter(r => r.value != null && r.value !== Number(db.config[r.key]))
      .map(r => ({ ...r, description: CONFIG_DESCRIPTIONS[r.key] || '' }));
    if (rows.length) change('Config', rows);
  };

  $('googleSignIn').onclick = connectGoogle;
  $('landingSignIn').onclick = connectGoogle;
  $('bannerSignIn').onclick = connectGoogle;
  $('tryLocal').onclick = startLocal;
  $('reconnect').onclick = connectGoogle;
  $('signOut').onclick = signOut;

  window.addEventListener('online', sync);
}
