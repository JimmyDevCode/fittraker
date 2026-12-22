import * as Nutrition from './nutrition.ts';
import { BLOCK_KEY, BLOCK_START_KEY, BLOCKS, CONFIG_DESCRIPTIONS, DAY_NAMES, DEFAULT_CONFIG, PULLUP_MAX_KEY, VOLUME_DATE_KEY, VOLUME_KEY, VOLUME_STEPS, VOLUME_WAIT_DAYS } from './data.ts';
import type { VolumeBump, VolumeStep } from './data.ts';
import { $, addDays, dateKey, esc, labelCells, numOrNull, parseKey } from './utils.ts';
import { change, db } from './store.ts';
import { render, selectedDate } from './render.ts';
import { round1 } from './nutrition.ts';

// ---------- Dominio ----------

export const goal = (m: { goal: string }) => Number(db.config[m.goal]) || DEFAULT_CONFIG[m.goal];
export const activeFoods = () => db.foods.filter(f => f.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'es'));
export const entriesOn = (key: string) => db.entries.filter(e => e.date === key);

// Cálculos en nutrition.js: sin redondeo interno y sin convertir datos faltantes en 0.
export const hasValue = Nutrition.isKnown;

export function weekKeys() {
  const dow = (selectedDate.getDay() + 6) % 7;
  return DAY_NAMES.map((_, i) => dateKey(addDays(selectedDate, i - dow)));
}

export const sortedWeights = () => db.weights.toSorted((a, b) => a.date.localeCompare(b.date));

// ---------- Entrenamiento ----------

export const TAB_KEY = 'fittracker-tab';
export const TABS = ['hoy', 'entreno', 'progreso', 'ajustes'];
export const WEIGHT_STEP = 2.5;
export let activeTab = TABS.includes(localStorage.getItem(TAB_KEY) as string) ? (localStorage.getItem(TAB_KEY) as string) : 'hoy';
export const sessionPick: Record<string, string | undefined> = {}; // sesión elegida a mano por fecha (si aún no hay series)
export const drafts: Record<string, Record<string, string>> = {};      // valores escritos y aún no guardados, para no perderlos al re-renderizar
export const extraSets: Record<string, number> = {};   // filas extra añadidas con "+ Serie"

export const roundStep = (w: number) => Math.round(w / WEIGHT_STEP) * WEIGHT_STEP;
export const fmtKg = (w: unknown) => `${round1(w)} kg`;
export const shortDate = (k: string) => parseKey(k).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
export const activeRoutine = () => db.routine.filter(x => x.active !== false);
export const exercisesOf = (session: string, key?: string) => {
  const block = key ? blockOn(key) : null;
  return activeRoutine().filter(x => x.session === session).sort((a, b) => (a.order || 0) - (b.order || 0))
    .map(x => (block && block.def.reduce(x) && x.sets > 1 ? { ...x, sets: x.sets - 1, reducedBy: 1 } : x));
};
export const setsOn = (key: string) => db.sets.filter(x => x.date === key);
export const setKey = (date: string, exId: string | undefined, n: number | string | undefined) => `${date}|${exId}|${n}`;

export function sessions() {
  const byName: Record<string, number> = {};
  activeRoutine().forEach(x => {
    const day = DAY_NAMES.indexOf(x.day);
    if (!(x.session in byName) || (day >= 0 && day < byName[x.session])) byName[x.session] = day >= 0 ? day : 99;
  });
  return Object.keys(byName).sort((a, b) => byName[a] - byName[b]).map(name => ({ name, day: byName[name] }));
}

const BLOCK_SESSIONS = BLOCKS.map(b => b.session);

// Sesión más frecuente entre las series del día (sin contar los bloques, que se hacen aparte).
export function loggedSession(key: string) {
  const count: Record<string, number> = {};
  setsOn(key).forEach(x => { if (!BLOCK_SESSIONS.includes(x.session)) count[x.session] = (count[x.session] || 0) + 1; });
  return Object.keys(count).sort((a, b) => count[b] - count[a])[0] || null;
}

