import * as Nutrition from './nutrition.ts';
import { CONFIG_DESCRIPTIONS, CONFIG_FIELDS, EXTRAS, MACROS, MEALS_KEY, PROFILE_FIELDS } from './data.ts';
import { $, addDays, dateKey, newId, numOrNull, parseKey, scrollBehavior, slug } from './utils.ts';
import { account, change, connectGoogle, db, meals, signOut, sync } from './store.ts';
import { startLocal } from './shell.ts';
import { bindWorkoutEvents, entriesOn, goTab, hasValue, sortedWeights } from './training.ts';
import { alertText, fillMealSelect, fillWeightForm, moveCalendar, renderFoodTable, selectDate, selectedDate, toggleCalendar, updateUnit } from './render.ts';
import { addFromCatalog, loadCatalog, renderCatalog } from './catalog.ts';
import { closeScan, lookupBarcode, pendingFoodSource, presentFood, setPendingFoodSource, setScanStatus, startScan, stopScan, toast } from './scanner.ts';
import { addToShopping, clearDoneShopping, nameResults, removeShopItem, renderShopping, saveShopping, searchByName, shopping } from './shopping.ts';
import { GOALS, goalPlan, observedTdee, type GoalId } from './goals.ts';
import { macrosFor } from './nutrition.ts';
import { GSheets } from './sheets.ts';

// ---------- Acciones ----------

export let nameTimer: ReturnType<typeof setTimeout> | undefined;

export let editingFoodId: string | null = null;
export const FOOD_INPUTS: Record<NutrientId, string> = { k: 'foodK', p: 'foodP', c: 'foodC', f: 'foodF', fiber: 'foodFiber', sugar: 'foodSugar' };

