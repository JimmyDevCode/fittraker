'use strict';

const STORE_KEY = 'fittracker-v2';
const LEGACY_KEY = 'fittracker-v1';
const STORE_PREFIX = 'fittracker-v3:';
const ACCOUNT_KEY = 'fittracker-account';
const LOCAL_MODE_KEY = 'fittracker-local-mode';
const TIPS_KEY = 'fittracker-tips-vistos';
const MEALS = ['Desayuno', 'Almuerzo', 'Merienda', 'Cena'];
const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const TABLES = ['Alimentos', 'Config', 'Registros', 'Peso', 'Rutina', 'Series'];
/** @type {Record<string, string>} */
const KEY_FIELD = { Alimentos: 'id', Registros: 'id', Peso: 'date', Config: 'key', Rutina: 'id', Series: 'id' };
/** @type {{ id: MacroId, label: string, unit: string, goal: string }[]} */
const MACROS = [
  { id: 'k', label: 'Calorías', unit: 'kcal', goal: 'meta_kcal' },
  { id: 'p', label: 'Proteína', unit: 'g', goal: 'meta_proteina' },
  { id: 'c', label: 'Carbohidratos', unit: 'g', goal: 'meta_carbohidratos' },
  { id: 'f', label: 'Grasas', unit: 'g', goal: 'meta_grasas' }
];
// Opcionales y sin meta: solo se suman si el alimento tiene el dato.
/** @type {{ id: NutrientId, label: string, icon: string }[]} */
const EXTRAS = [
  { id: 'fiber', label: 'Fibra', icon: '🌾' },
  { id: 'sugar', label: 'Azúcares', icon: '🍬' }
];
const CONFIG_FIELDS = ['meta_kcal', 'meta_proteina', 'meta_carbohidratos', 'meta_grasas', 'altura_m', 'peso_inicial_kg', 'meta_sesiones_semana'];
/** @type {Record<string, number>} */
const DEFAULT_CONFIG = { meta_kcal: 2200, meta_proteina: 160, meta_carbohidratos: 220, meta_grasas: 73, altura_m: 1.7, peso_inicial_kg: 87, meta_sesiones_semana: 4 };
/** @type {Record<string, string>} */
const CONFIG_DESCRIPTIONS = {
  meta_kcal: 'Meta diaria de calorías (kcal)',
  meta_proteina: 'Meta diaria de proteína (g)',
  meta_carbohidratos: 'Meta diaria de carbohidratos (g)',
  meta_grasas: 'Meta diaria de grasas (g)',
  altura_m: 'Altura en metros',
  peso_inicial_kg: 'Peso al iniciar el plan (kg)',
  meta_sesiones_semana: 'Sesiones de entreno por semana para mantener la racha'
};

// El orden importa para migrar los datos de la v1 (guardaban el índice del alimento).
// Valores por 100 g (unidad "g") o por unidad (unidad "unidad").
// Estado solo cuando el nombre lo indica; fibra/azúcares/fuente solo si están verificados.
/** @type {[string, string, Unit, number, number, number, number, FoodState?, number?, number?, string?][]} */
const DEFAULT_FOOD_ROWS = [
  ['pollo-crudo', 'Pechuga de pollo cruda', 'g', 120, 23, 0, 2.6, 'crudo'],
  ['arroz-cocido', 'Arroz blanco cocido', 'g', 130, 2.7, 28.2, 0.3, 'cocido'],
  ['lentejas-cocidas', 'Lentejas sancochadas', 'g', 116, 9, 20.1, 0.4, 'cocido', 7.9, 1.8, Nutrition.SOURCE_NOTES['lentejas-cocidas'].source],
  ['avena-seca', 'Avena seca', 'g', 389, 16.9, 66.3, 6.9, 'crudo'],
  ['huevo', 'Huevo entero', 'unidad', 72, 6.3, 0.4, 4.8],
  ['clara-huevo', 'Clara de huevo', 'unidad', 17, 3.6, 0.2, 0],
  ['pan-frances', 'Pan francés', 'g', 277, 8.4, 62.9, 0.2],
  ['platano-seda', 'Plátano de seda', 'g', 74, 1.5, 21, 0.3],
  ['atun-agua', 'Atún al agua escurrido', 'g', 116, 25.5, 0, 0.8],
  ['aceite-oliva', 'Aceite de oliva', 'g', 884, 0, 0, 100],
  ['verduras', 'Verduras variadas', 'g', 30, 2, 5, 0.3]
];
/** @type {Food[]} */
const DEFAULT_FOODS = DEFAULT_FOOD_ROWS.map(([id, name, unit, k, p, c, f, state = '', fiber = null, sugar = null, source = '']) =>
  ({ id, name, unit, k, p, c, f, fiber, sugar, state, source, active: true }));