// Para el calendario: la sesión del día o la del bloque si solo hubo series del bloque.
export const calendarSession = (key: string) => loggedSession(key) || setsOn(key).find(x => BLOCK_SESSIONS.includes(x.session))?.session || null;

// ---------- Bloques de especialización ----------

const isDateKey = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
const daysBetween = (from: string, to: string) => Math.round((parseKey(to).getTime() - parseKey(from).getTime()) / 86400000);
export const pullupMax = () => Math.max(1, Math.round(Number(db.config[PULLUP_MAX_KEY]) || 5));

function lastBlock() {
  const def = BLOCKS.find(b => b.id === db.config[BLOCK_KEY]);
  const start = db.config[BLOCK_START_KEY];
  return def && isDateKey(start) ? { def, start: String(start) } : null;
}

// Estado del bloque en una fecha (semana, día, sesión y ejercicios de hoy) o null si no hay bloque en curso.
export function blockOn(key: string) {
  const last = lastBlock();
  if (!last) return null;
  const { def, start } = last;
  const day = daysBetween(start, key) + 1;
  if (day < 1 || day > def.days) return null;
  const dates = Array.from({ length: def.days }, (_, i) => dateKey(addDays(parseKey(start), i)))
    .filter(k => !def.trainDays || def.trainDays.includes((parseKey(k).getDay() + 6) % 7));
  const n = dates.indexOf(key) + 1;
  // Los días que pasan de semanas completas (29 y 30) cuentan en la última semana.
  const weeks = Math.max(1, Math.floor(def.days / 7));
  const week = Math.min(Math.ceil(day / 7), weeks);
  const plan = n ? def.plan({ n, day, week, last: n === dates.length, max: pullupMax() }) : null;
  const variant = n ? (n - 1) % def.variants.length : 0;
  const exercises = plan ? def.variants[variant].map(x => ({
    ...x, sets: plan.sets, ...(plan.reps ? { repsMin: plan.reps[0], repsMax: plan.reps[1] } : {}),
    ...(def.trainDays ? { planText: `📋 Plan de hoy: ${plan.text}.` } : {})
  })) : [];
  return {
    def, start, day, week, weeks, n, sessions: dates.length, plan, exercises,
    variant: def.variants.length > 1 ? 'AB'[variant] : '', next: dates.find(k => k > key) || null
  };
}

export const findExercise = (id: string | undefined) =>
  db.routine.find(x => x.id === id) || BLOCKS.flatMap(b => b.variants.flat()).find(x => x.id === id);

const configRow = (key: string, value: string | number) => ({ key, value, description: CONFIG_DESCRIPTIONS[key] || '' });

export function startBlock(id: string, max?: number | null) {
  const rows = [configRow(BLOCK_KEY, id), configRow(BLOCK_START_KEY, dateKey(new Date()))];
  if (max && max > 0) rows.push(configRow(PULLUP_MAX_KEY, Math.round(max)));
  change('Config', rows);
}

export const stopBlock = () => change('Config', configRow(BLOCK_START_KEY, ''));

// ---------- Ajuste de volumen ----------
export const volumeStep = () => Math.min(VOLUME_STEPS.length, Math.max(0, Number(db.config[VOLUME_KEY]) || 0));

function bumpTarget(b: VolumeBump) {
  const own = db.routine.find(x => x.id === b.id && x.active !== false);
  return own || activeRoutine().find(x => x.session === b.session && x.muscle === b.muscle) || null;
}

// Devuelve las filas a escribir en la hoja Rutina (sign = 1 aplica, -1 deshace).
export function volumeRows(step: VolumeStep, sign: 1 | -1) {
  const rows = new Map<string, RoutineItem>();
  step.bumps.forEach(b => {
    const ex = bumpTarget(b);
    if (!ex) return;
    const cur = rows.get(ex.id) || { ...ex };
    cur.sets = Math.max(1, (Number(cur.sets) || 0) + sign * b.add);
    rows.set(ex.id, cur);
  });
  (step.adds || []).forEach(a => {
    const own = db.routine.find(x => x.id === a.id);
    if (sign < 0) { if (own) rows.set(a.id, { ...own, active: false }); return; }
    const anchor = activeRoutine().filter(x => x.session === a.session);
    if (!anchor.length && !own) return;
    rows.set(a.id, { ...a, ...(own ? { name: own.name, notes: own.notes, order: own.order } : {}), day: anchor[0]?.day || a.day, active: true });
  });
  return [...rows.values()];
}