export function startFoodEdit(id: string | undefined) {
  const food = db.foods.find(f => f.id === id);
  if (!food) return;
  goTab('ajustes');
  editingFoodId = id as string;
  setPendingFoodSource(null);
  $('foodName').value = food.name;
  $('foodUnit').value = food.unit;
  Object.entries(FOOD_INPUTS).forEach(([k, input]) => { $(input).value = hasValue(food[(k as NutrientId)]) ? (food[(k as NutrientId)] as any) : ''; });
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
  const warning = alertText(Nutrition.foodAlerts({ id: editingFoodId as string, ...values }));
  if (warning) toast(warning, 9000);
  const old = editingFoodId && db.foods.find(f => f.id === editingFoodId);
  if (!old) {
    change('Alimentos', { id: `${slug(name) || 'alimento'}-${Math.random().toString(36).slice(2, 6)}`, ...values, source: pendingFoodSource || 'Manual', active: true });
    resetFoodForm();
    return;
  }
  const same = (a: unknown, b: unknown) => (hasValue(a) ? Number(a) : null) === (hasValue(b) ? Number(b) : null);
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

export function editEntry(id: string | undefined) {
  const e = db.entries.find(x => x.id === id);
  if (!e) return;
  const input = prompt(`Nueva cantidad (${e.unit}) para ${e.food}`, String(e.amount));
  if (input === null) return;
  const amount = numOrNull(input);
  if (!((amount as number) > 0)) { alert('Cantidad inválida'); return; }
  // Si el alimento cambió de base (g ↔ unidad) o ya no existe, se escala desde el propio registro.
  const food = db.foods.find(f => f.id === e.foodId);
  change('Registros', { ...e, amount, ...Nutrition.rescaleEntry(e, food, amount) });
}

export function deleteEntry(id: string | undefined) {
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
  const order = meals();
  const rows = db.entries.toSorted((a, b) => a.date.localeCompare(b.date) || order.indexOf(a.meal) - order.indexOf(b.meal))
    .map(e => [e.date, e.meal, e.food, e.amount, e.unit, e.k, e.p, e.c, e.f, e.fiber, e.sugar, e.notes || '']);
  const csv = '\ufeff' + [header, ...rows].map(r => r.map(x => '"' + String(x ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'fittracker-registros.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

export function bindEvents() {
  fillMealSelect(meals());

  $('prevMonth').onclick = () => moveCalendar(-1);
  $('nextMonth').onclick = () => moveCalendar(1);
  $('toggleCalendar').onclick = toggleCalendar;
  $('today').onclick = () => selectDate(new Date());
  $('days').onclick = (e: DomEvent<PointerEvent>) => { const b = e.target.closest('[data-date]'); if (b) selectDate(parseKey(b.dataset.date as string)); };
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
  $('shopList').onclick = (e: DomEvent<PointerEvent>) => {
    const del = e.target.closest('[data-shop-del]');
    if (del) removeShopItem(del.dataset.shopDel);
  };
  $('shopList').onchange = (e: DomEvent) => {
    const t = e.target.closest('[data-shop-toggle]');
    const item = t && shopping.find(i => i.id === t.dataset.shopToggle);
    if (item) { item.done = t.checked; saveShopping(); }
  };
  $('shopClear').onclick = clearDoneShopping;
  $('scanResults').onclick = (e: DomEvent<PointerEvent>) => {
    const cart = e.target.closest('[data-cart]');
    if (cart) {
      const item = nameResults[(cart.dataset.cart as any)];
      if (item) { addToShopping(item); cart.textContent = '✓'; }
      return;
    }
    const b = e.target.closest('[data-result]');
    const r = b && nameResults[(b.dataset.result as any)];
    if (!r) return;
    closeScan();
    presentFood([r.name, r.brand].filter(Boolean).join(' · '), r.per100 || {}, [r.store], r.ean, r.unit);
  };
  $('scanForm').onsubmit = e => {
    e.preventDefault();
    const code = $('scanCode').value.trim();
    if (!/^\d{8,14}$/.test(code)) { setScanStatus('El código debe tener entre 8 y 14 números.'); return; }
    closeScan();
    lookupBarcode(code);
  };
  $('tpcaResults').onclick = (e: DomEvent<PointerEvent>) => {
    const b = e.target.closest('[data-tpca]');
    if (b) addFromCatalog(b.dataset.tpca);
  };
  $('copyPrev').onclick = copyPreviousDay;
  $('export').onclick = exportCsv;
  $('sync').onclick = () => (account && !GSheets.hasToken() ? connectGoogle() : sync());
  bindWorkoutEvents();

  $('meals').onclick = (e: DomEvent<PointerEvent>) => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-del]');
    const add = e.target.closest('[data-add-meal]');
    if (add) {
      $('meal').value = add.dataset.addMeal as string;
      $('add').scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
      $('food').focus({ preventScroll: true });
    }
    if (edit) editEntry(edit.dataset.edit);
    if (del) deleteEntry(del.dataset.del);
  };

  $('weights').onclick = (e: DomEvent<PointerEvent>) => {
    const b = e.target.closest('[data-del-weight]');
    const w = b && db.weights.find(x => x.date === b.dataset.delWeight);
    if (w && confirm(`¿Eliminar el registro de peso del ${w.date}?`)) {
      change('Peso', { ...w, deleted: true });
      fillWeightForm();
    }
  };

  $('foods').onclick = (e: DomEvent<PointerEvent>) => {
    const edit = e.target.closest('[data-edit-food]');
    if (edit) { startFoodEdit(edit.dataset.editFood); return; }
    const b = e.target.closest('[data-hide-food]');
    const f = b && db.foods.find(x => x.id === b.dataset.hideFood);
    if (f && confirm(`¿Eliminar ${f.name}? Tus registros anteriores se conservan y puedes restaurarlo desde "Eliminados".`)) {
      if (editingFoodId === f.id) resetFoodForm();
      change('Alimentos', { ...f, active: false });
    }
  };
  $('deletedFoods').onclick = (e: DomEvent<PointerEvent>) => {
    const b = e.target.closest('[data-restore-food]');
    const f = b && db.foods.find(x => x.id === b.dataset.restoreFood);
    if (f) change('Alimentos', { ...f, active: true });
  };

  $('add').onsubmit = e => {
    e.preventDefault();
    const food = db.foods.find(f => f.id === $('food').value);
    const amount = numOrNull($('amount').value);
    if (!food || !((amount as number) > 0)) return;
    change('Registros', {
      id: newId(), date: dateKey(selectedDate), meal: $('meal').value, foodId: food.id, food: food.name,
      amount, unit: food.unit, state: Nutrition.normalizeState(food.state), ...macrosFor(food, amount), notes: '', deleted: false
    });
  };

  $('weightForm').onsubmit = e => {
    e.preventDefault();
    const weight = numOrNull($('weight').value);
    if (!((weight as number) > 0)) return;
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

  const fillGoalPlan = () => {
    const goal = $('goalPreset').value as GoalId;
    if (!GOALS[goal]) return;
    const num = (k: string) => Number($('cfg-' + k).value);
    const last = sortedWeights().filter(w => !w.deleted).at(-1);
    const profile = { weightKg: last ? last.weight : num('peso_inicial_kg'), heightM: num('altura_m'), age: num('edad'), male: $('cfg-sexo').value === '1', activity: num('actividad') };
    if (!(profile.age > 0 && $('cfg-sexo').value !== '' && profile.activity > 0 && profile.weightKg > 0 && profile.heightM > 0)) {
      $('goalPresetHint').textContent = 'Completa edad, sexo y actividad para calcular tus metas.';
      return;
    }
    const kcalByDate: Record<string, number> = {};
    db.entries.forEach(e => { kcalByDate[e.date] = (kcalByDate[e.date] || 0) + (Number(e.k) || 0); });
    const plan = goalPlan(goal, profile, observedTdee(db.weights, kcalByDate, dateKey(new Date())));
    $('cfg-meta_kcal').value = String(plan.kcal);
    $('cfg-meta_proteina').value = String(plan.protein);
    $('cfg-meta_carbohidratos').value = String(plan.carbs);
    $('cfg-meta_grasas').value = String(plan.fat);
    $('goalPresetHint').textContent = `${GOALS[goal].label} (${GOALS[goal].hint}): gasto ${plan.source} ${plan.tdee} kcal con ${profile.weightKg} kg; proteína sobre ${plan.refWeight} kg de referencia. Ajusta si quieres y guarda.`;
  };
  ['goalPreset', 'cfg-edad', 'cfg-sexo', 'cfg-actividad', 'cfg-altura_m'].forEach(id => { $(id).onchange = fillGoalPlan; });

  $('cardioForm').onsubmit = e => {
    e.preventDefault();
    const kcal = numOrNull($('cardioKcal').value);
    if (!((kcal as number) > 0)) return;
    change('Cardio', {
      id: newId(), date: dateKey(selectedDate), activity: $('cardioActivity').value, minutes: numOrNull($('cardioMinutes').value),
      kcal, notes: '', deleted: false
    });
    $('cardioKcal').value = '';
    $('cardioMinutes').value = '';
  };
  $('cardioList').onclick = (e: DomEvent<PointerEvent>) => {
    const b = e.target.closest('[data-del-cardio]');
    const c = b && db.cardio.find(x => x.id === b.dataset.delCardio);
    if (c) change('Cardio', { ...c, deleted: true });
  };

  $('goalsForm').onsubmit = e => {
    e.preventDefault();
    const rows: { key: string, value: number | string | null, description: string }[] = [...CONFIG_FIELDS, ...PROFILE_FIELDS].map(key => ({ key, value: numOrNull($('cfg-' + key).value) }))
      .filter(r => r.value != null && r.value !== Number(db.config[r.key]))
      .map(r => ({ ...r, description: CONFIG_DESCRIPTIONS[r.key] || '' }));
    const mealList = [...new Set($('cfg-' + MEALS_KEY).value.split(',').map(m => m.trim()).filter(Boolean))].join(', ');
    if (mealList && mealList !== meals().join(', ')) rows.push({ key: MEALS_KEY, value: mealList, description: CONFIG_DESCRIPTIONS[MEALS_KEY] });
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
