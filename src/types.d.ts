// Tipos compartidos para el chequeo con `npm run typecheck` (los .js siguen siendo scripts clásicos).

type Unit = 'g' | 'ml' | 'unidad' | string;
type FoodState = 'crudo' | 'cocido' | '' | null | undefined;
type Nutrient = number | null | undefined;
type MacroId = 'k' | 'p' | 'c' | 'f';
type NutrientId = MacroId | 'fiber' | 'sugar';
/** Valores tal como llegan (pueden venir como texto desde la hoja). */
type NutrientValues = Partial<Record<NutrientId, unknown>>;
type Nutrients = Record<NutrientId, number | null>;
type Totals = Record<NutrientId, number> & { count: number; missing: Record<NutrientId, number> };
type Factors = { p: number; c: number; f: number };
type SourceNote = { source?: string; factors?: Factors; note: string; suspicious?: boolean };
type EnergyModel = { id: string; label: string; kcal: number };

interface Food {
  id: string; name: string; unit: Unit;
  k: Nutrient; p: Nutrient; c: Nutrient; f: Nutrient;
  fiber?: Nutrient; sugar?: Nutrient;
  source?: string; state?: FoodState; active?: boolean; updatedAt?: string;
}

interface Entry {
  id: string; date: string; meal: string; foodId: string; food: string;
  amount: number; unit: Unit;
  k: Nutrient; p: Nutrient; c: Nutrient; f: Nutrient;
  fiber?: Nutrient; sugar?: Nutrient; state?: FoodState;
  notes?: string; createdAt?: string; updatedAt?: string; deleted?: boolean;
}

interface WeightLog {
  date: string; weight: number; waist?: number | null; bodyFat?: number | null;
  note?: string; updatedAt?: string; deleted?: boolean;
}

interface RoutineItem {
  id: string; session: string; day: string; order: number; name: string; muscle: string;
  sets: number; repsMin: number; repsMax: number; rirTarget: number | string;
  warmup?: string; notes?: string; active?: boolean; updatedAt?: string;
  reducedBy?: number;
  planText?: string;
}

interface SetLog {
  id: string; date: string; session: string; exerciseId: string; exercise: string;
  setNo: number; weight: number | null; reps: number | null; rir?: number | null;
  notes?: string; createdAt?: string; updatedAt?: string; deleted?: boolean;
}

interface CardioLog {
  id: string; date: string; activity: string; minutes: number | null; kcal: number;
  notes?: string; createdAt?: string; updatedAt?: string; deleted?: boolean;
}

interface Db {
  entries: Entry[]; foods: Food[]; weights: WeightLog[]; routine: RoutineItem[]; sets: SetLog[]; cardio: CardioLog[];
  config: Record<string, number | string>;
}

/** Fila cruda leída de una hoja (columnas por nombre de campo). */
type Row = Record<string, any>;

interface Account { email: string; name?: string; spreadsheetId?: string | null }

/** Alimento de la Tabla Peruana (data/tabla-peruana.json). */
interface CatalogFood {
  code: string; id: string; name: string; group: string; unit: 'g'; source: string; search: string;
  k: Nutrient; p: Nutrient; c: Nutrient; f: Nutrient; fiber: Nutrient;
}

/** Resultado de /api/tienda (búsqueda por nombre en supermercados). */
interface StoreResult {
  name: string; brand?: string; store: string; ean?: string; quantity?: string; url?: string;
  price?: number; listPrice?: number; unit?: 'g' | 'ml'; per100?: Partial<Record<NutrientId, number | null>>;
}

/** Ítem de la lista de compras (solo local). */
interface ShopItem { id: string; name: string; store: string; price?: number; deal: boolean; url?: string; done: boolean }

/** Evento de instalación de la PWA (Chrome/Edge); no está en la lib DOM. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// $() devuelve elementos de distintos tipos según el id; la intersección cubre los que usa la app.
// Las firmas de búsqueda van primero para que closest()/querySelector() sigan devolviendo AppElement.
// Los manejadores reciben DomEvent (target = AppElement); se sustituyen las firmas de la lib para que
// `--strict` (strictFunctionTypes) acepte handlers anotados con DomEvent<...>.
type AppEventHandlers = {
  onclick: ((e: DomEvent<PointerEvent>) => any) | null;
  oninput: ((e: DomEvent<InputEvent>) => any) | null;
  onkeydown: ((e: DomEvent<KeyboardEvent>) => any) | null;
  onchange: ((e: DomEvent) => any) | null;
};
type AppElement = {
  closest(selectors: string): AppElement | null;
  querySelector(selectors: string): AppElement | null;
  querySelectorAll(selectors: string): NodeListOf<AppElement>;
  addEventListener<E extends Event = Event>(type: string, listener: (e: DomEvent<E>) => any, options?: boolean | AddEventListenerOptions): void;
} & AppEventHandlers & NoHandlers<HTMLElement> & NoHandlers<HTMLInputElement> & NoHandlers<Omit<HTMLSelectElement, "type">> &
  NoHandlers<Omit<HTMLButtonElement, "type">> & NoHandlers<HTMLFormElement> & NoHandlers<HTMLDialogElement> & NoHandlers<HTMLDetailsElement> &
  NoHandlers<HTMLVideoElement> & NoHandlers<HTMLAnchorElement> & NoHandlers<HTMLTableSectionElement>;
type NoHandlers<T> = Omit<T, keyof AppEventHandlers>;

// Eventos delegados: el target siempre es un elemento de la app.
type DomEvent<E extends Event = Event> = E & { target: AppElement; currentTarget: AppElement };

declare const google: any;
declare const ZXing: any;
declare const BarcodeDetector: any;

interface Window {
  FITTRACKER_CONFIG: { googleClientId: string; [key: string]: unknown };
  google?: any;
  ZXing?: any;
  BarcodeDetector?: any;
}
interface Navigator { standalone?: boolean }

// Los selectores de la app siempre apuntan a elementos HTML propios.
interface Document {
  querySelector(selectors: string): AppElement | null;
  querySelectorAll(selectors: string): NodeListOf<AppElement>;
}