export function applyVolume(sign: 1 | -1) {
  const cur = volumeStep();
  const step = VOLUME_STEPS[sign > 0 ? cur : cur - 1];
  if (!step) return;
  change('Rutina', volumeRows(step, sign));
  change('Config', [configRow(VOLUME_KEY, cur + sign), configRow(VOLUME_DATE_KEY, sign > 0 ? dateKey(new Date()) : '')]);
}

function volumeHtml() {
  const cur = volumeStep();
  const next = VOLUME_STEPS[cur];
  const since = String(db.config[VOLUME_DATE_KEY] || '');
  const ready = cur === 0 || !isDateKey(since) ? null : dateKey(addDays(parseKey(since), VOLUME_WAIT_DAYS));
  const wait = ready && ready > dateKey(new Date());
  const shoulders = blockOn(dateKey(new Date()))?.def.id === 'hombros'
    ? '<p class="hint">Tienes el bloque de hombros activo: mejor espera a terminarlo antes de subir más volumen.</p>' : '';
  const done = cur ? `<p class="hint">✅ ${esc(VOLUME_STEPS[cur - 1].title)} aplicado${isDateKey(since) ? ` (${shortDate(since)})` : ''} · <button class="link-btn" data-volume="undo">Deshacer</button></p>` : '';
  const body = next
    ? `<ul>${next.changes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` + shoulders +
      (wait ? `<p class="hint">Disponible desde el ${shortDate(ready as string)} · dale 2–3 semanas al paso anterior. Si estás en déficit o no te recuperas bien, quédate más tiempo.</p>`
        : `<button data-volume="apply">Aplicar ${esc(next.title.toLowerCase())}</button>`)
    : '<p class="muted">Ya aplicaste todos los pasos. Mantén este volumen mientras sigas progresando.</p>';
  return `<div class="block-option"><h3>📈 Ajuste de volumen <small class="muted">· ${cur} de ${VOLUME_STEPS.length}</small></h3>` +
    `<p class="hint">Más series dan más músculo, pero cada serie extra rinde menos: se sube poco a poco solo donde tu rutina va corta. Actualiza tu hoja Rutina.</p>` +
    done + body + '</div>';
}

function blockHtml(key: string, daySets: SetLog[]) {
  const block = blockOn(key);
  if (!block) {
    const last = lastBlock();
    const ended = last && daysBetween(last.start, key) >= last.def.days
      ? `<p class="hint">Tu bloque de ${esc(last.def.title.toLowerCase())} terminó el ${shortDate(dateKey(addDays(parseKey(last.start), last.def.days - 1)))} · descansa 2–3 semanas antes de repetir el mismo.</p>` : '';
    const cards = BLOCKS.map(b => `<div class="block-option"><h3>${b.emoji} ${esc(b.title)} <small class="muted">· ${b.trainDays ? `${b.days / 7} semanas` : `${b.days} días`}</small></h3>` +
      `<p>${esc(b.summary)}</p><p class="hint">${esc(b.evidence)} ${esc(b.reduceNote)}</p>` +
      (b.id === 'dominadas' ? `<label for="pullupMax">¿Cuántas dominadas seguidas haces hoy?</label><input id="pullupMax" type="number" min="1" max="50" step="1" inputmode="numeric" value="${pullupMax()}">` : '') +
      `<button data-block-start="${esc(b.id)}">Empezar hoy</button></div>`).join('');
    return `<details class="panel collapsible blocks"><summary><h2>🎯 Bloques de especialización</h2></summary>` +
      `<p class="muted">Prioriza un grupo durante unas semanas con volumen extra. Uno a la vez: el resto de tu rutina baja un poco para que te recuperes.</p>` +
      ended + cards + '</details>';
  }
  const { def, plan } = block;
  const target = block.exercises.reduce((n, ex) => n + ex.sets, 0);
  const done = daySets.filter(x => x.session === def.session).length;
  const progress = def.trainDays ? (block.n ? `Sesión ${block.n} de ${block.sessions}` : 'Descanso') : `Día ${block.day} de ${def.days}`;
  const today = plan
    ? `Hoy${block.variant ? ` (día ${block.variant})` : ''}: <b>${esc(plan.text)}</b>. ${plan.note ? esc(plan.note) + ' ' : ''}` +
      (def.trainDays ? '' : 'Hazlas antes de tu rutina; si hoy descansas, haz solo esto.')
    : `Hoy descansas de ${esc(def.title.toLowerCase())}.${block.next ? ` Próxima sesión: el ${esc(parseKey(block.next).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }))}` : ' Ya no quedan sesiones en este bloque'}`;
  const head = `<section class="panel blocks"><div class="row"><h2>${def.emoji} Bloque de ${esc(def.title.toLowerCase())}</h2>` +
    `<span class="badge${plan && done >= target ? ' done' : ''}">Semana ${block.week} de ${block.weeks} · ${progress}</span></div>` +
    `<p>${today}</p><p class="hint">${esc(def.reduceNote)}</p>` +
    `<button class="link-btn" data-block-stop>Terminar bloque</button></section>`;
  return head + block.exercises.map(ex => exerciseCard(ex, def.emoji + ' ', key, daySets)).join('');
}

