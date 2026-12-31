import * as Nutrition from './nutrition.ts';
import { CONFIG_FIELDS, DAY_NAMES, DEFAULT_CONFIG, EXTRAS, MACROS, MEALS_KEY, PROFILE_FIELDS } from './data.ts';
import { $, addDays, dateKey, esc, labelCells, parseKey } from './utils.ts';
import { db, meals } from './store.ts';
import { renderAccount } from './shell.ts';
import { activeFoods, activeTab, calendarSession, entriesOn, goal, hasValue, loggedSession, renderTabs, renderWorkout, sortedWeights, weekKeys } from './training.ts';
import { dayKcalGoal } from './goals.ts';
import { fmt1, fmtInt, round1, totals } from './nutrition.ts';

// ---------- Render ----------

export let selectedDate = new Date();
selectedDate.setHours(12, 0, 0, 0);
export let viewMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1, 12);
export const CALENDAR_KEY = 'fittracker-calendar-expanded';
export let calendarExpanded = localStorage.getItem(CALENDAR_KEY) === '1';

export function render() {
  renderTabs();
  renderWorkout();
  renderHeader();
  renderCalendar();
  renderMetrics();
  renderCardio();
  renderMeals();
  renderWeek();
  renderWeights();
  renderFoods();
  renderSummaries();
  renderStreaks();
}

// Racha de entreno: semanas seguidas (lunes a domingo) con al menos N días entrenados.
// Racha de proteína: días seguidos llegando a la meta.
// El periodo en curso suma si ya se cumplió, pero no rompe la racha mientras no termine.
export function trainingStreak() {
  const min = Number(db.config.meta_sesiones_semana) || DEFAULT_CONFIG.meta_sesiones_semana;
  const days = new Set(db.sets.map(x => x.date));
  const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
  const countWeek = (start: Date) => Array.from({ length: 7 }, (_, i) => dateKey(addDays(start, i))).filter(k => days.has(k)).length;
  let week = monday(parseKey(dateKey(new Date())));
  const thisWeek = countWeek(week);
  let streak = thisWeek >= min ? 1 : 0;
  const first = [...days].sort()[0];
  for (week = addDays(week, -7); first && dateKey(addDays(week, 6)) >= first; week = addDays(week, -7)) {
    if (countWeek(week) < min) break;
    streak++;
  }
  return { streak, thisWeek, min };
}

export function proteinStreak() {
  const target = goal(MACROS[1]);
  const byDate: Record<string, number> = {};
  db.entries.forEach(e => { byDate[e.date] = (byDate[e.date] || 0) + (Number(e.p) || 0); });
  const met = (k: string) => (byDate[k] || 0) >= target;
  let d = parseKey(dateKey(new Date()));
  const today = met(dateKey(d));
  let streak = today ? 1 : 0;
  for (d = addDays(d, -1); met(dateKey(d)); d = addDays(d, -1)) streak++;
  return { streak, today, todayP: round1(byDate[dateKey(new Date())] || 0), target };
}

export function renderStreaks() {
  const t = trainingStreak();
  const p = proteinStreak();
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  $('streaks').innerHTML =
    `<div class="streak${t.streak ? ' on' : ''}"><b>🏋️ ${plural(t.streak, 'semana', 'semanas')}</b>` +
    `<small>Esta semana: ${t.thisWeek}/${t.min} entrenos${t.thisWeek >= t.min ? ' ✓' : ''}</small></div>` +
    `<div class="streak${p.streak ? ' on' : ''}"><b>🥩 ${plural(p.streak, 'día', 'días')}</b>` +
    `<small>Proteína hoy: ${p.todayP}/${p.target} g${p.today ? ' ✓' : ''}</small></div>`;
}

export function renderSummaries() {
  $('goalsSummary').textContent = `· ${goal(MACROS[0])} kcal · ${goal(MACROS[1])} g proteína`;
  renderAccount();
}

