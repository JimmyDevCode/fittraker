import * as Nutrition from './nutrition.ts';
import { DAY_NAMES, DEFAULT_CONFIG } from './data.ts';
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
export const exercisesOf = (session: string) => activeRoutine().filter(x => x.session === session).sort((a, b) => (a.order || 0) - (b.order || 0));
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

// Sesión más frecuente entre las series del día.
export function loggedSession(key: string) {
  const count: Record<string, number> = {};
  setsOn(key).forEach(x => { count[x.session] = (count[x.session] || 0) + 1; });
  return Object.keys(count).sort((a, b) => count[b] - count[a])[0] || null;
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

export function renderWorkout() {
  const key = dateKey(selectedDate);
  const current = currentSession(key);
  const logged = loggedSession(key);
  const doneThisWeek = new Set(weekKeys().map(loggedSession).filter(Boolean));
  $('workoutLabel').textContent = selectedDate.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
  $('sessions').innerHTML = sessions().map(x =>
    `<button class="chip${x.name === current ? ' active' : ''}" data-session="${esc(x.name)}" aria-pressed="${x.name === current}">` +
    `${doneThisWeek.has(x.name) ? '✓ ' : ''}${esc(x.name)}</button>`).join('');

  const exercises = current ? exercisesOf(current) : [];
  const daySets = setsOn(key);
  const target = exercises.reduce((n, ex) => n + (Number(ex.sets) || 0), 0);
  const doneSets = daySets.filter(x => x.session === current).length;
  $('sessionHint').textContent = !current ? 'No hay rutina. Revisa la hoja Rutina en Google Sheets.'
    : logged === current ? `Sesión registrada: ${current} · ${doneSets}/${target} series.`
    : logged ? `Viendo ${current} · este día ya tiene series de ${logged}.`
    : `${sessionPick[key] ? 'Sesión elegida' : 'Te toca'}: ${current} · ${target} series. ¿Hoy haces otra? Tócala arriba. ✓ = ya hecha esta semana.`;

  $('exercises').innerHTML = exercises.map((ex, i) => {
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
    return `<section class="panel exercise"><div class="row ex-head"><div><b>${i + 1}. ${esc(ex.name)}</b><br>` +
      `<small class="muted">${esc(ex.muscle)} · ${esc(ex.sets)} × ${esc(ex.repsMin)}–${esc(ex.repsMax)} · RIR ${esc(ex.rirTarget || '—')}</small>` +
      (notes.rest ? `<br><small class="rest">⏱️ Descanso ${esc(notes.rest)}</small>` : '') + '</div>' +
      `<span class="badge${mine.length >= ex.sets ? ' done' : ''}">${mine.length}/${esc(ex.sets)}</span></div>` +
      `<p class="ex-line muted">${esc(lastText)}</p><p class="ex-line tip ${prog.cls}">${esc(prog.text)}</p>` +
      warm +
      `<div class="sets"><div class="set head"><span>#</span><span>Peso (kg)</span><span>Reps</span><span>RIR</span><span></span><span></span></div>${setRows}</div>` +
      `<div class="row ex-foot"><button class="secondary" data-add-set="${esc(ex.id)}">+ Serie</button>` +
      (notes.tech ? `<details class="tech"><summary>Técnica</summary><p>${esc(notes.tech)}</p></details>` : '') + '</div></section>';
  }).join('');

  const list = activeRoutine().toSorted((a, b) => sessions().findIndex(x => x.name === a.session) - sessions().findIndex(x => x.name === b.session) || (a.order || 0) - (b.order || 0));
  $('routineCount').textContent = `(${list.length} ejercicios)`;
  $('routine').innerHTML = list.map(x => `<tr><td>${esc(x.session)}</td><td>${esc(x.name)}</td><td>${esc(x.muscle)}</td>` +
    `<td>${esc(x.sets)} × ${esc(x.repsMin)}–${esc(x.repsMax)}</td><td>${esc(x.rirTarget)}</td><td>${esc(x.warmup || '—')}</td></tr>`).join('');
  labelCells($('routine'));
}

export function saveSet(row: AppElement) {
  const key = dateKey(selectedDate);
  const ex = db.routine.find(x => x.id === row.dataset.ex);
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
  $('exercises').onclick = (e: DomEvent<PointerEvent>) => {
    const row = e.target.closest('.set[data-ex]');
    if (e.target.closest('[data-save-set]') && row) saveSet(row);
    if (e.target.closest('[data-del-set]') && row) deleteSet(row);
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
