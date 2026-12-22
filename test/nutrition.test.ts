import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as N from '../src/nutrition.ts';

// Valores por 100 g tal como están en las fuentes.
const TALLARIN = { id: 'tpca-a23', name: 'Fideo tallarín sancochado fortiticado con hierro', unit: 'g', k: 90, p: 3.1, c: 21.3, f: 0, fiber: 1.8, sugar: null, source: 'Tabla Peruana INS · A23' };
const CARNE = { id: 'tpca-f88', name: 'Res, carne frita**', unit: 'g', k: 182, p: 15.4, c: 6.1, f: 10.7, fiber: null, sugar: null, source: 'Tabla Peruana INS · F88' };
const LENTEJAS = { id: 'lentejas-cocidas', name: 'Lentejas sancochadas', unit: 'g', k: 116, p: 9, c: 20.1, f: 0.4, fiber: 7.9, sugar: 1.8, state: 'cocido' as const };
const HUEVO = { id: 'huevo', name: 'Huevo entero', unit: 'unidad', k: 72, p: 6.3, c: 0.4, f: 4.8 };

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('macrosFor: proporcional a 100 g y sin redondeo interno', () => {
  const m = N.macrosFor(CARNE, 150);
  assert.equal(m.k, 273);
  assert.equal(m.p, 23.1);
  assert.equal(m.c, 9.15); // antes se guardaba 9.1 o 9.2 según el ruido binario
  assert.equal(m.f, 16.05);
  assert.equal(N.macrosFor(TALLARIN, 300).fiber, 5.4);
});

test('macrosFor: por unidad multiplica por la cantidad', () => {
  const m = N.macrosFor(HUEVO, 3);
  assert.equal(m.k, 216);
  assert.equal(m.p, 18.9);
});

test('macrosFor: dato faltante queda null y un 0 real se conserva', () => {
  const m = N.macrosFor(CARNE, 200);
  assert.equal(m.fiber, null);
  assert.equal(N.macrosFor(TALLARIN, 300).f, 0);
  assert.equal(N.macrosFor({ unit: 'g', k: 100, p: '', c: undefined, f: 'x' }, 100).p, null);
});

test('rescaleEntry: misma base da lo mismo que calcular desde el alimento', () => {
  const entry = { amount: 100, unit: 'g', ...N.macrosFor(CARNE, 100) };
  assert.deepEqual(N.rescaleEntry(entry, CARNE, 150), N.macrosFor(CARNE, 150));
});

test('rescaleEntry: conserva la fuente del registro aunque el alimento se haya editado', () => {
  const entry = { amount: 150, unit: 'g', k: 174, p: 13.5, c: 30.2, f: 0.6, fiber: null, sugar: null, state: 'cocido' };
  const edited = { ...LENTEJAS, k: 65, p: 6.4, c: 18.3, f: 0.1, fiber: 7.9 };
  const m = N.rescaleEntry(entry, edited, 300);
  assert.deepEqual(m, { k: 348, p: 27, c: 60.4, f: 1.2, fiber: null, sugar: null });
  assert.equal('state' in m, false); // el estado del registro no se toca
});

test('rescaleEntry: registro sin cantidad válida usa el alimento solo si la base coincide', () => {
  assert.equal(N.rescaleEntry({ amount: 0, unit: 'g' }, CARNE, 100).k, 182);
  assert.equal(N.rescaleEntry({ amount: 0, unit: 'unidad' }, CARNE, 1).k, null);
});

test('rescaleEntry: si el alimento cambió de base escala el registro (antes daba ×100)', () => {
  const entry = { amount: 100, unit: 'g', k: 182, p: 15.4, c: 6.1, f: 10.7, fiber: null, sugar: null };
  const nowPerUnit = { ...CARNE, unit: 'unidad' };
  const m = N.rescaleEntry(entry, nowPerUnit, 150);
  assert.equal(m.k, 273);
  assert.equal(m.c, 9.15);
  assert.equal(m.fiber, null);
});

test('rescaleEntry: alimento eliminado escala desde el registro', () => {
  const entry = { amount: 2, unit: 'unidad', k: 144, p: 12.6, c: 0.8, f: 9.6, fiber: null, sugar: null };
  const m = N.rescaleEntry(entry, undefined, 3);
  assert.equal(m.k, 216);
  assert.equal(m.p, 18.9);
});

