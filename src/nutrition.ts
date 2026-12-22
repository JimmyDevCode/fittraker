// Cálculos nutricionales puros (sin DOM ni estado).
// Módulo ES: lo importan la app (navegador) y los tests (Node).
//
// Reglas de integridad:
// - Los cálculos internos NO redondean; solo se redondea al mostrar (round1 / fmt).
// - Un dato desconocido es null, nunca 0. Un 0 solo existe si la fuente lo declara.
// - Las kcal declaradas por la fuente nunca se reemplazan por 4/4/9: solo se comparan.

const MACRO_IDS: MacroId[] = ['k', 'p', 'c', 'f'];
const EXTRA_IDS: NutrientId[] = ['fiber', 'sugar'];
const NUTRIENT_IDS: NutrientId[] = [...MACRO_IDS, ...EXTRA_IDS];

const isKnown = (v: unknown) => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));

function toNumberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || typeof v === 'boolean') return null;
  const s = String(v).trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Elimina el ruido binario (6.1 * 1.5 = 9.149999999999999) sin perder precisión nutricional.
const clean = (n: unknown) => Number(Number(n).toPrecision(12));

// Redondeo de pantalla a 1 decimal, mitad lejos de cero (9.15 → 9.2).
function round1(n: unknown) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return (Math.sign(x) * Math.round(Math.abs(clean(x * 10)))) / 10;
}

const fmt1 = (v: unknown, suffix: string = '') => (isKnown(v) ? round1(v) + suffix : '—');
const fmtInt = (v: unknown, suffix: string = '') => (isKnown(v) ? Math.round(clean(v)) + suffix : '—');

// Factor de porción: valores por 100 g o 100 ml (unidad "g"/"ml") o por unidad (unidad "unidad").
const portionFactor = (unit: string | undefined, amount: unknown) => (unit === 'unidad' ? Number(amount) : Number(amount) / 100);

function macrosFor(food: NutrientValues & { unit?: string }, amount: unknown): Nutrients {
  const factor = portionFactor(food.unit, amount);
  return Object.fromEntries(NUTRIENT_IDS.map(id => [id, isKnown(food[id]) ? clean(Number(food[id]) * factor) : null])) as Nutrients;
}

// Nueva cantidad para un registro: escala los valores guardados en el propio registro, para no cambiar
// su fuente nutricional aunque el alimento se haya editado después. Solo si el registro no tiene una
// cantidad válida recurre al alimento, y únicamente si su base (g/unidad) es la misma.
function rescaleEntry(entry: NutrientValues & { amount?: unknown, unit?: string }, food: (NutrientValues & { unit?: string }) | null | undefined, amount: unknown): Nutrients {
  if (Number(entry.amount) > 0) {
    const ratio = Number(amount) / Number(entry.amount);
    return Object.fromEntries(NUTRIENT_IDS.map(id => [id, isKnown(entry[id]) ? clean(Number(entry[id]) * ratio) : null])) as Nutrients;
  }
  if (food && food.unit === entry.unit) return macrosFor(food, amount);
  return Object.fromEntries(NUTRIENT_IDS.map(id => [id, null])) as Nutrients;
}

function totals(list: NutrientValues[]): Totals {
  const t = { count: list.length, missing: {} } as Totals;
  NUTRIENT_IDS.forEach(id => { t[id] = 0; t.missing[id] = 0; });
  list.forEach(e => NUTRIENT_IDS.forEach(id => {
    if (isKnown(e[id])) t[id] += Number(e[id]);
    else t.missing[id]++;
  }));
  NUTRIENT_IDS.forEach(id => { t[id] = clean(t[id]); });
  return t;
}

// Totales por comida y del día. Los registros con una comida desconocida van a "orphans"
// para que nunca sumen al día sin verse en ninguna tarjeta.
function dayBreakdown<E extends NutrientValues & { meal: string }>(entries: E[], meals: string[]) {
  const byMeal: Record<string, E[]> = Object.fromEntries(meals.map(m => [m, []]));
  const orphans: E[] = [];
  entries.forEach(e => (byMeal[e.meal] ? byMeal[e.meal] : orphans).push(e));
  const mealTotals = Object.fromEntries(meals.map(m => [m, totals(byMeal[m])]));
  const orphanTotals = totals(orphans);
  const day = totals(entries);
  const consistent = NUTRIENT_IDS.every(id =>
    Math.abs(meals.reduce((s, m) => s + mealTotals[m][id], 0) + orphanTotals[id] - day[id]) < 1e-6);
  return { byMeal, orphans, mealTotals, orphanTotals, day, consistent };
}

// ---------- Energía declarada vs. calculada ----------

const ATWATER = { p: 4, c: 4, f: 9 };

