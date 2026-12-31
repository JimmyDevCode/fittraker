import { ACCOUNT_KEY, CONFIG_DESCRIPTIONS, DEFAULT_CONFIG, DEFAULT_FOODS, DEFAULT_ROUTINE, KEY_FIELD, LEGACY_KEY, LOCAL_MODE_KEY, DEFAULT_MEALS, MEALS_KEY, STORE_KEY, STORE_PREFIX, TABLES } from './data.ts';
import { $, nowIso } from './utils.ts';
import { renderAccount, showView } from './shell.ts';
import { fillForms, render } from './render.ts';
import { macrosFor } from './nutrition.ts';
import { GSheets } from './sheets.ts';

// ---------- Almacenamiento local (caché + cola de cambios pendientes) ----------
//
// Cada cuenta de Google tiene su propia copia local (fittracker-v3:<email>), así
// varias personas pueden usar el mismo navegador sin mezclar datos. Sin sesión
// iniciada se usa la copia anónima (fittracker-v2).

export let db: Db;
export let pending: Record<string, Record<string, any>>;
export let account: Account | null;

export const emptyPending = () => Object.fromEntries(TABLES.map(t => [t, {}]));
export const defaultDb = () => ({
  entries: [], foods: DEFAULT_FOODS.map(f => ({ ...f })), weights: [], config: { ...DEFAULT_CONFIG },
  routine: DEFAULT_ROUTINE.map(x => ({ ...x })), sets: [], cardio: []
});
export const storeKey = () => (account?.email ? `${STORE_PREFIX}${account.email.toLowerCase()}` : STORE_KEY);

export function readJson(key: string) {
  const raw = localStorage.getItem(key);
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    localStorage.setItem(key + '-corrupto-' + Date.now(), raw);
    return null;
  }
}

export function loadStore() {
  const stored = readJson(storeKey());
  db = { ...defaultDb(), ...(stored?.db || {}) };
  pending = { ...emptyPending(), ...(stored?.pending || {}) };
}

export function persist() {
  localStorage.setItem(storeKey(), JSON.stringify({ db, pending }));
}

export function upsertBy(list: Row[], field: string, row: Row, remove: boolean) {
  const i = list.findIndex(x => x[field] === row[field]);
  if (remove) { if (i >= 0) list.splice(i, 1); } else if (i >= 0) list[i] = row; else list.push(row);
}

export function applyRow(table: string, row: Row) {
  if (table === 'Config') db.config[row.key] = row.value;
  else if (table === 'Alimentos') upsertBy(db.foods, 'id', row, false);
  else if (table === 'Registros') upsertBy(db.entries, 'id', row, row.deleted);
  else if (table === 'Rutina') upsertBy(db.routine, 'id', row, false);
  else if (table === 'Cardio') upsertBy(db.cardio, 'id', row, row.deleted);
  else if (table === 'Series') upsertBy(db.sets, 'id', row, row.deleted);
  else upsertBy(db.weights, 'date', row, row.deleted);
}

export function queueRow(table: string, row: Row) {
  if (table !== 'Config') row.updatedAt = nowIso();
  applyRow(table, row);
  pending[table][row[KEY_FIELD[table]]] = row;
}

export function change(table: string, rows: Row | Row[]) {
  ([] as Row[]).concat(rows).forEach(row => queueRow(table, row));
  persist();
  render();
  scheduleFlush();
}

export const pendingCount = () => TABLES.reduce((n, t) => n + Object.keys(pending[t]).length, 0);
// Comidas del día configuradas en Config (texto separado por comas); sin valor usa las predeterminadas.
export function meals(): string[] {
  const list = [...new Set(String(db.config[MEALS_KEY] ?? '').split(',').map(m => m.trim()).filter(Boolean))];
  return list.length ? list : DEFAULT_MEALS;
}

export const configRow = (key: string) => ({ key, value: db.config[key], description: CONFIG_DESCRIPTIONS[key] || '' });

// Encola todo el contenido local para subirlo a una hoja nueva.
export function queueEverything() {
  db.foods.forEach(r => queueRow('Alimentos', { ...r }));
  db.routine.forEach(r => queueRow('Rutina', { ...r }));
  db.entries.forEach(r => queueRow('Registros', { ...r }));
  db.weights.forEach(r => queueRow('Peso', { ...r }));
  db.sets.forEach(r => queueRow('Series', { ...r }));
  db.cardio.forEach(r => queueRow('Cardio', { ...r }));
  Object.keys(db.config).forEach(k => queueRow('Config', configRow(k)));
}

// Convierte el formato v1 ({fecha: [{meal, food: índice, amount}]}) en filas de Registros.
export function migrateLegacy() {
  const legacy = readJson(LEGACY_KEY);
  if (!legacy || localStorage.getItem(STORE_KEY)) return;
  Object.entries(legacy).forEach(([date, list]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(list)) return;
    list.forEach((e, i) => {
      const food = DEFAULT_FOODS[e.food];
      const amount = Number(e.amount);
      if (!food || !(amount > 0) || !DEFAULT_MEALS.includes(e.meal)) return;
      queueRow('Registros', {
        id: `v1-${date}-${i}`, date, meal: e.meal, foodId: food.id, food: food.name, amount, unit: food.unit,
        ...macrosFor(food, amount), notes: '', deleted: false
      });
    });
  });
  localStorage.setItem(LEGACY_KEY + '-respaldo', localStorage.getItem(LEGACY_KEY) as string);
  localStorage.removeItem(LEGACY_KEY);
  persist();
}

// ---------- Cuenta de Google y sincronización ----------

export function setAccount(a: Account | null) { account = a; }