test('totals: caso merienda (717 kcal, 45.9 g proteína)', () => {
  const list = [N.macrosFor(TALLARIN, 300), N.macrosFor(CARNE, 150), N.macrosFor(LENTEJAS, 150)];
  const t = N.totals(list);
  assert.equal(t.k, 717);
  assert.equal(t.p, 45.9);
  assert.equal(t.c, 103.2);
  assert.equal(t.f, 16.65);
  assert.equal(N.round1(t.f), 16.7);
  assert.equal(t.missing.fiber, 1); // la carne no tiene dato de fibra
  assert.equal(t.fiber, 17.25);
});

test('totals: cuenta los datos faltantes de cualquier nutriente', () => {
  const t = N.totals([{ k: 100, p: null, c: 10, f: 1 }, { k: 50, p: 5, c: 5, f: 0 }]);
  assert.equal(t.k, 150);
  assert.equal(t.p, 5);
  assert.equal(t.missing.p, 1);
  assert.equal(t.missing.f, 0);
});

test('round1 / fmt: redondeo solo de pantalla, mitad lejos de cero', () => {
  assert.equal(N.round1(6.1 * 1.5), 9.2);
  assert.equal(N.round1(10.7 * 1.5), 16.1);
  assert.equal(N.round1(-0.25), -0.3);
  assert.equal(N.round1(null), 0);
  assert.equal(N.fmt1(null, ' g'), '—');
  assert.equal(N.fmt1(0, ' g'), '0 g');
  assert.equal(N.fmtInt(716.5, ' kcal'), '717 kcal');
});

test('toNumberOrNull: vacío o inválido es null, coma decimal aceptada', () => {
  assert.equal(N.toNumberOrNull(''), null);
  assert.equal(N.toNumberOrNull('  '), null);
  assert.equal(N.toNumberOrNull('abc'), null);
  assert.equal(N.toNumberOrNull('12,5'), 12.5);
  assert.equal(N.toNumberOrNull('0'), 0);
});

test('dayBreakdown: las comidas suman el día y los registros sin comida válida se ven', () => {
  const meals = ['Desayuno', 'Almuerzo', 'Merienda', 'Cena'];
  const entries = [
    { meal: 'Desayuno', k: 300, p: 20, c: 30, f: 10 },
    { meal: 'Merienda', ...N.macrosFor(CARNE, 150) },
    { meal: 'Snack', k: 100, p: 1, c: 20, f: 1 }
  ];
  const d = N.dayBreakdown(entries, meals);
  assert.equal(d.consistent, true);
  assert.equal(d.orphans.length, 1);
  assert.equal(d.day.k, 673);
  close(meals.reduce((s, m) => s + d.mealTotals[m].k, 0) + d.orphanTotals.k, d.day.k);
  assert.equal(d.mealTotals.Almuerzo.count, 0);
});

test('energyCheck: tallarín INS cuadra restando la fibra (no es error)', () => {
  const r = N.energyCheck(TALLARIN);
  assert.ok(r.status === 'explained');
  assert.equal(r.best.id, 'available');
  close(r.atwater, 97.6);
  close(r.diff, -7.6);
});

test('energyCheck: carne F88 cuadra con 4/4/9', () => {
  assert.equal(N.energyCheck(CARNE).status, 'ok');
});

test('energyCheck: lentejas USDA dentro de tolerancia y exactas con factores de la fuente', () => {
  assert.equal(N.energyCheck(LENTEJAS).status, 'ok');
  const src = N.energyModels(LENTEJAS, N.SOURCE_NOTES['lentejas-cocidas'].factors).find(m => m.id === 'source');
  assert.ok(src);
  assert.ok(Math.abs(src.kcal - 116) < 1.5);
});

test('energyCheck: lentejas INS (T53) solo cuadran sin fibra', () => {
  const r = N.energyCheck({ k: 65, p: 6.4, c: 18.3, f: 0.1, fiber: 7.9 });
  assert.ok(r.status === 'explained');
  assert.equal(r.best.id, 'available');
});