// Rutina inicial: se copia a la hoja Rutina al crearla y luego se edita allí.
/** @type {[string, string, string, number, string, string, number, number, number, string, string, string][]} */
const DEFAULT_ROUTINE_ROWS = [
  ['push-press-plano', 'Push', 'Lunes', 1, 'Press de pecho plano (Máquina o Banca)', 'Pecho', 3, 6, 8, '1–2', '50%×8 · 80%×3-4', '2–3 min | Pesado y controlado (2 seg al bajar).'],
  ['push-press-inclinado', 'Push', 'Lunes', 2, 'Press inclinado en máquina', 'Pecho', 3, 6, 8, '1–2', '75%×4', '2–3 min | Enfoque en pecho superior.'],
  ['push-peck-deck', 'Push', 'Lunes', 3, 'Peck deck (Aperturas en máquina)', 'Pecho', 2, 8, 10, '0–1', '', '90 seg | Pausa de 1 segundo atrás donde el pecho se estira al máximo.'],
  ['push-laterales', 'Push', 'Lunes', 4, 'Elevaciones laterales con mancuernas', 'Hombro Lateral', 3, 10, 12, '1', '50%×10', '90 seg | Estricto sin columpiar el torso.'],
  ['push-triceps-polea', 'Push', 'Lunes', 5, 'Extensión de tríceps en polea (barra o cuerda)', 'Tríceps', 4, 8, 10, '1', '60%×6-8', '90 seg | Codos fijos a las costillas.'],
  ['pull-jalon-prono', 'Pull', 'Martes', 1, 'Jalón al pecho (Agarre prono medio)', 'Espalda', 3, 6, 8, '1–2', '50%×8 · 80%×3-4', '2–3 min | Barra a la clavícula tirando desde los codos, sin columpiarte.'],
  ['pull-remo-apoyado', 'Pull', 'Martes', 2, 'Remo con pecho apoyado (Máquina o Banco)', 'Espalda', 3, 6, 8, '1–2', '75%×4', '2–3 min | Cero estrés lumbar.'],
  ['pull-remo-polea', 'Pull', 'Martes', 3, 'Remo sentado en polea (Agarre neutro)', 'Espalda', 2, 8, 10, '1–2', '', '2 min | Estira los hombros adelante y tracciona hacia la cadera.'],
  ['pull-peck-inverso', 'Pull', 'Martes', 4, 'Peck deck inverso (o Pájaros)', 'Hombro Posterior', 3, 10, 12, '1', '', '90 seg | Brazos casi rectos, sin juntar escápulas.'],
  ['pull-curl', 'Pull', 'Martes', 5, 'Curl de bíceps con mancuernas (o Barra Z)', 'Bíceps', 2, 8, 10, '1', '60%×6', '90 seg | Supina la muñeca al subir; codos pegados.'],
  ['pull-martillo', 'Pull', 'Martes', 6, 'Curl martillo con mancuernas', 'Bíceps', 2, 8, 10, '1', '', '90 seg | Agarre neutro.'],
  ['piernaa-abduccion', 'Pierna A', 'Miércoles', 1, 'Abducción de cadera en máquina', 'Glúteo / Cadera', 3, 10, 12, '1', '50%×10', '90 seg | Activa el glúteo medio para evitar valgo en prensa.'],
  ['piernaa-femoral', 'Pierna A', 'Miércoles', 2, 'Curl femoral sentado', 'Isquiotibiales', 3, 8, 10, '1–2', '60%×8', '2 min | Lubrica la rodilla y activa isquios.'],
  ['piernaa-prensa', 'Pierna A', 'Miércoles', 3, 'Prensa de piernas 45° (Bilateral)', 'Cuádriceps', 3, 6, 8, '1–2', '50%×8 · 80%×4', '3 min | [ANTI-HOFFITIS] Pies de la mitad hacia arriba. PROHIBIDO bloquear rodillas.'],
  ['piernaa-prensa-1p', 'Pierna A', 'Miércoles', 4, 'Prensa a 1 pierna (Unilateral)', 'Cuádriceps', 2, 8, 10, '1–2', '', '2 min | Reps por pierna. Rodilla alineada con el 2do dedo del pie.'],
  ['piernaa-extension', 'Pierna A', 'Miércoles', 5, 'Extensión de cuádriceps (Rango protegido)', 'Cuádriceps', 3, 8, 10, '1', '50%×6', '90 seg | [ANTI-HOFFITIS] Detente a 20° de estirar del todo. Pausa 2 s.'],
  ['piernaa-pantorrilla', 'Pierna A', 'Miércoles', 6, 'Pantorrillas sentado (o con micro-flexión)', 'Pantorrillas', 2, 10, 12, '1', '', '90 seg | Pausa de 2 seg abajo. No trabes las rodillas.'],
  ['torso-press', 'Torso', 'Jueves', 1, 'Press inclinado o plano en máquina', 'Pecho', 3, 6, 8, '1–2', '50%×8 · 80%×3-4', '2–3 min | Máxima intención y carga pesada.'],
  ['torso-jalon-neutro', 'Torso', 'Jueves', 2, 'Jalón al pecho (Agarre neutro o cerrado)', 'Espalda', 3, 6, 8, '1–2', '50%×8 · 80%×3-4', '2–3 min | 2 aproximaciones rápidas para activar dorsales.'],
  ['torso-remo-abierto', 'Torso', 'Jueves', 3, 'Remo sentado en máquina (Agarre abierto)', 'Espalda', 3, 8, 10, '1–2', '', '2 min | Codos a ~45°–60° del torso.'],
  ['torso-laterales', 'Torso', 'Jueves', 4, 'Elevaciones laterales (Mancuerna o Polea)', 'Hombro Lateral', 3, 10, 12, '1', '', '90 seg | Controla la bajada.'],
  ['torso-curl', 'Torso', 'Jueves', 5, 'Curl de bíceps (Predicador o Polea baja)', 'Bíceps', 3, 8, 10, '1', '60%×6', '90 seg | Puedes hacerlo en superserie con el tríceps.'],
  ['torso-triceps-nuca', 'Torso', 'Jueves', 6, 'Extensión de tríceps tras nuca (Polea o Manc.)', 'Tríceps', 3, 8, 10, '1', '60%×6', '90 seg | Estira al máximo la cabeza larga.'],
  ['piernab-rdl', 'Pierna B', 'Viernes', 1, 'Peso muerto rumano (Barra o Mancuernas)', 'Isquiotibiales', 3, 6, 8, '2', '50%×8 · 80%×4', '3 min | [ANTI-HOFFITIS] Micro-flexión fija (15°-20°). No hiperextiendas la rodilla.'],
  ['piernab-hip-thrust', 'Pierna B', 'Viernes', 2, 'Hip thrust en máquina o con barra', 'Glúteo / Cadera', 3, 6, 8, '1–2', '70%×5', '2–3 min | Minibanda sobre las rodillas empujando hacia afuera.'],
  ['piernab-femoral', 'Pierna B', 'Viernes', 3, 'Curl femoral (Tumbado o Sentado)', 'Isquiotibiales', 3, 8, 10, '1', '', '2 min | Aislamiento de isquios.'],
  ['piernab-spanish-squat', 'Pierna B', 'Viernes', 4, 'Spanish Squat (con banda) o Prensa 1 pierna', 'Cuádriceps', 2, 8, 10, '2', '50%×6', '2 min | [ANTI-HOFFITIS] Tibia 100% vertical.'],
  ['piernab-pantorrilla', 'Pierna B', 'Viernes', 5, 'Pantorrillas (Rango sin bloqueo)', 'Pantorrillas', 3, 10, 12, '1', '', '90 seg | 2 seg de pausa abajo sin trabar rodilla.'],
  ['piernab-crunch', 'Pierna B', 'Viernes', 6, 'Crunch abdominal en polea + Plancha', 'Core / Abdomen', 2, 8, 12, '1', '', '60 seg | Core con carga progresiva.']
];
/** @type {RoutineItem[]} */
const DEFAULT_ROUTINE = DEFAULT_ROUTINE_ROWS.map(([id, session, day, order, name, muscle, sets, repsMin, repsMax, rirTarget, warmup, notes]) =>
  ({ id, session, day, order, name, muscle, sets, repsMin, repsMax, rirTarget, warmup, notes, active: true }));

// ---------- Utilidades ----------