// Modelos de cálculo habituales en las fuentes:
// - 4/4/9 con carbohidratos totales (incluyen fibra).
// - 4/4/9 con carbohidratos disponibles (total − fibra): así calcula el INS peruano.
// - Igual que el anterior + fibra a 2 kcal/g (criterio UE/FAO).
// - Factores específicos de la fuente (p. ej. USDA para legumbres 3.47/4.07/8.37).
function energyModels({ p, c, f, fiber }: NutrientValues, factors: Factors | null | undefined) {
  const [P, C, F] = [p, c, f].map(Number);
  const models: EnergyModel[] = [{ id: 'atwater', label: '4/4/9 con carbohidratos totales', kcal: clean(4 * P + 4 * C + 9 * F) }];
  if (isKnown(fiber) && Number(fiber) > 0 && Number(fiber) <= C) {
    const avail = C - Number(fiber);
    models.push({ id: 'available', label: '4/4/9 con carbohidratos disponibles (sin fibra)', kcal: clean(4 * P + 4 * avail + 9 * F) });
    models.push({ id: 'fiber2', label: '4/4/9 sin fibra + fibra a 2 kcal/g', kcal: clean(4 * P + 4 * avail + 9 * F + 2 * Number(fiber)) });
  }
  if (factors) {
    models.push({ id: 'source', label: `factores de la fuente ${factors.p}/${factors.c}/${factors.f}`, kcal: clean(factors.p * P + factors.c * C + factors.f * F) });
  }
  return models;
}

// status: 'ok' (cuadra con 4/4/9) · 'explained' (cuadra con otro modelo legítimo)
//         'inconsistent' (no cuadra con ninguno o hay valores imposibles) · 'incomplete' (faltan datos)
const LABELS: Record<MacroId, string> = { k: 'kcal', p: 'proteína', c: 'carbohidratos', f: 'grasas' };
// Texto de la base de los valores nutricionales de un alimento.
const baseLabel = (unit: string | undefined) => (unit === 'unidad' ? 'por unidad' : unit === 'ml' ? 'por 100 ml' : 'por 100 g');

function energyCheck(values: NutrientValues, { factors = null, unit = 'g', tolerancePct = 0.1, toleranceKcal = 5 }: { factors?: Factors | null, unit?: string, tolerancePct?: number, toleranceKcal?: number } = {}) {
  const missing = MACRO_IDS.filter(id => !isKnown(values[id]));
  if (missing.length) return { status: 'incomplete' as const, missing, reasons: [`sin dato de ${missing.map(id => LABELS[id]).join(', ')} en la fuente`] };
  const [k, p, c, f] = MACRO_IDS.map(id => Number(values[id]));
  const reasons: string[] = [];
  if ([k, p, c, f].some(n => n < 0)) reasons.push('hay valores negativos');
  // En 100 ml puede haber más de 100 g de macros (aceite, jarabes), así que solo se valida por peso.
  if (unit === 'g' && p + c + f > 100.5) reasons.push(`proteína + carbohidratos + grasas suman ${round1(p + c + f)} g en 100 g`);
  if (isKnown(values.fiber) && Number(values.fiber) > c + 0.05 && c > 0) {
    reasons.push('la fibra supera a los carbohidratos (¿la fuente da carbohidratos disponibles?)');
  }
  const models = energyModels(values, factors);
  const tol = Math.max(toleranceKcal, tolerancePct * Math.abs(k));
  const best = models.reduce((a, b) => (Math.abs(k - b.kcal) < Math.abs(k - a.kcal) ? b : a));
  const atwater = models[0].kcal;
  const base = { declared: k, atwater, diff: clean(k - atwater), best, models, tolerance: tol };
  if (reasons.length) return { ...base, status: 'inconsistent' as const, reasons };
  // Se explica por otro modelo si ese modelo está claramente más cerca (≥ 2 kcal) que el 4/4/9.
  const otherIsBetter = best.id !== 'atwater' && Math.abs(k - atwater) - Math.abs(k - best.kcal) >= 2;
  if (Math.abs(k - best.kcal) <= tol && otherIsBetter) return { ...base, status: 'explained' as const, reasons: [`cuadra con ${best.label}`] };
  if (Math.abs(k - atwater) <= tol) return { ...base, status: 'ok' as const, reasons };
  if (Math.abs(k - best.kcal) <= tol) return { ...base, status: 'explained' as const, reasons: [`cuadra con ${best.label}`] };
  return {
    ...base, status: 'inconsistent' as const,
    reasons: [`kcal declaradas (${round1(k)}) vs. calculadas (${round1(atwater)} con 4/4/9; la más cercana ${round1(best.kcal)} con ${best.label})`]
  };
}

// ---------- Crudo / cocido ----------

