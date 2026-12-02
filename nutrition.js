'use strict';

// Cálculos nutricionales puros (sin DOM ni estado).
// Navegador: window.Nutrition · Node: require('./nutrition.js').
//
// Reglas de integridad:
// - Los cálculos internos NO redondean; solo se redondea al mostrar (round1 / fmt).
// - Un dato desconocido es null, nunca 0. Un 0 solo existe si la fuente lo declara.
// - Las kcal declaradas por la fuente nunca se reemplazan por 4/4/9: solo se comparan.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else /** @type {any} */ (root).Nutrition = api;
})(typeof self !== 'undefined' ? self : this, () => {
  /** @type {MacroId[]} */
  const MACRO_IDS = ['k', 'p', 'c', 'f'];
  /** @type {NutrientId[]} */
  const EXTRA_IDS = ['fiber', 'sugar'];
  /** @type {NutrientId[]} */
  const NUTRIENT_IDS = [...MACRO_IDS, ...EXTRA_IDS];

  /** @param {unknown} v */
  const isKnown = v => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));

  /** @param {unknown} v @returns {number | null} */
  function toNumberOrNull(v) {
    if (v === null || v === undefined || typeof v === 'boolean') return null;
    const s = String(v).trim().replace(',', '.');
    if (s === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  // Elimina el ruido binario (6.1 * 1.5 = 9.149999999999999) sin perder precisión nutricional.
  /** @param {unknown} n */
  const clean = n => Number(Number(n).toPrecision(12));

  // Redondeo de pantalla a 1 decimal, mitad lejos de cero (9.15 → 9.2).
  /** @param {unknown} n */
  function round1(n) {
    const x = Number(n);
    if (!Number.isFinite(x)) return 0;
    return (Math.sign(x) * Math.round(Math.abs(clean(x * 10)))) / 10;
  }

  /** @param {unknown} v @param {string} [suffix] */
  const fmt1 = (v, suffix = '') => (isKnown(v) ? round1(v) + suffix : '—');
  /** @param {unknown} v @param {string} [suffix] */
  const fmtInt = (v, suffix = '') => (isKnown(v) ? Math.round(clean(v)) + suffix : '—');

  // Factor de porción: valores por 100 g (unidad "g") o por unidad (unidad "unidad").
  /** @param {string | undefined} unit @param {unknown} amount */
  const portionFactor = (unit, amount) => (unit === 'unidad' ? Number(amount) : Number(amount) / 100);

  /** @param {NutrientValues & { unit?: string }} food @param {unknown} amount @returns {Nutrients} */
  function macrosFor(food, amount) {
    const factor = portionFactor(food.unit, amount);
    return /** @type {Nutrients} */ (Object.fromEntries(NUTRIENT_IDS.map(id => [id, isKnown(food[id]) ? clean(Number(food[id]) * factor) : null])));
  }

  // Nueva cantidad para un registro: escala los valores guardados en el propio registro, para no cambiar
  // su fuente nutricional aunque el alimento se haya editado después. Solo si el registro no tiene una
  // cantidad válida recurre al alimento, y únicamente si su base (g/unidad) es la misma.
  /**
   * @param {NutrientValues & { amount?: unknown, unit?: string }} entry
   * @param {(NutrientValues & { unit?: string }) | null | undefined} food
   * @param {unknown} amount
   * @returns {Nutrients}
   */
  function rescaleEntry(entry, food, amount) {
    if (Number(entry.amount) > 0) {
      const ratio = Number(amount) / Number(entry.amount);
      return /** @type {Nutrients} */ (Object.fromEntries(NUTRIENT_IDS.map(id => [id, isKnown(entry[id]) ? clean(Number(entry[id]) * ratio) : null])));
    }
    if (food && food.unit === entry.unit) return macrosFor(food, amount);
    return /** @type {Nutrients} */ (Object.fromEntries(NUTRIENT_IDS.map(id => [id, null])));
  }

  /** @param {NutrientValues[]} list @returns {Totals} */
  function totals(list) {
    const t = /** @type {Totals} */ ({ count: list.length, missing: {} });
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
  /** @template {NutrientValues & { meal: string }} E @param {E[]} entries @param {string[]} meals */
  function dayBreakdown(entries, meals) {
    /** @type {Record<string, E[]>} */
    const byMeal = Object.fromEntries(meals.map(m => [m, []]));
    /** @type {E[]} */
    const orphans = [];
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
  /** @param {NutrientValues} values @param {Factors | null | undefined} factors */
  function energyModels({ p, c, f, fiber }, factors) {
    const [P, C, F] = [p, c, f].map(Number);
    /** @type {EnergyModel[]} */
    const models = [{ id: 'atwater', label: '4/4/9 con carbohidratos totales', kcal: clean(4 * P + 4 * C + 9 * F) }];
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
  /** @type {Record<MacroId, string>} */
  const LABELS = { k: 'kcal', p: 'proteína', c: 'carbohidratos', f: 'grasas' };
  /**
   * @param {NutrientValues} values
   * @param {{ factors?: Factors | null, unit?: string, tolerancePct?: number, toleranceKcal?: number }} [options]
   */
  function energyCheck(values, { factors = null, unit = 'g', tolerancePct = 0.1, toleranceKcal = 5 } = {}) {
    const missing = MACRO_IDS.filter(id => !isKnown(values[id]));
    if (missing.length) return { status: 'incomplete', missing, reasons: [`sin dato de ${missing.map(id => LABELS[id]).join(', ')} en la fuente`] };
    const [k, p, c, f] = MACRO_IDS.map(id => Number(values[id]));
    /** @type {string[]} */
    const reasons = [];
    if ([k, p, c, f].some(n => n < 0)) reasons.push('hay valores negativos');
    if (unit !== 'unidad' && p + c + f > 100.5) reasons.push(`proteína + carbohidratos + grasas suman ${round1(p + c + f)} g en 100 g`);
    if (isKnown(values.fiber) && Number(values.fiber) > c + 0.05 && c > 0) {
      reasons.push('la fibra supera a los carbohidratos (¿la fuente da carbohidratos disponibles?)');
    }
    const models = energyModels(values, factors);
    const tol = Math.max(toleranceKcal, tolerancePct * Math.abs(k));
    const best = models.reduce((a, b) => (Math.abs(k - b.kcal) < Math.abs(k - a.kcal) ? b : a));
    const atwater = models[0].kcal;
    const base = { declared: k, atwater, diff: clean(k - atwater), best, models, tolerance: tol };
    if (reasons.length) return { ...base, status: 'inconsistent', reasons };
    // Se explica por otro modelo si ese modelo está claramente más cerca (≥ 2 kcal) que el 4/4/9.
    const otherIsBetter = best.id !== 'atwater' && Math.abs(k - atwater) - Math.abs(k - best.kcal) >= 2;
    if (Math.abs(k - best.kcal) <= tol && otherIsBetter) return { ...base, status: 'explained', reasons: [`cuadra con ${best.label}`] };
    if (Math.abs(k - atwater) <= tol) return { ...base, status: 'ok', reasons };
    if (Math.abs(k - best.kcal) <= tol) return { ...base, status: 'explained', reasons: [`cuadra con ${best.label}`] };
    return {
      ...base, status: 'inconsistent',
      reasons: [`kcal declaradas (${round1(k)}) vs. calculadas (${round1(atwater)} con 4/4/9; la más cercana ${round1(best.kcal)} con ${best.label})`]
    };
  }

  // ---------- Crudo / cocido ----------

  /** @type {Record<'crudo' | 'cocido', string>} */
  const STATES = { crudo: 'crudo / seco', cocido: 'cocido / listo' };
  /** @param {unknown} s */
  const normalizeText = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const COOKED_RE = /\b(cocid[oa]s?|sancochad[oa]s?|frit[oa]s?|hervid[oa]s?|asad[oa]s?|horneado|al horno|al vapor|guisad[oa]s?|estofad[oa]s?|cooked|boiled|fried|roasted|grilled|baked)\b/;
  const RAW_RE = /\b(crud[oa]s?|sin cocer|raw|uncooked)\b/;
  const DRY_RE = /\b(avena|arroz|fideos?|tallarin|lentejas?|frejol(es)?|garbanzos?|quinua|harina)\b.*\b(sec[oa]s?|dry)\b/;

  // Tolera mayúsculas/espacios escritos a mano en la hoja; cualquier otro valor = no indicado.
  /** @param {unknown} s @returns {'' | 'crudo' | 'cocido'} */
  const normalizeState = s => { const v = normalizeText(s).trim(); return v === 'crudo' || v === 'cocido' ? v : ''; };

  // Solo infiere si el nombre lo dice explícitamente; si es ambiguo o no lo dice, devuelve ''.
  /** @param {unknown} name @returns {'' | 'crudo' | 'cocido'} */
  function inferState(name) {
    const n = normalizeText(name);
    const cooked = COOKED_RE.test(n);
    const raw = RAW_RE.test(n) || DRY_RE.test(n);
    if (cooked === raw) return '';
    return cooked ? 'cocido' : 'crudo';
  }

  /** @param {Partial<Food> | null | undefined} food */
  function stateNote(food) {
    const state = normalizeState(food?.state);
    if (state === 'crudo') return 'Valores para el alimento crudo/seco: pésalo antes de cocinarlo.';
    if (state === 'cocido') return 'Valores para el alimento cocido: pésalo ya cocido.';
    if (food?.unit === 'unidad') return '';
    const guess = inferState(food?.name);
    return guess
      ? `Estado crudo/cocido no indicado (el nombre sugiere ${STATES[guess]}). Confírmalo con ✎ en Alimentos.`
      : 'Estado crudo/cocido no indicado: indícalo con ✎ en Alimentos para no mezclar pesos.';
  }

  // ---------- Procedencia y alertas por alimento ----------

  // Notas verificadas sobre registros concretos (no cambian sus valores).
  /** @type {Record<string, SourceNote>} */
  const SOURCE_NOTES = {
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
  /** @param {Partial<Food> | null | undefined} food */
  const isImported = food => (/Tabla Peruana/.test(food?.source || '') || /^tpca-/.test(food?.id || '')) &&
    /\*\s*$/.test(food?.name || '');
  const IMPORTED_NOTE = 'No medido en Perú: el INS tomó este dato de una tabla extranjera y puede no ser exacto.';

  // Devuelve { level: 'warn' | 'info' | '', messages: [] } para mostrar sin modificar nada.
  /** @param {Partial<Food> | null | undefined} food */
  function foodAlerts(food) {
    const known = SOURCE_NOTES[food?.id ?? ''];
    /** @type {string[]} */
    const warn = [];
    /** @type {string[]} */
    const info = [];
    const check = energyCheck(food ?? {}, { factors: known?.factors, unit: food?.unit });
    if (check.status === 'inconsistent' || check.status === 'incomplete') warn.push(...check.reasons);
    else if (check.status === 'explained') info.push(`Kcal ${check.reasons[0]}.`);
    if (known?.note) (known.suspicious ? warn : info).push(known.note);
    if (isImported(food)) info.push(IMPORTED_NOTE);
    return { level: warn.length ? 'warn' : info.length ? 'info' : '', messages: [...warn, ...info], check };
  }

  return {
    MACRO_IDS, EXTRA_IDS, NUTRIENT_IDS, STATES, SOURCE_NOTES,
    isKnown, toNumberOrNull, clean, round1, fmt1, fmtInt, portionFactor, macrosFor, rescaleEntry, totals,
    dayBreakdown, energyModels, energyCheck, normalizeState, inferState, stateNote, isImported, foodAlerts
  };
});