/** @type {(id: string) => AppElement} */
const $ = id => /** @type {AppElement} */ (document.getElementById(id));
const scrollBehavior = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
// Copia el texto de cada <th> a data-label para que las tablas apiladas (móvil) muestren su etiqueta.
/** @param {AppElement} tbody */
const labelCells = tbody => {
  const heads = [.../** @type {AppElement & { tHead: HTMLTableSectionElement }} */ (tbody.closest('table')).tHead.rows[0].cells].map(c => /** @type {string} */ (c.textContent));
  for (const row of tbody.rows) [...row.cells].forEach((c, i) => { if (c.colSpan === 1) c.dataset.label = heads[i]; });
};
const { round1, fmt1, fmtInt } = Nutrition;
const nowIso = () => new Date().toISOString();
/** @param {unknown} v */
const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const newId = () => (/** @type {Partial<Crypto> | undefined} */ (window.crypto)?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const numOrNull = Nutrition.toNumberOrNull;

/** @param {Date} d */
function dateKey(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
/** @param {string} k */
function parseKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
/** @param {Date} d @param {number} n */
function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
/** @param {string} s */
function slug(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

// ---------- Almacenamiento local (caché + cola de cambios pendientes) ----------
//
// Cada cuenta de Google tiene su propia copia local (fittracker-v3:<email>), así
// varias personas pueden usar el mismo navegador sin mezclar datos. Sin sesión
// iniciada se usa la copia anónima (fittracker-v2).

/** @type {Db} */
let db;
/** @type {Record<string, Record<string, any>>} */
let pending;
/** @type {Account | null} */
let account;
let selectedDate = new Date();
selectedDate.setHours(12, 0, 0, 0);
let viewMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1, 12);
const CALENDAR_KEY = 'fittracker-calendar-expanded';
let calendarExpanded = localStorage.getItem(CALENDAR_KEY) === '1';

const emptyPending = () => Object.fromEntries(TABLES.map(t => [t, {}]));
const defaultDb = () => ({
  entries: [], foods: DEFAULT_FOODS.map(f => ({ ...f })), weights: [], config: { ...DEFAULT_CONFIG },
  routine: DEFAULT_ROUTINE.map(x => ({ ...x })), sets: []
});
const storeKey = () => (account?.email ? `${STORE_PREFIX}${account.email.toLowerCase()}` : STORE_KEY);

/** @param {string} key */
function readJson(key) {
  const raw = localStorage.getItem(key);
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    localStorage.setItem(key + '-corrupto-' + Date.now(), raw);
    return null;
  }
}

function loadStore() {
  const stored = readJson(storeKey());
  db = { ...defaultDb(), ...(stored?.db || {}) };
  pending = { ...emptyPending(), ...(stored?.pending || {}) };
}

function persist() {
  localStorage.setItem(storeKey(), JSON.stringify({ db, pending }));
}

/** @param {Row[]} list @param {string} field @param {Row} row @param {boolean} remove */
function upsertBy(list, field, row, remove) {
  const i = list.findIndex(x => x[field] === row[field]);
  if (remove) { if (i >= 0) list.splice(i, 1); } else if (i >= 0) list[i] = row; else list.push(row);
}

/** @param {string} table @param {Row} row */
function applyRow(table, row) {
  if (table === 'Config') db.config[row.key] = row.value;
  else if (table === 'Alimentos') upsertBy(db.foods, 'id', row, false);
  else if (table === 'Registros') upsertBy(db.entries, 'id', row, row.deleted);
  else if (table === 'Rutina') upsertBy(db.routine, 'id', row, false);
  else if (table === 'Series') upsertBy(db.sets, 'id', row, row.deleted);
  else upsertBy(db.weights, 'date', row, row.deleted);
}

/** @param {string} table @param {Row} row */
function queueRow(table, row) {
  if (table !== 'Config') row.updatedAt = nowIso();
  applyRow(table, row);
  pending[table][row[KEY_FIELD[table]]] = row;
}

/** @param {string} table @param {Row | Row[]} rows */
function change(table, rows) {
  /** @type {Row[]} */ ([]).concat(rows).forEach(row => queueRow(table, row));
  persist();
  render();
  scheduleFlush();
}

const pendingCount = () => TABLES.reduce((n, t) => n + Object.keys(pending[t]).length, 0);
/** @param {string} key */
const configRow = key => ({ key, value: db.config[key], description: CONFIG_DESCRIPTIONS[key] || '' });

// Encola todo el contenido local para subirlo a una hoja nueva.
function queueEverything() {
  db.foods.forEach(r => queueRow('Alimentos', { ...r }));
  db.routine.forEach(r => queueRow('Rutina', { ...r }));
  db.entries.forEach(r => queueRow('Registros', { ...r }));
  db.weights.forEach(r => queueRow('Peso', { ...r }));
  db.sets.forEach(r => queueRow('Series', { ...r }));
  Object.keys(db.config).forEach(k => queueRow('Config', configRow(k)));
}

// Convierte el formato v1 ({fecha: [{meal, food: índice, amount}]}) en filas de Registros.
function migrateLegacy() {
  const legacy = readJson(LEGACY_KEY);
  if (!legacy || localStorage.getItem(STORE_KEY)) return;
  Object.entries(legacy).forEach(([date, list]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(list)) return;
    list.forEach((e, i) => {
      const food = DEFAULT_FOODS[e.food];
      const amount = Number(e.amount);
      if (!food || !(amount > 0) || !MEALS.includes(e.meal)) return;
      queueRow('Registros', {
        id: `v1-${date}-${i}`, date, meal: e.meal, foodId: food.id, food: food.name, amount, unit: food.unit,
        ...macrosFor(food, amount), notes: '', deleted: false
      });
    });
  });
  localStorage.setItem(LEGACY_KEY + '-respaldo', /** @type {string} */ (localStorage.getItem(LEGACY_KEY)));
  localStorage.removeItem(LEGACY_KEY);
  persist();
}

// ---------- Cuenta de Google y sincronización ----------

const isConnected = () => Boolean(account?.spreadsheetId && GSheets.hasToken());
let chain = Promise.resolve();
/** @type {ReturnType<typeof setTimeout> | undefined} */
let flushTimer;

/** @param {() => any} task */
function serial(task) {
  chain = chain.then(task, task);
  return chain;
}

/** @param {string} text */
function setStatus(text) {
  $('status').textContent = text;
  $('connStatus').textContent = text;
  if (connecting) $('landingStatus').textContent = text;
}

function idleStatus() {
  const n = pendingCount();
  if (!account) return n ? `Modo local · ${n} cambios se subirán al iniciar sesión con Google.` : 'Modo local · inicia sesión con Google para guardar en tu Drive.';
  if (!GSheets.hasToken()) return `Sesión de Google caducada · toca Sincronizar para reconectar${n ? ` (${n} cambios pendientes)` : ''}.`;
  return n ? `${n} cambios pendientes de subir.` : `Guardado en tu Google Sheets · ${new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`;
}

/** @param {unknown} e */
function errorStatus(e) {
  if (e instanceof GSheets.AuthError) return idleStatus();
  return `No se pudo sincronizar: ${/** @type {Error} */ (e).message}. ${pendingCount()} cambios pendientes guardados en este navegador.`;
}

async function flush() {
  for (const table of TABLES) {
    const items = Object.entries(pending[table]);
    for (let i = 0; i < items.length; i += 300) {
      const chunk = items.slice(i, i + 300);
      await GSheets.upsert(/** @type {{ spreadsheetId: string }} */ (account).spreadsheetId, table, chunk.map(([, row]) => row));
      chunk.forEach(([key, row]) => { if (pending[table][key] === row) delete pending[table][key]; });
      persist();
    }
  }
}

