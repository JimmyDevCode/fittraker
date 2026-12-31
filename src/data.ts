import * as Nutrition from './nutrition.ts';

export const STORE_KEY = 'fittracker-v2';
export const LEGACY_KEY = 'fittracker-v1';
export const STORE_PREFIX = 'fittracker-v3:';
export const ACCOUNT_KEY = 'fittracker-account';
export const LOCAL_MODE_KEY = 'fittracker-local-mode';
export const TIPS_KEY = 'fittracker-tips-vistos';
export const DEFAULT_MEALS = ['Desayuno', 'Almuerzo', 'Merienda', 'Cena'];
export const MEALS_KEY = 'comidas';
export const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const TABLES = ['Alimentos', 'Config', 'Registros', 'Peso', 'Rutina', 'Series', 'Cardio'];
export const KEY_FIELD: Record<string, string> = { Alimentos: 'id', Registros: 'id', Peso: 'date', Config: 'key', Rutina: 'id', Series: 'id', Cardio: 'id' };
export const MACROS: { id: MacroId, label: string, unit: string, goal: string }[] = [
  { id: 'k', label: 'Calorías', unit: 'kcal', goal: 'meta_kcal' },
  { id: 'p', label: 'Proteína', unit: 'g', goal: 'meta_proteina' },
  { id: 'c', label: 'Carbohidratos', unit: 'g', goal: 'meta_carbohidratos' },
  { id: 'f', label: 'Grasas', unit: 'g', goal: 'meta_grasas' }
];
// Opcionales y sin meta: solo se suman si el alimento tiene el dato.
export const EXTRAS: { id: NutrientId, label: string, icon: string }[] = [
  { id: 'fiber', label: 'Fibra', icon: '🌾' },
  { id: 'sugar', label: 'Azúcares', icon: '🍬' }
];
export const CONFIG_FIELDS = ['meta_kcal', 'meta_proteina', 'meta_carbohidratos', 'meta_grasas', 'altura_m', 'peso_inicial_kg', 'meta_sesiones_semana', 'factor_reloj'];
// Sin valor por defecto: los pide el selector de objetivo.
export const PROFILE_FIELDS = ['edad', 'sexo', 'actividad'];
export const DEFAULT_CONFIG: Record<string, number> = { meta_kcal: 2200, meta_proteina: 160, meta_carbohidratos: 220, meta_grasas: 73, altura_m: 1.7, peso_inicial_kg: 87, meta_sesiones_semana: 4, factor_reloj: 0.75 };
export const CONFIG_DESCRIPTIONS: Record<string, string> = {
  meta_kcal: 'Meta diaria de calorías (kcal)',
  meta_proteina: 'Meta diaria de proteína (g)',
  meta_carbohidratos: 'Meta diaria de carbohidratos (g)',
  meta_grasas: 'Meta diaria de grasas (g)',
  altura_m: 'Altura en metros',
  peso_inicial_kg: 'Peso al iniciar el plan (kg)',
  meta_sesiones_semana: 'Sesiones de entreno por semana para mantener la racha',
  edad: 'Edad en años (para estimar el gasto calórico)',
  sexo: 'Sexo para estimar el gasto calórico (1 = hombre, 0 = mujer)',
  actividad: 'Factor de actividad diaria sin contar cardio (1.2 sedentario, 1.375 ligero, 1.55 moderado, 1.725 alto)',
  factor_reloj: 'Fracción de las kcal del reloj que se suman a la meta del día (los relojes sobreestiman)',
  comidas: 'Comidas del día, en orden y separadas por coma',
  bloque: 'Bloque de especialización activo: brazos, hombros o dominadas',
  bloque_inicio: 'Fecha de inicio del bloque (vacío = sin bloque)',
  dominadas_max: 'Máximo de dominadas seguidas (para el bloque de dominadas)',
  volumen_paso: 'Ajuste de volumen aplicado a la rutina (0, 1 o 2)',
  volumen_paso_fecha: 'Fecha en que se aplicó el último paso del ajuste de volumen'
};