test('energyCheck: detecta inconsistencias y datos incompletos sin tocar las kcal', () => {
  const food = { k: 50, p: 10, c: 10, f: 10 };
  const r = N.energyCheck(food);
  assert.equal(r.status, 'inconsistent');
  assert.equal(food.k, 50);
  assert.equal(N.energyCheck({ k: 900, p: 40, c: 40, f: 40 }).status, 'inconsistent');
  const inc = N.energyCheck({ k: 233, p: 14.1, c: null, f: 19.2 });
  assert.equal(inc.status, 'incomplete');
  assert.deepEqual(inc.missing, ['c']);
});

test('energyCheck: por unidad no aplica el límite de 100 g', () => {
  assert.equal(N.energyCheck({ k: 605, p: 50, c: 40, f: 25 }, { unit: 'unidad' }).status, 'ok');
});

test('ml: escala por 100 ml, sin límite de 100 g ni nota crudo/cocido', () => {
  const ACEITE = { id: 'aceite', name: 'Aceite de oliva', unit: 'ml', k: 820, p: 0, c: 0, f: 92 };
  assert.equal(N.macrosFor(ACEITE, 15).k, 123);
  assert.equal(N.energyCheck({ k: 320, p: 0, c: 80, f: 0 }, { unit: 'ml' }).reasons.length, 0);
  assert.equal(N.stateNote({ name: 'Leche entera', unit: 'ml' }), '');
});

test('inferState: solo cuando el nombre lo dice; ambiguo o desconocido queda vacío', () => {
  assert.equal(N.inferState('Pechuga de pollo cruda'), 'crudo');
  assert.equal(N.inferState('Avena seca'), 'crudo');
  assert.equal(N.inferState('Fideo tallarín sancochado'), 'cocido');
  assert.equal(N.inferState('Res, carne frita**'), 'cocido');
  assert.equal(N.inferState('Res, carne pulpa de'), '');
  assert.equal(N.inferState('Papa, prefrita en aceite vegetal'), '');
  assert.equal(N.inferState('Arroz crudo y cocido'), '');
});

test('stateNote: no asume el estado si no está indicado', () => {
  assert.match(N.stateNote({ state: 'crudo' }), /antes de cocinarlo/);
  assert.match(N.stateNote({ state: 'cocido' }), /ya cocido/);
  assert.match(N.stateNote({ name: 'Pechuga de pollo cruda', unit: 'g' }), /no indicado.*sugiere crudo/);
  assert.match(N.stateNote({ name: 'Pan francés', unit: 'g' }), /no indicado/);
  assert.equal(N.normalizeState('hervido'), '');
  assert.equal(N.normalizeState(' Crudo '), 'crudo');
  assert.equal(N.normalizeState(null), '');
});

test('foodAlerts: F88 se marca para revisar y las lentejas informan su fuente', () => {
  const carne = N.foodAlerts(CARNE);
  assert.equal(carne.level, 'warn');
  assert.match(carne.messages.join(' '), /No medido en Perú/);
  const lent = N.foodAlerts(LENTEJAS);
  assert.equal(lent.level, 'info');
  assert.match(lent.messages.join(' '), /3\.47/);
  assert.equal(N.foodAlerts(TALLARIN).level, 'info');
});

test('Tabla Peruana: todos los registros se evalúan sin errores y los faltantes no son 0', () => {
  const data: { foods: [string, string, number, ...(number | null)[]][] } =
    JSON.parse(readFileSync(new URL('../public/data/tabla-peruana.json', import.meta.url), 'utf8'));
  const counts: Record<string, number> = {};
  data.foods.forEach(([code, , , k, p, c, f, fiber]) => {
    const r = N.energyCheck({ k, p, c, f, fiber });
    counts[r.status] = (counts[r.status] || 0) + 1;
    if ([k, p, c, f].some(v => v == null)) assert.equal(r.status, 'incomplete', code);
  });
  assert.equal(counts.incomplete, 44);
  assert.ok(counts.explained > 300, JSON.stringify(counts));
});

test('isImported: solo alimentos INS con * o ** al final del nombre', () => {
  assert.equal(N.isImported(CARNE), true);
  assert.equal(N.isImported({ id: 'tpca-f88', name: 'Res, carne frita**' }), true); // sin campo source (registros antiguos)
  assert.equal(N.isImported({ id: 'tpca-x1', name: 'Papa amarilla*', source: 'Tabla Peruana INS · X1' }), true);
  assert.equal(N.isImported(TALLARIN), false);
  assert.equal(N.isImported({ id: 'mio', name: 'Mi receta**', source: '' }), false);
});