async function pull() {
  const data = await GSheets.load(/** @type {{ spreadsheetId: string }} */ (account).spreadsheetId, {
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
    sets: data.sets
  };
  TABLES.forEach(t => Object.values(pending[t]).forEach(row => applyRow(t, row)));
  persist();
  fillForms();
  render();
}

function sync() {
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

function scheduleFlush() {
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

const hasUserData = () => db.entries.length + db.weights.length + db.sets.length > 0;

// Debe ejecutarse desde un clic (abre la ventana de Google).
let connecting = false;

async function connectGoogle() {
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
      /** @type {Account} */ (account).spreadsheetId = spreadsheetId;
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
    setStatus(`No se pudo conectar con Google: ${/** @type {Error} */ (e).message}.`);
    renderAccount();
  } finally {
    connecting = false;
  }
}

function signOut() {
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

// Sin cuenta y sin haber elegido el modo local, se muestra la pantalla de inicio.
// Quien ya tiene datos locales entra directo a la app.
function showView() {
  const landing = !account && !localStorage.getItem(LOCAL_MODE_KEY) && !hasUserData();
  $('landing').hidden = !landing;
  $('app').hidden = landing;
  $('localBanner').hidden = Boolean(account);
  window.scrollTo(0, 0);
}

function bindOnboarding() {
  const slides = $('slides');
  const dots = /** @type {AppElement[]} */ ([...$('dots').children]);
  const update = () => {
    const i = slides.clientWidth ? Math.round(slides.scrollLeft / slides.clientWidth) : 0;
    dots.forEach((d, j) => d.classList.toggle('on', j === i));
  };
  dots.forEach((d, j) => { d.onclick = () => slides.scrollTo({ left: j * slides.clientWidth, behavior: scrollBehavior() }); });
  slides.addEventListener('scroll', update, { passive: true });
  update();
}

// Cada tip se muestra hasta que se toca "Entendido", una sola vez por navegador.
function bindTips() {
  const seen = new Set(readJson(TIPS_KEY) || []);
  document.querySelectorAll('[data-tip]').forEach(tip => {
    tip.hidden = seen.has(tip.dataset.tip);
    /** @type {AppElement} */ (tip.querySelector('[data-tip-close]')).onclick = () => {
      tip.hidden = true;
      seen.add(tip.dataset.tip);
      localStorage.setItem(TIPS_KEY, JSON.stringify([...seen]));
    };
  });
}

// Android/PC (Chrome, Edge) permiten abrir el instalador; en iPhone solo se puede explicar los pasos.
function bindInstall() {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const buttons = document.querySelectorAll('[data-install]');
  /** @type {BeforeInstallPromptEvent | null} */
  let deferred = null;
  /** @param {boolean} visible */
  const show = visible => buttons.forEach(b => { b.hidden = !visible; });

  show(!installed && ios);
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = /** @type {BeforeInstallPromptEvent} */ (e);
    show(true);
  });
  window.addEventListener('appinstalled', () => { deferred = null; show(false); });

  buttons.forEach(b => {
    b.onclick = async () => {
      if (deferred) {
        deferred.prompt();
        const { outcome } = await deferred.userChoice;
        if (outcome === 'accepted') { deferred = null; show(false); }
        return;
      }
      $('installIos').hidden = !ios;
      $('installOther').hidden = ios;
      $('installHelp').showModal();
    };
  });
}

function startLocal() {
  localStorage.setItem(LOCAL_MODE_KEY, '1');
  setStatus(idleStatus());
  showView();
}

function renderAccount() {
  const configured = GSheets.isConfigured();
  $('connSummary').textContent = !account ? '· sin conectar' : GSheets.hasToken() ? `· ${account.email}` : '· sesión caducada';
  $('signedOut').hidden = Boolean(account);
  $('signedIn').hidden = !account;
  $('googleSignIn').disabled = !configured;
  $('landingSignIn').disabled = !configured;
  $('bannerSignIn').disabled = !configured;
  $('notConfigured').hidden = configured;
  if (account) {
    $('accountName').textContent = account.name ? `${account.name} (${account.email})` : account.email;
    $('openSheet').href = account.spreadsheetId ? GSheets.sheetUrl(account.spreadsheetId) : '#';
    $('reconnect').hidden = GSheets.hasToken();
  }
}

// ---------- Dominio ----------

/** @param {{ goal: string }} m */
const goal = m => Number(db.config[m.goal]) || DEFAULT_CONFIG[m.goal];
const activeFoods = () => db.foods.filter(f => f.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'es'));
/** @param {string} key */
const entriesOn = key => db.entries.filter(e => e.date === key);

// Cálculos en nutrition.js: sin redondeo interno y sin convertir datos faltantes en 0.
const { macrosFor, totals } = Nutrition;
const hasValue = Nutrition.isKnown;

function weekKeys() {
  const dow = (selectedDate.getDay() + 6) % 7;
  return DAY_NAMES.map((_, i) => dateKey(addDays(selectedDate, i - dow)));
}

const sortedWeights = () => db.weights.toSorted((a, b) => a.date.localeCompare(b.date));

// ---------- Entrenamiento ----------

const TAB_KEY = 'fittracker-tab';
const TABS = ['hoy', 'entreno', 'progreso', 'ajustes'];
const WEIGHT_STEP = 2.5;
let activeTab = TABS.includes(/** @type {string} */ (localStorage.getItem(TAB_KEY))) ? /** @type {string} */ (localStorage.getItem(TAB_KEY)) : 'hoy';
/** @type {Record<string, string | undefined>} */
const sessionPick = {}; // sesión elegida a mano por fecha (si aún no hay series)
/** @type {Record<string, Record<string, string>>} */
const drafts = {};      // valores escritos y aún no guardados, para no perderlos al re-renderizar
/** @type {Record<string, number>} */
const extraSets = {};   // filas extra añadidas con "+ Serie"

/** @param {number} w */
const roundStep = w => Math.round(w / WEIGHT_STEP) * WEIGHT_STEP;
/** @param {unknown} w */
const fmtKg = w => `${round1(w)} kg`;
/** @param {string} k */
const shortDate = k => parseKey(k).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
const activeRoutine = () => db.routine.filter(x => x.active !== false);
/** @param {string} session */
const exercisesOf = session => activeRoutine().filter(x => x.session === session).sort((a, b) => (a.order || 0) - (b.order || 0));
/** @param {string} key */
const setsOn = key => db.sets.filter(x => x.date === key);
/** @param {string} date @param {string | undefined} exId @param {number | string | undefined} n */
const setKey = (date, exId, n) => `${date}|${exId}|${n}`;

function sessions() {
  /** @type {Record<string, number>} */
  const byName = {};
  activeRoutine().forEach(x => {
    const day = DAY_NAMES.indexOf(x.day);
    if (!(x.session in byName) || (day >= 0 && day < byName[x.session])) byName[x.session] = day >= 0 ? day : 99;
  });
  return Object.keys(byName).sort((a, b) => byName[a] - byName[b]).map(name => ({ name, day: byName[name] }));
}

// Sesión más frecuente entre las series del día.
/** @param {string} key */
function loggedSession(key) {
  /** @type {Record<string, number>} */
  const count = {};
  setsOn(key).forEach(x => { count[x.session] = (count[x.session] || 0) + 1; });
  return Object.keys(count).sort((a, b) => count[b] - count[a])[0] || null;
}

// Sugerencia: la primera sesión de la semana que aún no hiciste antes de esta fecha.
/** @param {string} key */
function suggestedSession(key) {
  const list = sessions();
  if (!list.length) return null;
  const done = new Set(weekKeys().filter(k => k < key).map(loggedSession).filter(Boolean));
  const next = list.find(x => !done.has(x.name));
  return (next || list.find(x => x.day === (parseKey(key).getDay() + 6) % 7) || list[0]).name;
}

/** @param {string} key */
function currentSession(key) {
  return sessionPick[key] || loggedSession(key) || suggestedSession(key);
}

/** @param {string} exId @param {string} beforeKey */
function lastPerformance(exId, beforeKey) {
  const prev = db.sets.filter(x => x.exerciseId === exId && x.date < beforeKey);
  if (!prev.length) return null;
  const date = prev.reduce((m, x) => (x.date > m ? x.date : m), '');
  return { date, sets: prev.filter(x => x.date === date).sort((a, b) => a.setNo - b.setNo) };
}