// Sugerencia: la primera sesión de la semana que aún no hiciste antes de esta fecha.
export function suggestedSession(key: string) {
  const list = sessions();
  if (!list.length) return null;
  const done = new Set(weekKeys().filter(k => k < key).map(loggedSession).filter(Boolean));
  const next = list.find(x => !done.has(x.name));
  return (next || list.find(x => x.day === (parseKey(key).getDay() + 6) % 7) || list[0]).name;
}

export function currentSession(key: string) {
  return sessionPick[key] || loggedSession(key) || suggestedSession(key);
}

export function lastPerformance(exId: string, beforeKey: string) {
  const prev = db.sets.filter(x => x.exerciseId === exId && x.date < beforeKey);
  if (!prev.length) return null;
  const date = prev.reduce((m, x) => (x.date > m ? x.date : m), '');
  return { date, sets: prev.filter(x => x.date === date).sort((a, b) => a.setNo - b.setNo) };
}

// Doble progresión: si todas las series llegaron al tope del rango, sube peso; si no, suma reps.
export function progression(ex: RoutineItem, last: { date: string, sets: SetLog[] } | null) {
  // Bloques con plan fijo (p. ej. dominadas): se sigue el plan, sin doble progresión.
  if (ex.planText) return { weight: last ? Math.max(...last.sets.map(x => Number(x.weight) || 0)) : 0, reps: ex.repsMin, text: ex.planText, cls: '' };
  if (!last) return { weight: null, reps: ex.repsMin, text: `Primera vez: elige un peso que te deje RIR ${ex.rirTarget || '1–2'} en ${ex.repsMin}–${ex.repsMax} reps.`, cls: '' };
  const top = Math.max(...last.sets.map(x => Number(x.weight) || 0));
  const work = last.sets.filter(x => Number(x.weight) === top);
  const allTop = work.length >= ex.sets && work.every(x => (x.reps as number) >= ex.repsMax);
  if (allTop && top > 0) {
    return { weight: top + WEIGHT_STEP, reps: ex.repsMin, text: `⬆️ Sube a ${fmtKg(top + WEIGHT_STEP)}: llegaste a ${ex.repsMax} reps en todas las series.`, cls: 'up' };
  }
  if (allTop) return { weight: top, reps: ex.repsMax, text: '⬆️ Llegaste al tope de reps: añade carga o dificultad.', cls: 'up' };
  return { weight: top, reps: null, text: `🔄 Mantén ${fmtKg(top)} y busca +1 rep por serie hasta llegar a ${ex.repsMax}.`, cls: '' };
}

