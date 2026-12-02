// Tipos compartidos para el chequeo con `npm run typecheck` (los .js siguen siendo scripts clásicos).

type Unit = 'g' | 'unidad' | string;
type FoodState = 'crudo' | 'cocido' | '' | null | undefined;
type Nutrient = number | null | undefined;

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
}

interface SetLog {
  id: string; date: string; session: string; exerciseId: string; exercise: string;
  setNo: number; weight: number | null; reps: number | null; rir?: number | null;
  notes?: string; createdAt?: string; updatedAt?: string; deleted?: boolean;
}

interface Db {
  entries: Entry[]; foods: Food[]; weights: WeightLog[]; routine: RoutineItem[]; sets: SetLog[];
  config: Record<string, number>;
}

interface Account { email: string; name?: string; spreadsheetId?: string }

// $() devuelve elementos de distintos tipos según el id; la intersección cubre los que usa la app.
// Las firmas de búsqueda van primero para que closest()/querySelector() sigan devolviendo AppElement.
type AppElement = {
  closest(selectors: string): AppElement | null;
  querySelector(selectors: string): AppElement | null;
  querySelectorAll(selectors: string): NodeListOf<AppElement>;
} & HTMLElement & HTMLInputElement & Omit<HTMLSelectElement, "type"> & Omit<HTMLButtonElement, "type"> & HTMLFormElement &
  HTMLDialogElement & HTMLDetailsElement & HTMLVideoElement & HTMLAnchorElement & HTMLTableSectionElement;

// Eventos delegados: el target siempre es un elemento de la app.
type DomEvent<E extends Event = Event> = E & { target: AppElement; currentTarget: AppElement };

declare const Nutrition: typeof import('./nutrition.js');
declare const google: any;
declare const ZXing: any;
declare const BarcodeDetector: any;

interface Window {
  FITTRACKER_CONFIG: { googleClientId: string; [key: string]: unknown };
  Nutrition: typeof Nutrition;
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