// Doble progresión: si todas las series llegaron al tope del rango, sube peso; si no, suma reps.
/** @param {RoutineItem} ex @param {{ date: string, sets: SetLog[] } | null} last */
function progression(ex, last) {
  if (!last) return { weight: null, reps: ex.repsMin, text: `Primera vez: elige un peso que te deje RIR ${ex.rirTarget || '1–2'} en ${ex.repsMin}–${ex.repsMax} reps.`, cls: '' };
  const top = Math.max(...last.sets.map(x => Number(x.weight) || 0));
  const work = last.sets.filter(x => Number(x.weight) === top);
  const allTop = work.length >= ex.sets && work.every(x => /** @type {number} */ (x.reps) >= ex.repsMax);
  if (allTop && top > 0) {
    return { weight: top + WEIGHT_STEP, reps: ex.repsMin, text: `⬆️ Sube a ${fmtKg(top + WEIGHT_STEP)}: llegaste a ${ex.repsMax} reps en todas las series.`, cls: 'up' };
  }
  if (allTop) return { weight: top, reps: ex.repsMax, text: '⬆️ Llegaste al tope de reps: añade carga o dificultad.', cls: 'up' };
  return { weight: top, reps: null, text: `🔄 Mantén ${fmtKg(top)} y busca +1 rep por serie hasta llegar a ${ex.repsMax}.`, cls: '' };
}