// ---------- Ajuste de volumen ----------
// Más series = más hipertrofia con retornos decrecientes (Pelland 2025): se sube poco a poco
// donde la rutina base va corta (deltoides, pantorrillas, glúteo).
export const VOLUME_KEY = 'volumen_paso';
export const VOLUME_DATE_KEY = 'volumen_paso_fecha';
export const VOLUME_WAIT_DAYS = 14;
// Si el id no está en tu hoja, se busca un ejercicio activo de la misma sesión y músculo.
export interface VolumeBump { id: string; session: string; muscle: string; add: number }
export interface VolumeStep { title: string; changes: string[]; bumps: VolumeBump[]; adds?: RoutineItem[] }
export const VOLUME_STEPS: VolumeStep[] = [
  {
    title: 'Paso 1',
    changes: ['Hombro lateral 6 → 8 series/semana (+1 en Push y +1 en Torso)', 'Hombro posterior 3 → 5 (+2 de face pull en Torso)', 'Pantorrillas 5 → 7 (+2 en Pierna A)'],
    bumps: [
      { id: 'push-laterales', session: 'Push', muscle: 'Hombro Lateral', add: 1 },
      { id: 'torso-laterales', session: 'Torso', muscle: 'Hombro Lateral', add: 1 },
      { id: 'piernaa-pantorrilla', session: 'Pierna A', muscle: 'Pantorrillas', add: 2 }
    ],
    adds: [{ id: 'torso-face-pull', session: 'Torso', day: 'Jueves', order: 4.5, name: 'Face pull en polea', muscle: 'Hombro Posterior', sets: 2, repsMin: 12, repsMax: 15, rirTarget: '1–2', warmup: '', notes: '90 seg | Cuerda a la frente abriendo los codos; pausa de 1 seg atrás.', active: true }]
  },
  {
    title: 'Paso 2',
    changes: ['Hombro lateral 8 → 10 series/semana (+1 en Push y +1 en Torso)', 'Glúteo 6 → 8 (+1 abducción y +1 hip thrust)'],
    bumps: [
      { id: 'push-laterales', session: 'Push', muscle: 'Hombro Lateral', add: 1 },
      { id: 'torso-laterales', session: 'Torso', muscle: 'Hombro Lateral', add: 1 },
      { id: 'piernaa-abduccion', session: 'Pierna A', muscle: 'Glúteo / Cadera', add: 1 },
      { id: 'piernab-hip-thrust', session: 'Pierna B', muscle: 'Glúteo / Cadera', add: 1 }
    ]
  }
];

// ---------- Bloques de especialización ----------
// Un bloque a la vez: prioriza un grupo con volumen extra y baja un poco el resto para recuperarte.
// Músculos pequeños (brazos, deltoides) aguantan entreno diario; las dominadas, 3 días por semana.
export const BLOCK_KEY = 'bloque';
export const BLOCK_START_KEY = 'bloque_inicio';
export const PULLUP_MAX_KEY = 'dominadas_max';

export interface BlockPlan { sets: number; reps?: [number, number]; text: string; note?: string }
export interface BlockDef {
  id: string; emoji: string; title: string; session: string; days: number;
  trainDays: number[] | null;         // días de la semana (0 = lunes); null = todos los días
  summary: string; evidence: string; reduceNote: string;
  reduce: (ex: RoutineItem) => boolean;
  variants: RoutineItem[][];          // se alternan sesión a sesión (A/B)
  plan: (s: { n: number, day: number, week: number, last: boolean, max: number }) => BlockPlan;
}

const blockExercise = (session: string, id: string, order: number, name: string, muscle: string, repsMin: number, repsMax: number, rirTarget: string, warmup: string, notes: string): RoutineItem =>
  ({ id: `bloque-${id}`, session, day: '', order, name, muscle, sets: 2, repsMin, repsMax, rirTarget, warmup, notes, active: true });

// Series diarias por ejercicio: 2 la semana 1, 3 la semana 2 y 4 desde el día 16 (como Nippard).
const dailyPlan = ({ day }: { day: number }): BlockPlan => {
  const sets = day <= 7 ? 2 : day <= 15 ? 3 : 4;
  return { sets, text: `${sets} series por ejercicio`, note: day === 8 || day === 16 ? `⬆️ Desde hoy sube a ${sets} series.` : undefined };
};