export const isConnected = () => Boolean(account?.spreadsheetId && GSheets.hasToken());
export let chain = Promise.resolve();
export let flushTimer: ReturnType<typeof setTimeout> | undefined;

export function serial(task: () => any) {
  chain = chain.then(task, task);
  return chain;
}

export function setStatus(text: string) {
  $('status').textContent = text;
  $('connStatus').textContent = text;
  if (connecting) $('landingStatus').textContent = text;
}

export function idleStatus() {
  const n = pendingCount();
  if (!account) return n ? `Modo local · ${n} cambios se subirán al iniciar sesión con Google.` : 'Modo local · inicia sesión con Google para guardar en tu Drive.';
  if (!GSheets.hasToken()) return `Sesión de Google caducada · toca Sincronizar para reconectar${n ? ` (${n} cambios pendientes)` : ''}.`;
  return n ? `${n} cambios pendientes de subir.` : `Guardado en tu Google Sheets · ${new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`;
}

export function errorStatus(e: unknown) {
  if (e instanceof GSheets.AuthError) return idleStatus();
  return `No se pudo sincronizar: ${(e as Error).message}. ${pendingCount()} cambios pendientes guardados en este navegador.`;
}

export async function flush() {
  for (const table of TABLES) {
    const items = Object.entries(pending[table]);
    for (let i = 0; i < items.length; i += 300) {
      const chunk = items.slice(i, i + 300);
      await GSheets.upsert((account as { spreadsheetId: string }).spreadsheetId, table, chunk.map(([, row]) => row));
      chunk.forEach(([key, row]) => { if (pending[table][key] === row) delete pending[table][key]; });
      persist();
    }
  }
}

export async function pull() {
  const data = await GSheets.load((account as { spreadsheetId: string }).spreadsheetId, {
    Alimentos: DEFAULT_FOODS.map(f => ({ ...f, updatedAt: nowIso() })),
    Rutina: DEFAULT_ROUTINE.map(x => ({ ...x, updatedAt: nowIso() })),
    Config: Object.keys(DEFAULT_CONFIG).map(key => ({ key, value: DEFAULT_CONFIG[key], description: CONFIG_DESCRIPTIONS[key] || '' }))
  });
  db = {
    entries: data.entries,
    foods: data.foods.length ? data.foods : defaultDb().foods,
    weights: data.weights,
    config: { ...DEFAULT_CONFIG, ...data.config },
    routine: data.routine.length ? data.routine : defaultDb().routine,
    sets: data.sets,
    cardio: data.cardio
  };
  TABLES.forEach(t => Object.values(pending[t]).forEach(row => applyRow(t, row)));
  persist();
  fillForms();
  render();
}

export function sync() {
  if (!isConnected()) { setStatus(idleStatus()); renderAccount(); return Promise.resolve(); }
  clearTimeout(flushTimer);
  return serial(async () => {
    try {
      setStatus('Sincronizando…');
      await flush();
      await pull();
      setStatus(idleStatus());
    } catch (e) {
      setStatus(errorStatus(e));
    }
    renderAccount();
  });
}

export function scheduleFlush() {
  setStatus(idleStatus());
  if (!isConnected()) return;
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => serial(async () => {
    try {
      setStatus('Guardando en Google Sheets…');
      await flush();
      setStatus(idleStatus());
    } catch (e) {
      setStatus(errorStatus(e));
      renderAccount();
    }
  }), 800);
}

export const hasUserData = () => db.entries.length + db.weights.length + db.sets.length > 0;

// Debe ejecutarse desde un clic (abre la ventana de Google).
export let connecting = false;

export async function connectGoogle() {
  const previous = account;
  connecting = true;
  $('landingStatus').textContent = '';
  try {
    setStatus('Conectando con Google…');
    await GSheets.signIn(account?.email);
    const user = await GSheets.getUser();
    const sameAccount = account?.email === user.email;
    if (!sameAccount) {
      persist(); // guarda la copia actual antes de cambiar de cuenta
      const anonymous = account ? null : { db, pending };
      account = { email: user.email, name: user.name, spreadsheetId: null };
      loadStore();
      let spreadsheetId = await GSheets.findSpreadsheet();
      if (!spreadsheetId) {
        setStatus('Creando tu hoja FitTracker en Google Drive…');
        spreadsheetId = await GSheets.createSpreadsheet('FitTracker');
        const importLocal = anonymous && (anonymous.db.entries.length + anonymous.db.weights.length + anonymous.db.sets.length > 0) &&
          confirm(`¿Subir a tu cuenta los datos de este navegador? (${anonymous.db.entries.length} comidas, ${anonymous.db.weights.length} pesos, ${anonymous.db.sets.length} series)`);
        if (importLocal && !hasUserData()) {
          db = anonymous.db;
          pending = emptyPending();
          queueEverything();
          localStorage.removeItem(STORE_KEY); // ya pertenecen a esta cuenta
        }
      }
      (account as Account).spreadsheetId = spreadsheetId;
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
      persist();
    }
    showView();
    render();
    await sync();
  } catch (e) {
    if (account && !account.spreadsheetId) { // falló a mitad del cambio de cuenta
      account = previous;
      loadStore();
      render();
    }
    setStatus(`No se pudo conectar con Google: ${(e as Error).message}.`);
    renderAccount();
  } finally {
    connecting = false;
  }
}

export function signOut() {
  if (!confirm('¿Cerrar sesión? Tus datos quedan en tu Google Sheets.')) return;
  persist();
  GSheets.signOut();
  account = null;
  localStorage.removeItem(ACCOUNT_KEY);
  localStorage.removeItem(LOCAL_MODE_KEY);
  loadStore();
  fillForms();
  render();
  setStatus('');
  showView();
}