export function warmupHtml(ex: RoutineItem, weight: number) {
  const steps = [...String(ex.warmup || '').matchAll(/(\d+(?:[.,]\d+)?)\s*%\s*[x×]\s*(\d+(?:\s*[-–]\s*\d+)?)/gi)];
  if (!steps.length) return '';
  const items = steps.map(([, pct, reps]) => {
    const p = Number(pct.replace(',', '.'));
    const load = weight > 0 ? `<b>${fmtKg(roundStep(weight * p / 100))}</b> × ${esc(reps)} reps <small class="muted">(${p}% de tu peso)</small>`
      : `${esc(reps)} reps con el <b>${p}%</b> del peso que usarás`;
    return `<li>${load}</li>`;
  }).join('');
  return `<div class="warmup"><b>🔥 Calentamiento antes de empezar</b> <small class="muted">· no cuenta como serie</small><ol>${items}</ol></div>`;
}

// Las notas tienen el formato "2–3 min | técnica"; la parte antes de "|" es el descanso.
export function splitNotes(notes: unknown) {
  const [head, ...rest] = String(notes || '').split('|');
  return rest.length && /\d\s*(min|seg|s)\b/i.test(head) ? { rest: head.trim(), tech: rest.join('|').trim() } : { rest: '', tech: String(notes || '').trim() };
}