/** @param {RoutineItem} ex @param {number} weight */
function warmupHtml(ex, weight) {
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
/** @param {unknown} notes */
function splitNotes(notes) {
  const [head, ...rest] = String(notes || '').split('|');
  return rest.length && /\d\s*(min|seg|s)\b/i.test(head) ? { rest: head.trim(), tech: rest.join('|').trim() } : { rest: '', tech: String(notes || '').trim() };
}

function renderTabs() {
  document.querySelectorAll('[data-tab]').forEach(b => {
    const on = b.dataset.tab === activeTab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  TABS.forEach(t => { $('tab-' + t).hidden = t !== activeTab; });
  $('calendarPanel').hidden = activeTab === 'ajustes';
  $('app').dataset.tab = activeTab;
}

/** @param {string} tab */
function goTab(tab) {
  if (tab === activeTab) return;
  activeTab = tab;
  localStorage.setItem(TAB_KEY, tab);
  render();
  window.scrollTo(0, 0);
}

function renderWorkout() {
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
    const warm = warmupHtml(ex, /** @type {number} */ (firstWeight));
    const notes = splitNotes(ex.notes);
    const setRows = Array.from({ length: rows }, (_, idx) => {
      const n = idx + 1;
      const saved = mine.find(x => x.setNo === n);
      const draft = drafts[setKey(key, ex.id, n)] || {};
      const prevSet = last?.sets.find(x => x.setNo === n);
      const phW = prog.weight ?? '';
      const phR = prog.reps ?? (prevSet ? Math.min(/** @type {number} */ (prevSet.reps) + 1, ex.repsMax) : ex.repsMin);
      /** @param {'weight' | 'reps' | 'rir'} f */
      const val = f => esc(draft[f] ?? saved?.[f] ?? '');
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

/** @param {AppElement} row */
function saveSet(row) {
  const key = dateKey(selectedDate);
  const ex = db.routine.find(x => x.id === row.dataset.ex);
  if (!ex) return;
  const n = Number(row.dataset.n);
  /** @param {string} f */
  const input = f => /** @type {AppElement} */ (row.querySelector(`[data-f="${f}"]`));
  // Campo vacío = usar el valor sugerido (placeholder), para registrar rápido en el gimnasio.
  /** @param {string} f */
  const read = f => numOrNull(input(f).value.trim() || (f === 'rir' ? '' : input(f).placeholder));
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

/** @param {AppElement} row */
function deleteSet(row) {
  const key = dateKey(selectedDate);
  const s = db.sets.find(x => x.date === key && x.exerciseId === row.dataset.ex && x.setNo === Number(row.dataset.n));
  if (s && confirm(`¿Borrar la serie ${s.setNo} de ${s.exercise}?`)) {
    delete drafts[setKey(key, s.exerciseId, s.setNo)];
    change('Series', { ...s, deleted: true });
  }
}

function bindWorkoutEvents() {
  const tabs = [...document.querySelectorAll('[data-tab]')];
  tabs.forEach(b => { b.onclick = () => goTab(/** @type {string} */ (b.dataset.tab)); });
  // Patrón de pestañas: las flechas mueven el foco y Enter/Espacio (click nativo) selecciona.
  /** @type {AppElement} */ (document.querySelector('[role="tablist"]')).onkeydown = /** @param {DomEvent<KeyboardEvent>} e */ e => {
    const i = tabs.indexOf(/** @type {AppElement} */ (document.activeElement));
    if (i < 0) return;
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    tabs.forEach(t => { t.tabIndex = -1; });
    const target = tabs[(next + tabs.length) % tabs.length];
    target.tabIndex = 0;
    target.focus();
  };
  /** @type {AppElement} */ (document.querySelector('[role="tablist"]')).addEventListener('focusout', /** @param {DomEvent<FocusEvent>} e */ e => {
    if (!e.currentTarget.contains(/** @type {Node | null} */ (e.relatedTarget))) renderTabs();
  });
  $('sessions').onclick = /** @param {DomEvent<PointerEvent>} e */ e => {
    const b = e.target.closest('[data-session]');
    if (!b) return;
    const key = dateKey(selectedDate);
    sessionPick[key] = b.dataset.session;
    renderWorkout();
  };
  $('exercises').onclick = /** @param {DomEvent<PointerEvent>} e */ e => {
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
  $('exercises').oninput = /** @param {DomEvent<InputEvent>} e */ e => {
    const row = e.target.closest('.set[data-ex]');
    if (!row || !e.target.dataset.f) return;
    const k = setKey(dateKey(selectedDate), row.dataset.ex, row.dataset.n);
    drafts[k] = { ...(drafts[k] || {}), [e.target.dataset.f]: e.target.value };
  };
  $('exercises').onkeydown = /** @param {DomEvent<KeyboardEvent>} e */ e => {
    const row = e.target.closest('.set[data-ex]');
    if (e.key === 'Enter' && !e.isComposing && row && e.target.tagName === 'INPUT') { e.preventDefault(); saveSet(row); }
  };
}

// ---------- Render ----------

function render() {
  renderTabs();
  renderWorkout();
  renderHeader();
  renderCalendar();
  renderMetrics();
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
function trainingStreak() {
  const min = Number(db.config.meta_sesiones_semana) || DEFAULT_CONFIG.meta_sesiones_semana;
  const days = new Set(db.sets.map(x => x.date));
  /** @param {Date} d */
  const monday = d => addDays(d, -((d.getDay() + 6) % 7));
  /** @param {Date} start */
  const countWeek = start => Array.from({ length: 7 }, (_, i) => dateKey(addDays(start, i))).filter(k => days.has(k)).length;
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

function proteinStreak() {
  const target = goal(MACROS[1]);
  /** @type {Record<string, number>} */
  const byDate = {};
  db.entries.forEach(e => { byDate[e.date] = (byDate[e.date] || 0) + (Number(e.p) || 0); });
  /** @param {string} k */
  const met = k => (byDate[k] || 0) >= target;
  let d = parseKey(dateKey(new Date()));
  const today = met(dateKey(d));
  let streak = today ? 1 : 0;
  for (d = addDays(d, -1); met(dateKey(d)); d = addDays(d, -1)) streak++;
  return { streak, today, todayP: round1(byDate[dateKey(new Date())] || 0), target };
}

function renderStreaks() {
  const t = trainingStreak();
  const p = proteinStreak();
  /** @param {number} n @param {string} one @param {string} many */
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  $('streaks').innerHTML =
    `<div class="streak${t.streak ? ' on' : ''}"><b>🏋️ ${plural(t.streak, 'semana', 'semanas')}</b>` +
    `<small>Esta semana: ${t.thisWeek}/${t.min} entrenos${t.thisWeek >= t.min ? ' ✓' : ''}</small></div>` +
    `<div class="streak${p.streak ? ' on' : ''}"><b>🥩 ${plural(p.streak, 'día', 'días')}</b>` +
    `<small>Proteína hoy: ${p.todayP}/${p.target} g${p.today ? ' ✓' : ''}</small></div>`;
}

function renderSummaries() {
  $('goalsSummary').textContent = `· ${goal(MACROS[0])} kcal · ${goal(MACROS[1])} g proteína`;
  renderAccount();
}

function renderHeader() {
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

function renderCalendar() {
  const today = dateKey(new Date());
  const selected = dateKey(selectedDate);
  /** @type {Record<string, number>} */
  const kcalByDate = {};
  db.entries.forEach(e => { kcalByDate[e.date] = (kcalByDate[e.date] || 0) + (Number(e.k) || 0); });
  const training = activeTab === 'entreno';
  const weightByDate = activeTab === 'progreso' ? Object.fromEntries(db.weights.map(w => [w.date, w.weight])) : null;
  /** @param {Date} d */
  const dayButton = d => {
    const k = dateKey(d);
    if (weightByDate) {
      const w = weightByDate[k];
      const cls = ['day', k === selected && 'active', k === today && 'today', w && 'has-data'].filter(Boolean).join(' ');
      return `<button class="${cls}" data-date="${k}"><span>${d.getDate()}</span><small>${w ? round1(w) + '<span class="unit"> kg</span>' : '—'}</small></button>`;
    }
    if (training) {
      const session = loggedSession(k);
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
    /** @param {Date} d */
    const fmt = d => d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
    title = `${fmt(days[0])} – ${fmt(days[6])} ${days[6].getFullYear()}`;
  }
  $('monthTitle').textContent = title.charAt(0).toUpperCase() + title.slice(1);
  $('days').innerHTML = cells.join('');
}

/** @param {number} step */
function moveCalendar(step) {
  if (calendarExpanded) {
    viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + step, 1, 12);
    renderCalendar();
  } else {
    selectDate(addDays(selectedDate, step * 7));
  }
}

function renderMetrics() {
  const t = totals(entriesOn(dateKey(selectedDate)));
  $('metrics').innerHTML = MACROS.map(m => {
    const g = goal(m);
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

/** @param {Totals} t */
function renderMiniStatus(t) {
  const [k, p] = [MACROS[0], MACROS[1]];
  const gk = goal(k), gp = goal(p);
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
const metricsObserver = new IntersectionObserver(([e]) => {
  $('miniStatus').hidden = e.isIntersecting || e.boundingClientRect.top > 0;
});
metricsObserver.observe($('metrics'));

/** @param {Totals} t */
function extrasLine(t) {
  const parts = EXTRAS.map(x => {
    const missing = t.missing[x.id];
    const value = t[x.id] > 0 || !missing ? `${round1(t[x.id])} g` : '—';
    const note = missing ? ` <small class="muted">(${missing} sin dato)</small>` : '';
    return `<span>${x.icon} ${x.label}: <b>${value}</b>${note}</span>`;
  });
  return `<div class="extras">${parts.join('')}</div>`;
}

const ORPHAN_MEAL = 'Sin comida asignada';

function renderMeals() {
  const day = Nutrition.dayBreakdown(entriesOn(dateKey(selectedDate)), MEALS);
  if (!day.consistent) console.error('FitTracker: los totales por comida no suman el total del día', day);
  $('dayLabel').textContent = selectedDate.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  /** @param {string} meal @param {number} i @param {Entry[]} list @param {Totals} t */
  const card = (meal, i, list, t) => {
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
  const cards = MEALS.map((meal, i) => card(meal, i, day.byMeal[meal], day.mealTotals[meal]));
  // Registros con una comida desconocida (p. ej. editada a mano en la hoja): suman al día, así que se muestran.
  if (day.orphans.length) cards.push(card(ORPHAN_MEAL, MEALS.length, day.orphans, day.orphanTotals));
  $('meals').innerHTML = cards.join('');
}

// Recuerda qué comidas están plegadas para que no se reabran al re-renderizar.
const closedMeals = new Set();
$('meals').addEventListener('toggle', /** @param {DomEvent} e */ e => {
  const meal = e.target.dataset.meal;
  if (meal) e.target.open ? closedMeals.delete(meal) : closedMeals.add(meal);
}, true);

function renderWeek() {
  const keys = weekKeys();
  const dayTotals = keys.map(k => totals(entriesOn(k)));
  const sum = totals(dayTotals);
  const logged = keys.filter(k => entriesOn(k).length).length;
  /** @param {Record<MacroId, number>} t @param {{ id: MacroId }} m */
  const cell = (t, m) => (m.id === 'k' ? Math.round(t[m.id]) : round1(t[m.id]) + ' g');
  const rows = keys.map((k, i) => `<tr><td>${DAY_NAMES[i]} <small class="muted">${k}</small></td>${MACROS.map(m => `<td>${cell(dayTotals[i], m)}</td>`).join('')}</tr>`);
  const avg = /** @type {Record<MacroId, number>} */ (Object.fromEntries(MACROS.map(m => [m.id, logged ? sum[m.id] / logged : 0])));
  rows.push(`<tr class="foot"><td><b>Total</b></td>${MACROS.map(m => `<td><b>${cell(sum, m)}</b></td>`).join('')}</tr>`);
  rows.push(`<tr class="foot"><td><b>Promedio</b> <small class="muted">${logged} días con registros</small></td>${MACROS.map(m => `<td><b>${cell(avg, m)}</b></td>`).join('')}</tr>`);
  $('weekly').innerHTML = rows.join('');
  labelCells($('weekly'));
}

function renderWeights() {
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

/** @param {unknown} s */
const normalizeText = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** @param {Partial<Food>} f */
const stateTag = f => { const s = Nutrition.normalizeState(f.state); return s ? ` <small class="muted">· ${Nutrition.STATES[s]}</small>` : ''; };
// Solo informa: nunca cambia las kcal declaradas por la fuente.
/** @param {Partial<Food>} f */
const importedTag = f => (Nutrition.isImported(f) ? ' <small class="muted">· No medido en Perú</small>' : '');
/** @param {ReturnType<typeof Nutrition.foodAlerts>} a */
const alertTag = a => (a.level === 'warn' ? ` <span title="${esc(a.messages.join('\n'))}" aria-label="Revisar: ${esc(a.messages.join('. '))}">⚠️</span>` : '');
/** @param {ReturnType<typeof Nutrition.foodAlerts>} a */
const alertText = a => (a.level ? `${a.level === 'warn' ? '⚠️ Revisar' : 'ℹ️'}: ${a.messages.join(' ')}` : '');

function renderFoodTable() {
  const foods = activeFoods();
  const query = normalizeText($('foodSearch').value.trim());
  const shown = query ? foods.filter(f => normalizeText(f.name).includes(query)) : foods;
  $('foodCount').textContent = `(${foods.length})`;
  $('foods').innerHTML = shown.length ? shown.map(f => `<tr><td>${esc(f.name)}${stateTag(f)}${importedTag(f)}${alertTag(Nutrition.foodAlerts(f))}</td><td>${f.unit === 'unidad' ? 'por unidad' : 'por 100 g'}</td>` +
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

function renderFoods() {
  const foods = activeFoods();
  renderFoodTable();

  const select = $('food');
  const current = select.value;
  select.innerHTML = foods.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');
  if (foods.some(f => f.id === current)) select.value = current;
  updateUnit(false);
}

/** @param {boolean} resetAmount */
function updateUnit(resetAmount) {
  const food = db.foods.find(f => f.id === $('food').value);
  if (!food) return;
  const changed = $('unit').value !== food.unit;
  $('unit').value = food.unit;
  if (resetAmount || changed) $('amount').value = food.unit === 'unidad' ? '3' : '100';
  const note = [Nutrition.stateNote(food), alertText(Nutrition.foodAlerts(food))].filter(Boolean).join(' ');
  $('foodHint').textContent = note;
  $('foodHint').hidden = !note;
}

function fillForms() {
  CONFIG_FIELDS.forEach(k => { $('cfg-' + k).value = /** @type {any} */ (db.config[k] ?? DEFAULT_CONFIG[k]); });
  fillWeightForm();
}

function fillWeightForm() {
  const w = db.weights.find(x => x.date === dateKey(selectedDate));
  $('weight').value = String(w?.weight ?? '');
  $('waist').value = String(w?.waist ?? '');
  $('bodyFat').value = String(w?.bodyFat ?? '');
  $('weightNote').value = w?.note ?? '';
  /** @type {AppElement} */ ($('weightForm').querySelector('button')).textContent = w ? 'Actualizar' : 'Guardar';
}

/** @param {Date} d */
function selectDate(d) {
  selectedDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  viewMonth = new Date(d.getFullYear(), d.getMonth(), 1, 12);
  fillWeightForm();
  render();
}

// ---------- Tabla Peruana de Composición de Alimentos ----------

/** @type {CatalogFood[] | null} */
let catalog = null;
/** @type {Promise<void> | null} */
let catalogLoading = null;

function loadCatalog() {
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
const catalogId = code => `tpca-${code.toLowerCase()}`;

function renderCatalog() {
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
function addFromCatalog(code) {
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

// ---------- Código de barras ----------

const ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
/** @type {MediaStream | null} */
let scanStream = null;
let scanRunning = false;
/** @type {string | null} */
let pendingFoodSource = null;

/** @type {ReturnType<typeof setTimeout> | undefined} */
let toastTimer;
/** @param {string} text */
function toast(text, ms = 5000) {
  // Con el escáner (modal) abierto el aviso quedaría detrás e inerte: se muestra dentro del diálogo.
  if ($('scanDialog').open) { setScanStatus(text); return; }
  let el = $('toast');
  if (!el) {
    el = /** @type {AppElement} */ (document.createElement('div'));
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/** @param {string} text */
const setScanStatus = text => { $('scanStatus').textContent = text; };

/** @param {string} src */
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
}

// BarcodeDetector nativo (Chrome/Android); si no existe, ZXing cargado bajo demanda (Safari/iOS).
async function makeDetector() {
  if ('BarcodeDetector' in window) {
    const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    return /** @param {AppElement} video */ async video => (await detector.detect(video))[0]?.rawValue;
  }
  if (!window.ZXing) await loadScript(ZXING_URL);
  const hints = new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E]]]);
  const reader = new ZXing.MultiFormatReader();
  reader.setHints(hints);
  const canvas = document.createElement('canvas');
  return /** @param {AppElement} video */ async video => {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).drawImage(video, 0, 0);
    try {
      const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(canvas)));
      return reader.decode(bitmap).getText();
    } catch { return null; }
  };
}

function stopScan() {
  scanRunning = false;
  scanStream?.getTracks().forEach(t => t.stop());
  scanStream = null;
  $('scanVideo').srcObject = null;
}

function closeScan() {
  stopScan();
  if ($('scanDialog').open) $('scanDialog').close();
}

async function startScan() {
  $('scanCode').value = '';
  $('scanName').value = '';
  $('scanResults').replaceChildren();
  setScanStatus('');
  $('scanCam').hidden = false;
  $('scanDialog').showModal();
  if (!navigator.mediaDevices?.getUserMedia) {
    noCamera('Sin cámara disponible. Busca por nombre o escribe el código.');
    return;
  }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
    if (!$('scanDialog').open) { stopScan(); return; }
    const video = $('scanVideo');
    video.srcObject = scanStream;
    await video.play();
    setScanStatus('Apunta al código de barras…');
    scanRunning = true;
    const detect = await makeDetector();
    while (scanRunning) {
      const code = await detect(video).catch(() => null);
      if (code) { navigator.vibrate?.(60); closeScan(); lookupBarcode(code); return; }
      await new Promise(r => setTimeout(r, 250));
    }
  } catch {
    stopScan();
    noCamera('No pude usar la cámara. Busca por nombre o escribe el código.');
  }
}

/** @param {string} msg */
function noCamera(msg) {
  $('scanCam').hidden = true;
  setScanStatus(msg);
  $('scanName').focus();
}

/** @param {string} message */
function showFoodForm(message) {
  goTab('ajustes');
  $('foodsPanel').open = true;
  $('foodForm').scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
  $('foodName').focus({ preventScroll: true });
  toast(message);
}

/** @param {string} code */
async function lookupBarcode(code) {
  const mine = db.foods.find(f => f.active !== false && f.source?.includes(`EAN ${code}`));
  if (mine) {
    $('food').value = mine.id;
    updateUnit(true);
    toast(`✅ Ya lo tienes: ${mine.name}. Quedó elegido en "Registrar alimento".`);
    $('add').scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    return;
  }
  toast('🔎 Buscando producto…', 10000);
  resetFoodForm();
  const sources = [];
  let name = '';
  /** @type {Record<string, any>} */
  let values = {};
  let networkError = false;

  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=product_name,brands,nutriments`);
    const data = await res.json();
    if (data.status === 1) {
      const n = data.product.nutriments || {};
      const brand = data.product.brands?.split(',')[0]?.trim();
      name = [data.product.product_name, brand].filter(Boolean).join(' · ');
      values = {
        k: n['energy-kcal_100g'] ?? (n.energy_100g != null ? n.energy_100g / 4.184 : null),
        p: n.proteins_100g, c: n.carbohydrates_100g, f: n.fat_100g, fiber: n.fiber_100g, sugar: n.sugars_100g
      };
      sources.push('Open Food Facts');
    }
  } catch { networkError = true; }

  // Si Open Food Facts no lo tiene o le faltan macros, completa con supermercados (/api/tienda).
  if (!['k', 'p', 'c', 'f'].every(k => hasValue(values[k]))) {
    try {
      const res = await fetch(`/api/tienda?ean=${encodeURIComponent(code)}`);
      const store = res.ok ? await res.json() : null;
      if (store?.found) {
        name ||= [store.name, store.brand].filter(Boolean).join(' · ');
        Object.entries(store.per100 || {}).forEach(([k, v]) => { if (!hasValue(values[k]) && hasValue(v)) values[k] = v; });
        sources.push(store.store);
      }
    } catch { networkError = true; }
  }

  if (!sources.length) {
    pendingFoodSource = `Código de barras · EAN ${code}`;
    showFoodForm(networkError
      ? '📡 No pude consultar los catálogos (¿sin internet?). Puedes llenarlo a mano.'
      : `❌ No encontré el código ${code}. Llénalo a mano desde la etiqueta y quedará guardado con ese código.`);
    return;
  }
  presentFood(name, values, sources, code);
}

/** @param {string} name @param {Record<string, any>} values @param {string[]} sources @param {string} [code] */
function presentFood(name, values, sources, code) {
  resetFoodForm();
  pendingFoodSource = `${sources.join(' + ')}${code ? ` · EAN ${code}` : ''}`;
  $('foodName').value = name;
  $('foodUnit').value = 'g';
  Object.entries(FOOD_INPUTS).forEach(([k, input]) => { $(input).value = hasValue(values[k]) ? String(round1(values[k])) : ''; });
  const missing = ['k', 'p', 'c', 'f'].filter(k => !hasValue(values[k])).length;
  showFoodForm(missing
    ? `⚠️ Encontrado en ${sources.join(' y ')}, pero faltan datos. Completa los macros desde la etiqueta (por 100 g).`
    : `✅ Encontrado en ${sources.join(' y ')}. Revisa los valores (por 100 g) y toca "Añadir alimento".`);
}

// ---------- Lista de compras (solo local, no se sincroniza) ----------

const SHOP_KEY = 'fittracker-shopping';
/** @type {ShopItem[]} */
let shopping = readJson(SHOP_KEY) || [];

function saveShopping() {
  localStorage.setItem(SHOP_KEY, JSON.stringify(shopping));
  renderShopping();
}

function renderShopping() {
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

/** @param {StoreResult} r */
function addToShopping(r) {
  const id = `${r.store}|${r.ean || r.name}`;
  if (shopping.some(i => i.id === id)) { toast('Ya está en tu lista 🛒'); return; }
  shopping.push({ id, name: r.name, store: r.store, price: r.price, deal: !!r.listPrice, url: r.url, done: false });
  saveShopping();
  $('shopPanel').open = true;
}

/** @type {StoreResult[]} */
let nameResults = [];
/** @type {ReturnType<typeof setTimeout> | undefined} */
let nameTimer;

async function searchByName() {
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
          ? `<i>${round1(p.k)} kcal</i><i>P ${round1(p.p ?? 0)}</i><i>C ${round1(p.c ?? 0)}</i><i>G ${round1(p.f ?? 0)}</i><i class="store">/100 g</i>`
          : '<i class="off">sin macros · los completas tú</i>';
        const meta = [r.quantity, r.store].filter(Boolean).map(esc).join(' · ');
        const off = r.listPrice && r.price ? Math.round((1 - r.price / r.listPrice) * 100) : 0;
        const price = r.price
          ? `<span class="scan-price"><b>S/ ${r.price.toFixed(2)}</b>${off ? `<s>S/ ${/** @type {number} */ (r.listPrice).toFixed(2)}</s>` : ''}</span>`
          : '';
        const deal = off ? '<i class="deal">OFERTA -' + off + '%</i>' : '';
        return `<div class="scan-row"><button type="button" class="tpca-item scan-result" data-result="${i}"><span><b>${esc(r.name)}</b>${price}<span class="scan-chips">${deal}${chips}</span>${meta ? `<small>${meta}</small>` : ''}</span><span aria-hidden="true">›</span></button><button type="button" class="secondary scan-cart" data-cart="${i}" aria-label="Agregar a la lista de compras">🛒</button></div>`;
      }).join('')
    : '<p class="muted scan-state">Sin resultados para esa palabra. Prueba más corta (ej. "galleta").</p>';
}

// ---------- Acciones ----------

/** @type {string | null} */
let editingFoodId = null;
/** @type {Record<NutrientId, string>} */
const FOOD_INPUTS = { k: 'foodK', p: 'foodP', c: 'foodC', f: 'foodF', fiber: 'foodFiber', sugar: 'foodSugar' };

/** @param {string | undefined} id */
function startFoodEdit(id) {
  const food = db.foods.find(f => f.id === id);
  if (!food) return;
  goTab('ajustes');
  editingFoodId = /** @type {string} */ (id);
  pendingFoodSource = null;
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

function resetFoodForm() {
  editingFoodId = null;
  pendingFoodSource = null;
  $('foodForm').reset();
  $('foodFormTitle').textContent = 'Añadir alimento a mano';
  $('foodSubmit').textContent = 'Añadir alimento';
  $('foodCancel').hidden = true;
}

function saveFood() {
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
function editEntry(id) {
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
function deleteEntry(id) {
  const e = db.entries.find(x => x.id === id);
  if (e && confirm(`¿Eliminar ${e.food} (${e.amount} ${e.unit})?`)) change('Registros', { ...e, deleted: true });
}

function copyPreviousDay() {
  const prevKey = dateKey(addDays(selectedDate, -1));
  const source = entriesOn(prevKey);
  if (!source.length) { alert('El día anterior no tiene registros.'); return; }
  if (!confirm(`¿Copiar ${source.length} alimentos del ${prevKey} a este día?`)) return;
  const date = dateKey(selectedDate);
  change('Registros', source.map(e => ({ ...e, id: newId(), date, deleted: false })));
}

function exportCsv() {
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

function defaultMeal() {
  const h = new Date().getHours();
  return h < 11 ? 'Desayuno' : h < 16 ? 'Almuerzo' : h < 19 ? 'Merienda' : 'Cena';
}

function bindEvents() {
  $('meal').innerHTML = MEALS.map(m => `<option>${m}</option>`).join('');
  $('meal').value = defaultMeal();

  $('prevMonth').onclick = () => moveCalendar(-1);
  $('nextMonth').onclick = () => moveCalendar(1);
  $('toggleCalendar').onclick = () => {
    calendarExpanded = !calendarExpanded;
    localStorage.setItem(CALENDAR_KEY, calendarExpanded ? '1' : '0');
    viewMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1, 12);
    renderCalendar();
  };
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
    if (del) { shopping = shopping.filter(i => i.id !== del.dataset.shopDel); saveShopping(); }
  };
  $('shopList').onchange = /** @param {DomEvent} e */ e => {
    const t = e.target.closest('[data-shop-toggle]');
    const item = t && shopping.find(i => i.id === t.dataset.shopToggle);
    if (item) { item.done = t.checked; saveShopping(); }
  };
  $('shopClear').onclick = () => { shopping = shopping.filter(i => !i.done); saveShopping(); };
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

// ---------- Inicio ----------

GSheets.init(window.FITTRACKER_CONFIG?.googleClientId);
account = readJson(ACCOUNT_KEY);
loadStore();
if (!account) migrateLegacy();
bindEvents();
bindOnboarding();
bindTips();
bindInstall();
fillForms();
$('connPanel').open = false;
showView();
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
setStatus(idleStatus());
sync();
