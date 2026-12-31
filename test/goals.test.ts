import test from 'node:test';
import assert from 'node:assert/strict';
import { dayKcalGoal, goalPlan, observedTdee } from '../src/goals.ts';

const P = { weightKg: 87.5, heightM: 1.7, age: 28, male: true, activity: 1.375 };

test('definición: −20 % del gasto y proteína sobre el peso de IMC 25 si hay sobrepeso', () => {
  const g = goalPlan('cut', P);
  assert.equal(g.tdee, 2478);
  assert.equal(g.kcal, 1980);
  assert.equal(g.refWeight, 72.2);
  assert.equal(g.protein, 159);
  assert.ok(Math.abs(g.protein * 4 + g.carbs * 4 + g.fat * 9 - g.kcal) < 12);
});

test('volumen > recomposición; recomposición con IMC ≥ 25 baja 10 %, sin sobrepeso mantiene', () => {
  assert.ok(goalPlan('bulk', P).kcal > goalPlan('recomp', P).kcal);
  assert.equal(goalPlan('recomp', P).kcal, 2230);
  const lean = goalPlan('recomp', { ...P, weightKg: 70 });
  assert.ok(Math.abs(lean.kcal - lean.tdee) <= 5);
});

test('gasto observado: come 2200 con peso estable → 2200; datos insuficientes → null', () => {
  const kcal: Record<string, number> = {};
  for (let d = 1; d <= 29; d++) kcal[`2026-12-${String(d).padStart(2, '0')}`] = 2200;
  const w = [{ date: '2026-12-01', weight: 87 }, { date: '2026-12-15', weight: 87 }, { date: '2026-12-29', weight: 87 }];
  assert.equal(observedTdee(w, kcal, '2026-12-30'), 2200);
  assert.equal(observedTdee(w.slice(0, 1), kcal, '2026-12-30'), null);
  assert.equal(goalPlan('cut', P, 2200).source, 'observado');
  assert.equal(goalPlan('cut', P, 2200).kcal, 1760);
});

test('meta del día suma solo la fracción configurada de las kcal del reloj', () => {
  assert.equal(dayKcalGoal(1980, 600, 0.75), 2430);
  assert.equal(dayKcalGoal(1980, 0, 0.75), 1980);
});
