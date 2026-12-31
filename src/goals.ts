// Metas según objetivo. Método (como Cronometer, MacroFactor, etc.):
// - Gasto: Mifflin-St Jeor (Frankenfield 2005: el más exacto en adultos) × factor de actividad.
// - Si hay datos reales (ingesta + tendencia de peso), se usa el gasto observado: kcal medias − Δpeso × 7700 / día.
// - Proteína y grasa por kg de peso de referencia (con sobrepeso se usa el peso de IMC 25, no el total).
// - Rangos: Helms 2014 (déficit: 2.3–3.1 g/kg magra), Morton 2018 (≥1.6 g/kg), Iraki 2019 (volumen +5–15 %).
// - Cardio: las kcal del reloj se cuentan al 75 % (Shcherbina 2017: errores de 27–93 % en gasto energético).

export type GoalId = 'cut' | 'recomp' | 'bulk';
export type GoalProfile = { weightKg: number, heightM: number, age: number, male: boolean, activity: number };
export type GoalPlan = { goal: GoalId, tdee: number, source: 'observado' | 'estimado', kcal: number, protein: number, carbs: number, fat: number, refWeight: number };

const KCAL_PER_KG = 7700;

export const GOALS: Record<GoalId, { label: string, hint: string, protein: number, fat: number }> = {
  cut: { label: 'Definición', hint: '−20 % del gasto', protein: 2.2, fat: 0.8 },
  recomp: { label: 'Recomposición', hint: 'mantenimiento; −10 % si IMC ≥ 25', protein: 2.0, fat: 0.9 },
  bulk: { label: 'Volumen', hint: '+10 % del gasto', protein: 1.8, fat: 1.0 }
};

export function bmr(p: GoalProfile) {
  return 10 * p.weightKg + 6.25 * p.heightM * 100 - 5 * p.age + (p.male ? 5 : -161);
}

// Gasto observado: regresión del peso (últimos 28 días) y kcal medias de los días con registro.
export function observedTdee(weights: { date: string, weight: number, deleted?: boolean }[], kcalByDate: Record<string, number>, today: string) {
  const day = (k: string) => Date.parse(k + 'T12:00:00Z') / 86400000;
  const t0 = day(today) - 28;
  const w = weights.filter(x => !x.deleted && day(x.date) >= t0 && day(x.date) <= day(today)).sort((a, b) => a.date.localeCompare(b.date));
  if (w.length < 2) return null;
  const first = day(w[0].date), last = day(w[w.length - 1].date), span = last - first;
  if (span < 14) return null;
  const mx = w.reduce((s, x) => s + day(x.date), 0) / w.length, my = w.reduce((s, x) => s + x.weight, 0) / w.length;
  const slope = w.reduce((s, x) => s + (day(x.date) - mx) * (x.weight - my), 0) / w.reduce((s, x) => s + (day(x.date) - mx) ** 2, 0);
  const logged = Object.entries(kcalByDate).filter(([k, v]) => v > 0 && day(k) >= first && day(k) <= last);
  if (logged.length < span * 0.7) return null;
  const avg = logged.reduce((s, [, v]) => s + v, 0) / logged.length;
  return Math.round(avg - slope * KCAL_PER_KG);
}

export function goalPlan(goal: GoalId, p: GoalProfile, observed: number | null = null): GoalPlan {
  const estimated = bmr(p) * p.activity;
  const sane = observed != null && observed > bmr(p) && observed < estimated * 1.4;
  const tdee = Math.round(sane ? observed as number : estimated);
  const bmi = p.weightKg / p.heightM ** 2;
  const factor = goal === 'cut' ? 0.8 : goal === 'bulk' ? 1.1 : bmi >= 25 ? 0.9 : 1;
  const refWeight = bmi > 25 ? 25 * p.heightM ** 2 : p.weightKg;
  const kcal = Math.round(tdee * factor / 10) * 10;
  const protein = Math.round(refWeight * GOALS[goal].protein);
  const fat = Math.round(Math.max(refWeight * GOALS[goal].fat, kcal * 0.2 / 9));
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { goal, tdee, source: sane ? 'observado' : 'estimado', kcal, protein, carbs, fat, refWeight: Math.round(refWeight * 10) / 10 };
}

// Meta de kcal del día: la base más las kcal del reloj ajustadas por su factor de confianza.
export function dayKcalGoal(base: number, cardioKcal: number, watchFactor: number) {
  return Math.round(base + Math.max(0, cardioKcal) * watchFactor);
}