export function renderHeader() {
  const weights = sortedWeights();
  const initial = Number(db.config.peso_inicial_kg) || DEFAULT_CONFIG.peso_inicial_kg;
  const last = weights[weights.length - 1];
  if (!last) {
    $('subtitle').textContent = `Peso inicial: ${round1(initial)} kg · registra tu primer peso en 📈 Progreso`;
    return;
  }
  const diff = round1(last.weight - initial);
  const days = Math.round((parseKey(dateKey(new Date())).getTime() - parseKey(last.date).getTime()) / 86400000);
  const when = days <= 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`;
  const parts = [
    `Peso actual: ${round1(last.weight)} kg`,
    `${diff > 0 ? '+' : ''}${diff} kg desde el inicio`,
    `pesado ${when}`
  ];
  if (days >= 7) parts.push('⚖️ toca pesarte');
  $('subtitle').textContent = parts.join(' · ');
}

export function renderCalendar() {
  const today = dateKey(new Date());
  const selected = dateKey(selectedDate);
  const kcalByDate: Record<string, number> = {};
  db.entries.forEach(e => { kcalByDate[e.date] = (kcalByDate[e.date] || 0) + (Number(e.k) || 0); });
  const training = activeTab === 'entreno';
  const weightByDate = activeTab === 'progreso' ? Object.fromEntries(db.weights.map(w => [w.date, w.weight])) : null;
  const dayButton = (d: Date) => {
    const k = dateKey(d);
    if (weightByDate) {
      const w = weightByDate[k];
      const cls = ['day', k === selected && 'active', k === today && 'today', w && 'has-data'].filter(Boolean).join(' ');
      return `<button class="${cls}" data-date="${k}"><span>${d.getDate()}</span><small>${w ? round1(w) + '<span class="unit"> kg</span>' : '—'}</small></button>`;
    }
    if (training) {
      const session = calendarSession(k);
      const cls = ['day', k === selected && 'active', k === today && 'today', session && 'has-data'].filter(Boolean).join(' ');
      return `<button class="${cls}" data-date="${k}"><span>${d.getDate()}</span><small>${session ? esc(session) : '—'}</small></button>`;
    }
    const has = k in kcalByDate;
    const cls = ['day', k === selected && 'active', k === today && 'today', has && 'has-data'].filter(Boolean).join(' ');
    return `<button class="${cls}" data-date="${k}"><span>${d.getDate()}</span><small>${has ? Math.round(kcalByDate[k]) + '<span class="unit"> kcal</span>' : '—'}</small></button>`;
  };

  const toggle = $('toggleCalendar');
  toggle.textContent = calendarExpanded ? 'Ver semana ▴' : 'Ver mes ▾';
  toggle.setAttribute('aria-expanded', String(calendarExpanded));
  $('prevMonth').setAttribute('aria-label', calendarExpanded ? 'Mes anterior' : 'Semana anterior');
  $('nextMonth').setAttribute('aria-label', calendarExpanded ? 'Mes siguiente' : 'Semana siguiente');

  const cells = DAY_NAMES.map(n => `<div class="weekhead">${n.slice(0, 3)}</div>`);
  let title;
  if (calendarExpanded) {
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1, 12);
    const offset = (first.getDay() + 6) % 7;
    const last = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0, 12).getDate();
    for (let i = 0; i < offset; i++) cells.push('<div class="day blank"></div>');
    for (let n = 1; n <= last; n++) cells.push(dayButton(new Date(first.getFullYear(), first.getMonth(), n, 12)));
    title = first.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' });
  } else {
    const days = weekKeys().map(parseKey);
    days.forEach(d => cells.push(dayButton(d)));
    const fmt = (d: Date) => d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
    title = `${fmt(days[0])} – ${fmt(days[6])} ${days[6].getFullYear()}`;
  }
  $('monthTitle').textContent = title.charAt(0).toUpperCase() + title.slice(1);
  $('days').innerHTML = cells.join('');
}

export function moveCalendar(step: number) {
  if (calendarExpanded) {
    viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + step, 1, 12);
    renderCalendar();
  } else {
    selectDate(addDays(selectedDate, step * 7));
  }
}

export const cardioOn = (key: string) => db.cardio.filter(c => c.date === key);
// Meta de kcal del día: base + parte de las kcal de cardio registradas.
export function kcalGoalOn(key: string) {
  const factor = Number(db.config.factor_reloj ?? DEFAULT_CONFIG.factor_reloj);
  return dayKcalGoal(goal(MACROS[0]), cardioOn(key).reduce((s, c) => s + (Number(c.kcal) || 0), 0), Number.isFinite(factor) ? factor : DEFAULT_CONFIG.factor_reloj);
}

export function renderCardio() {
  const list = cardioOn(dateKey(selectedDate));
  const extra = kcalGoalOn(dateKey(selectedDate)) - goal(MACROS[0]);
  $('cardioLabel').textContent = list.length ? `+${extra} kcal a la meta` : '';
  $('cardioList').innerHTML = list.map(c => `<div class="entry"><div>${esc(c.activity)}<br><small>${c.minutes ? esc(c.minutes) + ' min · ' : ''}${Math.round(c.kcal)} kcal del reloj</small></div>` +
    `<button type="button" class="link-btn" data-del-cardio="${esc(c.id)}" aria-label="Eliminar ${esc(c.activity)}">🗑️</button></div>`).join('');
}

export function renderMetrics() {
  const t = totals(entriesOn(dateKey(selectedDate)));
  $('metrics').innerHTML = MACROS.map(m => {
    const g = m.id === 'k' ? kcalGoalOn(dateKey(selectedDate)) : goal(m);
    const pct = g ? (t[m.id] / g) * 100 : 0;
    // Solo exceder las calorías es una alerta; más proteína no es un problema.
    const over = m.id === 'k' && pct > 105;
    const goalText = over ? `Meta: ${g} ${m.unit} · excedido por ${round1(t[m.id] - g)}` : `Meta: ${g} ${m.unit} · faltan ${Math.max(0, round1(g - t[m.id]))}`;
    const missing = t.missing[m.id] ? ` <small class="muted">(${t.missing[m.id]} sin dato)</small>` : '';
    return `<div class="metric m-${m.id}${over ? ' over' : ''}"><small>${m.label}</small><b>${round1(t[m.id])} <small>${m.unit}</small></b>${missing}` +
      `<small class="goal">${goalText}</small>` +
      `<div class="bar" role="progressbar" aria-label="${m.label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(Math.min(100, pct))}"><span style="width:${Math.min(100, pct)}%"></span></div></div>`;
  }).join('') + extrasLine(t);
  renderMiniStatus(t);
}

export function renderMiniStatus(t: Totals) {
  const [k, p] = [MACROS[0], MACROS[1]];
  const gk = kcalGoalOn(dateKey(selectedDate)), gp = goal(p);
  const pct = gk ? (t.k / gk) * 100 : 0;
  const over = pct > 105;
  const left = over ? `excedido por ${round1(t.k - gk)}` : `faltan ${Math.max(0, round1(gk - t.k))}`;
  const pctP = gp ? (t.p / gp) * 100 : 0;
  $('miniStatus').innerHTML =
    `<div class="mini-k${over ? ' over' : ''}"><b>🔥 ${round1(t.k)}<span class="muted"> / ${gk} kcal</span></b><small>${left}</small>` +
    `<div class="bar"><span style="width:${Math.min(100, pct)}%"></span></div></div>` +
    `<div class="mini-p"><b>🥩 ${round1(t.p)}<span class="muted"> / ${gp} g</span></b><small>faltan ${Math.max(0, round1(gp - t.p))}</small>` +
    `<div class="bar"><span style="width:${Math.min(100, pctP)}%"></span></div></div>`;
}

// Muestra la barra fija solo cuando el dashboard principal queda fuera de pantalla.
export const metricsObserver = new IntersectionObserver(([e]) => {
  $('miniStatus').hidden = e.isIntersecting || e.boundingClientRect.top > 0;
});
metricsObserver.observe($('metrics'));

export function extrasLine(t: Totals) {
  const parts = EXTRAS.map(x => {
    const missing = t.missing[x.id];
    const value = t[x.id] > 0 || !missing ? `${round1(t[x.id])} g` : '—';
    const note = missing ? ` <small class="muted">(${missing} sin dato)</small>` : '';
    return `<span>${x.icon} ${x.label}: <b>${value}</b>${note}</span>`;
  });
  return `<div class="extras">${parts.join('')}</div>`;
}

export const ORPHAN_MEAL = 'Sin comida asignada';

export function renderMeals() {
  const entries = entriesOn(dateKey(selectedDate));
  const configured = meals();
  // Comidas que ya no están en la lista pero tienen registros ese día se siguen mostrando con su nombre.
  const list = [...configured, ...new Set(entries.map(e => e.meal).filter(m => m && !configured.includes(m)))];
  fillMealSelect(configured);
  const day = Nutrition.dayBreakdown(entries, list);
  if (!day.consistent) console.error('FitTracker: los totales por comida no suman el total del día', day);
  $('dayLabel').textContent = selectedDate.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const card = (meal: string, i: number, list: Entry[], t: Totals) => {
    const items = list.length
      ? list.map(e => `<div class="entry"><div>${esc(e.food)}${e.meal !== meal ? ` <small class="muted">(${esc(e.meal) || 'sin comida'})</small>` : ''}<br><small>${esc(e.amount)} ${esc(e.unit)} · ${fmtInt(e.k, ' kcal')} · ${fmt1(e.p, ' g')} proteína</small></div>` +
          `<div class="actions"><button class="secondary" data-edit="${esc(e.id)}" aria-label="Editar cantidad de ${esc(e.food)}">✎</button>` +
          `<button class="danger" data-del="${esc(e.id)}" aria-label="Eliminar ${esc(e.food)}">×</button></div></div>`).join('')
      : `<button class="secondary add-meal" data-add-meal="${esc(meal)}">＋ Agregar</button>`;
    const macros = list.length
      ? `<div class="meal-macros"><span>P ${round1(t.p)} g</span><span>C ${round1(t.c)} g</span><span>G ${round1(t.f)} g</span></div>`
      : '';
    return `<details class="meal collapsible" style="order:${i}" data-meal="${esc(meal)}"${closedMeals.has(meal) ? '' : ' open'}><summary><div><div class="row"><b>${esc(meal)}</b>${list.length ? `<small>${Math.round(t.k)} kcal</small>` : ''}</div>${macros}</div></summary>${items}</details>`;
  };
  const cards = list.map((meal, i) => card(meal, i, day.byMeal[meal], day.mealTotals[meal]));
  // Registros sin comida (p. ej. editados a mano en la hoja): suman al día, así que se muestran.
  if (day.orphans.length) cards.push(card(ORPHAN_MEAL, list.length, day.orphans, day.orphanTotals));
  $('meals').innerHTML = cards.join('');
}

// Recuerda qué comidas están plegadas para que no se reabran al re-renderizar.
export function fillMealSelect(list: string[]) {
  const select = $('meal');
  const current = select.value;
  const html = list.map(m => `<option>${esc(m)}</option>`).join('');
  if (select.innerHTML === html) return;
  select.innerHTML = html;
  select.value = list.includes(current) ? current : defaultMeal(list);
}

export function defaultMeal(list = meals()) {
  const h = new Date().getHours();
  const byHour = h < 11 ? 'Desayuno' : h < 16 ? 'Almuerzo' : h < 19 ? 'Merienda' : 'Cena';
  return list.includes(byHour) ? byHour : list[0];
}

export const closedMeals = new Set();
$('meals').addEventListener('toggle', (e: DomEvent) => {
  const meal = e.target.dataset.meal;
  if (meal) e.target.open ? closedMeals.delete(meal) : closedMeals.add(meal);
}, true);

export function renderWeek() {
  const keys = weekKeys();
  const dayTotals = keys.map(k => totals(entriesOn(k)));
  const sum = totals(dayTotals);
  const logged = keys.filter(k => entriesOn(k).length).length;
  const cell = (t: Record<MacroId, number>, m: { id: MacroId }) => (m.id === 'k' ? Math.round(t[m.id]) : round1(t[m.id]) + ' g');
  const rows = keys.map((k, i) => `<tr><td>${DAY_NAMES[i]} <small class="muted">${k}</small></td>${MACROS.map(m => `<td>${cell(dayTotals[i], m)}</td>`).join('')}</tr>`);
  const avg = Object.fromEntries(MACROS.map(m => [m.id, logged ? sum[m.id] / logged : 0])) as Record<MacroId, number>;
  rows.push(`<tr class="foot"><td><b>Total</b></td>${MACROS.map(m => `<td><b>${cell(sum, m)}</b></td>`).join('')}</tr>`);
  rows.push(`<tr class="foot"><td><b>Promedio</b> <small class="muted">${logged} días con registros</small></td>${MACROS.map(m => `<td><b>${cell(avg, m)}</b></td>`).join('')}</tr>`);
  $('weekly').innerHTML = rows.join('');
  labelCells($('weekly'));
}

export function renderWeights() {
  const weights = sortedWeights();
  const key = dateKey(selectedDate);
  $('weightLabel').textContent = `Registro del ${key}`;
  const rows = weights.map((w, i) => ({ w, prev: weights[i - 1] })).reverse().slice(0, 10);
  $('weights').innerHTML = rows.length ? rows.map(({ w, prev }) => {
    const diff = prev ? round1(w.weight - prev.weight) : null;
    const diffCell = diff === null ? '—' : `<span class="delta">${diff > 0 ? '▲ +' : diff < 0 ? '▼ ' : ''}${diff} kg</span>`;
    return `<tr><td>${esc(w.date)}</td><td>${round1(w.weight)} kg</td><td>${diffCell}</td><td>${w.waist ? round1(w.waist) + ' cm' : '—'}</td>` +
      `<td>${w.bodyFat ? round1(w.bodyFat) + ' %' : '—'}</td><td>${esc(w.note)}</td>` +
      `<td><button class="danger" data-del-weight="${esc(w.date)}" aria-label="Eliminar peso del ${esc(w.date)}">×</button></td></tr>`;
  }).join('') : '<tr><td colspan="7" class="muted">Sin registros de peso</td></tr>';
  labelCells($('weights'));
}

export const normalizeText = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const stateTag = (f: Partial<Food>) => { const s = Nutrition.normalizeState(f.state); return s ? ` <small class="muted">· ${Nutrition.STATES[s]}</small>` : ''; };
// Solo informa: nunca cambia las kcal declaradas por la fuente.
export const importedTag = (f: Partial<Food>) => (Nutrition.isImported(f) ? ' <small class="muted">· No medido en Perú</small>' : '');
export const alertTag = (a: ReturnType<typeof Nutrition.foodAlerts>) => (a.level === 'warn' ? ` <span title="${esc(a.messages.join('\n'))}" aria-label="Revisar: ${esc(a.messages.join('. '))}">⚠️</span>` : '');
export const alertText = (a: ReturnType<typeof Nutrition.foodAlerts>) => (a.level ? `${a.level === 'warn' ? '⚠️ Revisar' : 'ℹ️'}: ${a.messages.join(' ')}` : '');

export function renderFoodTable() {
  const foods = activeFoods();
  const query = normalizeText($('foodSearch').value.trim());
  const shown = query ? foods.filter(f => normalizeText(f.name).includes(query)) : foods;
  $('foodCount').textContent = `(${foods.length})`;
  $('foods').innerHTML = shown.length ? shown.map(f => `<tr><td>${esc(f.name)}${stateTag(f)}${importedTag(f)}${alertTag(Nutrition.foodAlerts(f))}</td><td>${Nutrition.baseLabel(f.unit)}</td>` +
    `<td>${fmt1(f.k)}</td><td>${fmt1(f.p, ' g')}</td><td>${fmt1(f.c, ' g')}</td><td>${fmt1(f.f, ' g')}</td>` +
    `<td>${hasValue(f.fiber) ? round1(f.fiber) + ' g' : '—'}</td><td>${hasValue(f.sugar) ? round1(f.sugar) + ' g' : '—'}</td>` +
    `<td><div class="actions"><button class="secondary" data-edit-food="${esc(f.id)}" aria-label="Editar ${esc(f.name)}">✎</button>` +
    `<button class="danger" data-hide-food="${esc(f.id)}" aria-label="Eliminar ${esc(f.name)}">🗑</button></div></td></tr>`).join('')
    : '<tr><td colspan="9" class="muted">Ningún alimento coincide con la búsqueda</td></tr>';
  labelCells($('foods'));

  const deleted = db.foods.filter(f => f.active === false).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  $('deletedFoodsBox').hidden = !deleted.length;
  $('deletedCount').textContent = `(${deleted.length})`;
  $('deletedFoods').innerHTML = deleted.map(f => `<li><span>${esc(f.name)}</span>` +
    `<button class="secondary" data-restore-food="${esc(f.id)}" aria-label="Restaurar ${esc(f.name)}">Restaurar</button></li>`).join('');
}

export function renderFoods() {
  const foods = activeFoods();
  renderFoodTable();

  const select = $('food');
  const current = select.value;
  select.innerHTML = foods.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');
  if (foods.some(f => f.id === current)) select.value = current;
  updateUnit(false);
}

export function updateUnit(resetAmount: boolean) {
  const food = db.foods.find(f => f.id === $('food').value);
  if (!food) return;
  const changed = $('unit').value !== food.unit;
  $('unit').value = food.unit;
  if (resetAmount || changed) $('amount').value = food.unit === 'unidad' ? '3' : food.unit === 'ml' ? '250' : '100';
  const note = [Nutrition.stateNote(food), alertText(Nutrition.foodAlerts(food))].filter(Boolean).join(' ');
  $('foodHint').textContent = note;
  $('foodHint').hidden = !note;
}

export function fillForms() {
  CONFIG_FIELDS.forEach(k => { $('cfg-' + k).value = String(db.config[k] ?? DEFAULT_CONFIG[k]); });
  PROFILE_FIELDS.forEach(k => { $('cfg-' + k).value = db.config[k] == null ? '' : String(db.config[k]); });
  $('cfg-' + MEALS_KEY).value = meals().join(', ');
  fillWeightForm();
}

export function fillWeightForm() {
  const w = db.weights.find(x => x.date === dateKey(selectedDate));
  $('weight').value = String(w?.weight ?? '');
  $('waist').value = String(w?.waist ?? '');
  $('bodyFat').value = String(w?.bodyFat ?? '');
  $('weightNote').value = w?.note ?? '';
  ($('weightForm').querySelector('button') as AppElement).textContent = w ? 'Actualizar' : 'Guardar';
}

export function selectDate(d: Date) {
  selectedDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  viewMonth = new Date(d.getFullYear(), d.getMonth(), 1, 12);
  fillWeightForm();
  render();
}

export function toggleCalendar() {
  calendarExpanded = !calendarExpanded;
  localStorage.setItem(CALENDAR_KEY, calendarExpanded ? '1' : '0');
  viewMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1, 12);
  renderCalendar();
}