export function renderTabs() {
  document.querySelectorAll('[data-tab]').forEach(b => {
    const on = b.dataset.tab === activeTab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  TABS.forEach(t => { $('tab-' + t).hidden = t !== activeTab; });
  $('calendarPanel').hidden = activeTab === 'ajustes';
  $('app').dataset.tab = activeTab;
}

export function goTab(tab: string) {
  if (tab === activeTab) return;
  activeTab = tab;
  localStorage.setItem(TAB_KEY, tab);
  render();
  window.scrollTo(0, 0);
}

function exerciseCard(ex: RoutineItem, label: string, key: string, daySets: SetLog[]) {
  const last = lastPerformance(ex.id, key);
  const prog = progression(ex, last);
  const mine = daySets.filter(x => x.exerciseId === ex.id).sort((a, b) => a.setNo - b.setNo);
  const rows = Math.max(Number(ex.sets) || 1, ...mine.map(x => x.setNo), 0) + (extraSets[key + '|' + ex.id] || 0);
  const firstWeight = Number(mine[0]?.weight) || prog.weight;
  const warm = warmupHtml(ex, firstWeight as number);
  const notes = splitNotes(ex.notes);
  const setRows = Array.from({ length: rows }, (_, idx) => {
    const n = idx + 1;
    const saved = mine.find(x => x.setNo === n);
    const draft = drafts[setKey(key, ex.id, n)] || {};
    const prevSet = last?.sets.find(x => x.setNo === n);
    const phW = prog.weight ?? '';
    const phR = prog.reps ?? (prevSet ? Math.min((prevSet.reps as number) + 1, ex.repsMax) : ex.repsMin);
    const val = (f: 'weight' | 'reps' | 'rir') => esc(draft[f] ?? saved?.[f] ?? '');
    return `<div class="set${saved ? ' saved' : ''}" data-ex="${esc(ex.id)}" data-n="${n}">` +
      `<span class="set-n">${n}</span>` +
      `<input data-f="weight" inputmode="decimal" aria-label="Peso serie ${n}" placeholder="${esc(phW)}" value="${val('weight')}">` +
      `<input data-f="reps" inputmode="numeric" aria-label="Reps serie ${n}" placeholder="${esc(phR)}" value="${val('reps')}">` +
      `<input data-f="rir" inputmode="numeric" aria-label="RIR serie ${n}" placeholder="RIR" value="${val('rir')}">` +
      `<button class="${saved ? '' : 'secondary'}" data-save-set aria-label="${saved ? 'Actualizar' : 'Guardar'} serie ${n}">✓</button>` +
      (saved ? `<button class="danger" data-del-set aria-label="Borrar serie ${n}">×</button>` : '<span></span>') + '</div>';
  }).join('');
  const lastText = last ? `Última vez (${shortDate(last.date)}): ${last.sets.map(x => `${round1(x.weight)}×${x.reps}`).join(' · ')}` : 'Sin registros anteriores';
  return `<section class="panel exercise"><div class="row ex-head"><div><b>${label}${esc(ex.name)}</b><br>` +
    `<small class="muted">${esc(ex.muscle)} · ${esc(ex.sets)} × ${esc(ex.repsMin)}${ex.repsMax !== ex.repsMin ? `–${esc(ex.repsMax)}` : ''} · RIR ${esc(ex.rirTarget || '—')}${ex.reducedBy ? ' · −1 serie por el bloque' : ''}</small>` +
    (notes.rest ? `<br><small class="rest">⏱️ Descanso ${esc(notes.rest)}</small>` : '') + '</div>' +
    `<span class="badge${mine.length >= ex.sets ? ' done' : ''}">${mine.length}/${esc(ex.sets)}</span></div>` +
    `<p class="ex-line muted">${esc(lastText)}</p><p class="ex-line tip ${prog.cls}">${esc(prog.text)}</p>` +
    warm +
    `<div class="sets"><div class="set head"><span>#</span><span>Peso (kg)</span><span>Reps</span><span>RIR</span><span></span><span></span></div>${setRows}</div>` +
    `<div class="row ex-foot"><button class="secondary" data-add-set="${esc(ex.id)}">+ Serie</button>` +
    (notes.tech ? `<details class="tech"><summary>Técnica</summary><p>${esc(notes.tech)}</p></details>` : '') + '</div></section>';
}

export function renderWorkout() {
  const key = dateKey(selectedDate);
  const current = currentSession(key);
  const logged = loggedSession(key);
  const doneThisWeek = new Set(weekKeys().map(loggedSession).filter(Boolean));
  $('workoutLabel').textContent = selectedDate.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
  $('sessions').innerHTML = sessions().map(x =>
    `<button class="chip${x.name === current ? ' active' : ''}" data-session="${esc(x.name)}" aria-pressed="${x.name === current}">` +
    `${doneThisWeek.has(x.name) ? '✓ ' : ''}${esc(x.name)}</button>`).join('');

  const exercises = current ? exercisesOf(current, key) : [];
  const daySets = setsOn(key);
  const target = exercises.reduce((n, ex) => n + (Number(ex.sets) || 0), 0);
  const doneSets = daySets.filter(x => x.session === current).length;
  $('sessionHint').textContent = !current ? 'No hay rutina. Revisa la hoja Rutina en Google Sheets.'
    : logged === current ? `Sesión registrada: ${current} · ${doneSets}/${target} series.`
    : logged ? `Viendo ${current} · este día ya tiene series de ${logged}.`
    : `${sessionPick[key] ? 'Sesión elegida' : 'Te toca'}: ${current} · ${target} series. ¿Hoy haces otra? Tócala arriba. ✓ = ya hecha esta semana.`;

  $('exercises').innerHTML = blockHtml(key, daySets) + exercises.map((ex, i) => exerciseCard(ex, `${i + 1}. `, key, daySets)).join('');

  const list = activeRoutine().toSorted((a, b) => sessions().findIndex(x => x.name === a.session) - sessions().findIndex(x => x.name === b.session) || (a.order || 0) - (b.order || 0));
  $('routineCount').textContent = `(${list.length} ejercicios)`;
  $('volumeTune').innerHTML = volumeHtml();
  $('routine').innerHTML = list.map(x => `<tr><td>${esc(x.session)}</td><td>${esc(x.name)}</td><td>${esc(x.muscle)}</td>` +
    `<td>${esc(x.sets)} × ${esc(x.repsMin)}${x.repsMax !== x.repsMin ? `–${esc(x.repsMax)}` : ''}</td><td>${esc(x.rirTarget)}</td><td>${esc(x.warmup || '—')}</td></tr>`).join('');
  labelCells($('routine'));
}

export function saveSet(row: AppElement) {
  const key = dateKey(selectedDate);
  const ex = findExercise(row.dataset.ex);
  if (!ex) return;
  const n = Number(row.dataset.n);
  const input = (f: string) => row.querySelector(`[data-f="${f}"]`) as AppElement;
  // Campo vacío = usar el valor sugerido (placeholder), para registrar rápido en el gimnasio.
  const read = (f: string) => numOrNull(input(f).value.trim() || (f === 'rir' ? '' : input(f).placeholder));
  const weight = read('weight');
  const reps = read('reps');
  const rir = read('rir');
  if (weight === null || !(weight >= 0)) { input('weight').focus(); return; }
  if (reps === null || !(reps >= 0)) { input('reps').focus(); return; }
  const existing = db.sets.find(x => x.date === key && x.exerciseId === ex.id && x.setNo === n);
  delete drafts[setKey(key, ex.id, n)];
  change('Series', {
    ...(existing || {}), id: existing?.id || `${key}-${ex.id}-${n}`.slice(0, 64), date: key, session: ex.session,
    exerciseId: ex.id, exercise: ex.name, setNo: n, weight, reps, rir, notes: existing?.notes || '', deleted: false
  });
}

export function deleteSet(row: AppElement) {
  const key = dateKey(selectedDate);
  const s = db.sets.find(x => x.date === key && x.exerciseId === row.dataset.ex && x.setNo === Number(row.dataset.n));
  if (s && confirm(`¿Borrar la serie ${s.setNo} de ${s.exercise}?`)) {
    delete drafts[setKey(key, s.exerciseId, s.setNo)];
    change('Series', { ...s, deleted: true });
  }
}

export function bindWorkoutEvents() {
  const tabs = [...document.querySelectorAll('[data-tab]')];
  tabs.forEach(b => { b.onclick = () => goTab(b.dataset.tab as string); });
  // Patrón de pestañas: las flechas mueven el foco y Enter/Espacio (click nativo) selecciona.
  (document.querySelector('[role="tablist"]') as AppElement).onkeydown = (e: DomEvent<KeyboardEvent>) => {
    const i = tabs.indexOf(document.activeElement as AppElement);
    if (i < 0) return;
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    tabs.forEach(t => { t.tabIndex = -1; });
    const target = tabs[(next + tabs.length) % tabs.length];
    target.tabIndex = 0;
    target.focus();
  };
  (document.querySelector('[role="tablist"]') as AppElement).addEventListener('focusout', (e: DomEvent<FocusEvent>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) renderTabs();
  });
  $('sessions').onclick = (e: DomEvent<PointerEvent>) => {
    const b = e.target.closest('[data-session]');
    if (!b) return;
    const key = dateKey(selectedDate);
    sessionPick[key] = b.dataset.session;
    renderWorkout();
  };
  $('volumeTune').onclick = (e: DomEvent<PointerEvent>) => {
    const b = e.target.closest('[data-volume]');
    if (!b) return;
    if (b.dataset.volume === 'apply') applyVolume(1);
    else if (confirm('¿Deshacer el último ajuste de volumen? Tu hoja Rutina vuelve a las series anteriores.')) applyVolume(-1);
  };
  $('exercises').onclick = (e: DomEvent<PointerEvent>) => {
    const row = e.target.closest('.set[data-ex]');
    if (e.target.closest('[data-save-set]') && row) saveSet(row);
    if (e.target.closest('[data-del-set]') && row) deleteSet(row);
    const start = e.target.closest('[data-block-start]');
    if (start) startBlock(start.dataset.blockStart as string, start.dataset.blockStart === 'dominadas' ? numOrNull($('pullupMax').value) : null);
    if (e.target.closest('[data-block-stop]') && confirm('¿Terminar el bloque ahora? Tus series registradas se conservan.')) stopBlock();
    const add = e.target.closest('[data-add-set]');
    if (add) {
      const k = dateKey(selectedDate) + '|' + add.dataset.addSet;
      extraSets[k] = (extraSets[k] || 0) + 1;
      renderWorkout();
    }
  };
  $('exercises').oninput = (e: DomEvent<InputEvent>) => {
    const row = e.target.closest('.set[data-ex]');
    if (!row || !e.target.dataset.f) return;
    const k = setKey(dateKey(selectedDate), row.dataset.ex, row.dataset.n);
    drafts[k] = { ...(drafts[k] || {}), [e.target.dataset.f]: e.target.value };
  };
  $('exercises').onkeydown = (e: DomEvent<KeyboardEvent>) => {
    const row = e.target.closest('.set[data-ex]');
    if (e.key === 'Enter' && !e.isComposing && row && e.target.tagName === 'INPUT') { e.preventDefault(); saveSet(row); }
  };
}