const STATES: Record<'crudo' | 'cocido', string> = { crudo: 'crudo / seco', cocido: 'cocido / listo' };
const normalizeText = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const COOKED_RE = /\b(cocid[oa]s?|sancochad[oa]s?|frit[oa]s?|hervid[oa]s?|asad[oa]s?|horneado|al horno|al vapor|guisad[oa]s?|estofad[oa]s?|cooked|boiled|fried|roasted|grilled|baked)\b/;
const RAW_RE = /\b(crud[oa]s?|sin cocer|raw|uncooked)\b/;
const DRY_RE = /\b(avena|arroz|fideos?|tallarin|lentejas?|frejol(es)?|garbanzos?|quinua|harina)\b.*\b(sec[oa]s?|dry)\b/;

// Tolera mayúsculas/espacios escritos a mano en la hoja; cualquier otro valor = no indicado.
const normalizeState = (s: unknown): '' | 'crudo' | 'cocido' => { const v = normalizeText(s).trim(); return v === 'crudo' || v === 'cocido' ? v : ''; };

// Solo infiere si el nombre lo dice explícitamente; si es ambiguo o no lo dice, devuelve ''.
function inferState(name: unknown): '' | 'crudo' | 'cocido' {
  const n = normalizeText(name);
  const cooked = COOKED_RE.test(n);
  const raw = RAW_RE.test(n) || DRY_RE.test(n);
  if (cooked === raw) return '';
  return cooked ? 'cocido' : 'crudo';
}

function stateNote(food: Partial<Food> | null | undefined) {
  const state = normalizeState(food?.state);
  if (state === 'crudo') return 'Valores para el alimento crudo/seco: pésalo antes de cocinarlo.';
  if (state === 'cocido') return 'Valores para el alimento cocido: pésalo ya cocido.';
  if (food?.unit === 'unidad' || food?.unit === 'ml') return '';
  const guess = inferState(food?.name);
  return guess
    ? `Estado crudo/cocido no indicado (el nombre sugiere ${STATES[guess]}). Confírmalo con ✎ en Alimentos.`
    : 'Estado crudo/cocido no indicado: indícalo con ✎ en Alimentos para no mezclar pesos.';
}

// ---------- Procedencia y alertas por alimento ----------

// Notas verificadas sobre registros concretos (no cambian sus valores).
const SOURCE_NOTES: Record<string, SourceNote> = {
  'lentejas-cocidas': {
    source: 'USDA SR Legacy · FDC 172421 (Lentils, mature seeds, cooked, boiled, without salt)',
    factors: { p: 3.47, c: 4.07, f: 8.37 },
    note: 'Carbohidratos totales por diferencia (incluyen 7.9 g de fibra); kcal con factores específicos 3.47/4.07/8.37. ' +
      'Difiere de la Tabla Peruana (T53 Lentejas chicas cocidas: 65 kcal, 6.4 g proteína).'
  },
  'tpca-f88': {
    suspicious: true,
    note: 'Tiene menos proteína que la carne cruda (15.4 g vs 21.3 g) y 6.1 g de carbohidratos, que la carne sola no tiene: ' +
      'revisa el dato antes de usarlo.'
  }
};

// El INS marca con * o ** los valores que no analizó en Perú y tomó de tablas extranjeras.
// Se reconoce por la fuente o por el id de catálogo (alimentos agregados antes de guardar la fuente).
const isImported = (food: Partial<Food> | null | undefined) => (/Tabla Peruana/.test(food?.source || '') || /^tpca-/.test(food?.id || '')) &&
  /\*\s*$/.test(food?.name || '');
const IMPORTED_NOTE = 'No medido en Perú: el INS tomó este dato de una tabla extranjera y puede no ser exacto.';

// Devuelve { level: 'warn' | 'info' | '', messages: [] } para mostrar sin modificar nada.
function foodAlerts(food: Partial<Food> | null | undefined) {
  const known = SOURCE_NOTES[food?.id ?? ''];
  const warn: string[] = [];
  const info: string[] = [];
  const check = energyCheck(food ?? {}, { factors: known?.factors, unit: food?.unit });
  if (check.status === 'inconsistent' || check.status === 'incomplete') warn.push(...check.reasons);
  else if (check.status === 'explained') info.push(`Kcal ${check.reasons[0]}.`);
  if (known?.note) (known.suspicious ? warn : info).push(known.note);
  if (isImported(food)) info.push(IMPORTED_NOTE);
  return { level: warn.length ? 'warn' : info.length ? 'info' : '', messages: [...warn, ...info], check };
}

export {
  MACRO_IDS, EXTRA_IDS, NUTRIENT_IDS, STATES, SOURCE_NOTES,
  isKnown, toNumberOrNull, clean, round1, fmt1, fmtInt, portionFactor, macrosFor, rescaleEntry, totals,
  dayBreakdown, energyModels, energyCheck, normalizeState, inferState, stateNote, isImported, foodAlerts, baseLabel
};