export const BLOCKS: BlockDef[] = [
  {
    id: 'brazos', emoji: '💪', title: 'Brazos', session: 'Brazos', days: 30, trainDays: null,
    summary: 'Bíceps y tríceps todos los días con volumen creciente (2 → 3 → 4 series diarias), alternando ejercicios A/B.',
    evidence: 'Inspirado en el experimento de Jeff Nippard (dic 2026): +1,9 cm de brazo en 30 días. Es una sola persona y parte puede ser hinchazón, pero encaja con la evidencia de que más volumen da más crecimiento.',
    reduceNote: 'Pecho y espalda llevan 1 serie menos mientras dure el bloque.',
    reduce: ex => ['Pecho', 'Espalda'].includes(ex.muscle),
    variants: [
      [blockExercise('Brazos', 'curl-inclinado', 1, 'Curl inclinado con mancuernas', 'Bíceps', 8, 12, '1–2', '50%×10', '90 seg | Brazos atrás, sin balanceo; sube empujando con el meñique.'),
        blockExercise('Brazos', 'triceps-nuca', 2, 'Extensión de tríceps sobre la cabeza en polea', 'Tríceps', 8, 12, '1–2', '50%×10', '90 seg | Estira al máximo abajo: es lo que más hace crecer la cabeza larga.')],
      [blockExercise('Brazos', 'curl-z', 1, 'Curl estricto con barra Z', 'Bíceps', 8, 12, '1–2', '50%×10', '90 seg | Codos fijos y espalda quieta, sin impulso.'),
        blockExercise('Brazos', 'triceps-jalon', 2, 'Jalón de tríceps en polea', 'Tríceps', 10, 15, '1–2', '50%×10', '90 seg | Codos pegados al cuerpo; extiende del todo abajo.')]
    ],
    plan: dailyPlan
  },
  {
    id: 'hombros', emoji: '🦾', title: 'Hombros 3D', session: 'Hombros', days: 30, trainDays: null,
    summary: 'Deltoides lateral y posterior todos los días con volumen creciente (2 → 3 → 4 series diarias), alternando ejercicios A/B.',
    evidence: 'Son músculos pequeños que fatigan poco y se recuperan rápido, así que toleran alta frecuencia; más series semanales dan más crecimiento (Pelland et al., 2025).',
    reduceNote: 'Las elevaciones laterales y posteriores de tu rutina llevan 1 serie menos mientras dure el bloque.',
    reduce: ex => ['Hombro Lateral', 'Hombro Posterior'].includes(ex.muscle),
    variants: [
      [blockExercise('Hombros', 'laterales-manc', 1, 'Elevaciones laterales con mancuernas', 'Hombro Lateral', 10, 15, '1–2', '50%×10', '60–90 seg | Sube hasta la altura del hombro, sin columpiar el torso.'),
        blockExercise('Hombros', 'peck-inverso', 2, 'Peck deck inverso', 'Hombro Posterior', 10, 15, '1–2', '', '60–90 seg | Brazos casi rectos; abre sin juntar escápulas.')],
      [blockExercise('Hombros', 'laterales-polea', 1, 'Elevación lateral en polea (a 1 brazo)', 'Hombro Lateral', 10, 15, '1–2', '50%×10', '60–90 seg | Polea por detrás del cuerpo para cargar el estiramiento.'),
        blockExercise('Hombros', 'face-pull', 2, 'Face pull en polea', 'Hombro Posterior', 12, 15, '1–2', '', '60–90 seg | Tira hacia la frente con los codos altos y rota afuera al final.')]
    ],
    plan: dailyPlan
  },
  {
    id: 'dominadas', emoji: '🧗', title: 'Dominadas', session: 'Dominadas', days: 28, trainDays: [0, 2, 4],
    summary: 'Lunes, miércoles y viernes: muchas series cortas de dominadas lejos del fallo, subiendo el total de reps cada semana. La última sesión pruebas tu nuevo máximo.',
    evidence: 'Para ganar fuerza, entrenar el ejercicio más veces por semana sí ayuda (Pelland et al., 2025), y las series lejos del fallo dan casi la misma fuerza con menos fatiga (Robinson et al., 2024).',
    reduceNote: 'Los jalones de tu rutina llevan 1 serie menos mientras dure el bloque.',
    reduce: ex => ex.muscle === 'Espalda' && /jal[oó]n/i.test(ex.name),
    variants: [[blockExercise('Dominadas', 'dominadas', 1, 'Dominadas (agarre prono o neutro)', 'Espalda', 3, 3, '2–3', '',
      '2 min | Series limpias, sin llegar al fallo: es práctica de fuerza. En peso pon 0 o el lastre. Si una serie no sale, termínala con banda o negativas.')]],
    plan: ({ week, last, max }) => {
      if (last) return { sets: 1, reps: [max + 1, max + 5], text: '🏁 Prueba de máximo: 1 serie al fallo con buena técnica', note: 'Anota tu nuevo máximo al empezar el próximo bloque.' };
      const reps = Math.max(2, Math.round(max * 0.6)) + (week >= 3 ? 1 : 0);
      const sets = week % 2 ? 5 : 6;
      return { sets, reps: [reps, reps], text: `${sets} × ${reps} reps (${sets * reps} en total)`, note: week === 3 ? '⬆️ Esta semana sube 1 rep por serie.' : undefined };
    }
  }
];


// El orden importa para migrar los datos de la v1 (guardaban el índice del alimento).
// Valores por 100 g (unidad "g"), por 100 ml (unidad "ml") o por unidad (unidad "unidad").
// Estado solo cuando el nombre lo indica; fibra/azúcares/fuente solo si están verificados.
export const DEFAULT_FOOD_ROWS: [string, string, Unit, number, number, number, number, FoodState?, number?, number?, string?][] = [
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
export const DEFAULT_FOODS: Food[] = DEFAULT_FOOD_ROWS.map(([id, name, unit, k, p, c, f, state = '', fiber = null, sugar = null, source = '']) =>
  ({ id, name, unit, k, p, c, f, fiber, sugar, state, source, active: true }));

// Rutina inicial: se copia a la hoja Rutina al crearla y luego se edita allí.
export const DEFAULT_ROUTINE_ROWS: [string, string, string, number, string, string, number, number, number, string, string, string][] = [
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
export const DEFAULT_ROUTINE: RoutineItem[] = DEFAULT_ROUTINE_ROWS.map(([id, session, day, order, name, muscle, sets, repsMin, repsMax, rirTarget, warmup, notes]) =>
  ({ id, session, day, order, name, muscle, sets, repsMin, repsMax, rirTarget, warmup, notes, active: true }));
