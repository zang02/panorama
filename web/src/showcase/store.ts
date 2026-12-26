/* Общее состояние витрины. Сцена R3F живёт в отдельном рендерере и не видит React-контекст,
   поэтому данные ЖК, результаты фильтров и выбор объекта лежат в zustand. */
import { create } from 'zustand';
import type { Building, Complex, EnvCatalog, EnvObject, Unit } from '../api/client';
import { DEFAULT_FILTERS, type Filters } from '../lib/filters';
import { orientUnits } from '../lib/market';
import { detectRotUnits, type Vec3 } from '../lib/layout';
import { lastInputIsTouch } from '../lib/input';
import { todayStr, type SunClass } from '../lib/sun';
import { isCoarseDevice } from '../lib/quality';

export type Mode = 'scene' | 'sun' | 'photo' | 'floor' | 'parking';
/** Режимы, где видна 3D-сцена района (3D и «Солнце»). */
export const isSceneMode = (m: Mode) => m === 'scene' || m === 'sun';
export type ColorMode = 'status' | 'plain';
export type CityStyle = 'matte' | 'kenney';

export interface ModelEntry {
  file: string;
  kind: string;
  w: number;
  d: number;
  h: number;
}
export interface ModelCatalog {
  set: string;
  scale: number;
  envDefaults: Record<string, string[]>;
  context: { near: string[]; towers: string[]; far: string[] };
  models: Record<string, ModelEntry>;
}

export interface CameraCommand {
  id: number;
  pos: Vec3;
  target: Vec3;
}

interface State {
  complexId: string | null;
  complex: Complex | null;
  buildings: Building[];
  env: EnvObject[];
  units: Unit[];
  unitById: Map<string, Unit>;
  /** Объекты, подходящие под фильтры; в 3D остальные приглушаются. */
  matchIds: Set<string>;
  catalogs: Record<string, ModelCatalog>;
  /** GET /env-catalog: габариты и признак infra объектов района. */
  envCatalog: EnvCatalog | null;
  /** Объект района, к которому перелетела камера (подпись над ним выделена). */
  focusEnvId: string | null;
  /** v1.7: буква очереди по id корпуса (для фильтра «Очередь»). */
  phaseByBuilding: Map<string, string | null>;
  /** Соседние ЖК района (GET /complexes/{id} без квартир): рисуются контекстом. */
  neighbors: Complex[];
  /** Режим «Паркинг»: выбранный паркинг (id корпуса); null — первый. */
  parkingBuildingId: string | null;

  filters: Filters;
  hoverId: string | null;
  /** Координаты курсора (px), если наведение пришло из 3D или фото; из списка — null. */
  hoverPos: { x: number; y: number } | null;
  selectedId: string | null;
  /** Касание: объект, у которого показан план (второе касание открывает карточку). */
  previewId: string | null;

  mode: Mode;
  colorMode: ColorMode;
  cityStyle: CityStyle;
  autoRotate: boolean;
  /** v1.13: движение у ЖК: on — машины и люди движутся, still — стоят (телефон, «меньше движения»), off — скрыто. Полосы проходимости у коммерции. */
  traffic: 'on' | 'still' | 'off';
  footfall: boolean;
  /** Готовые модели Kenney вместо процедурных для зданий района (shop/house/school/hospital). */
  envModels: boolean;
  floorBuildingId: string | null;
  floorN: number;

  /** Режим «Паркинг»: показываемый уровень и раздвижка уровней. */
  parkingLevel: 'all' | number;
  parkingExplode: boolean;
  /** Сколько стрелок полос движения нарисовано на уровне (заполняет 3D-сцена; для проверок и отладки). */
  laneArrows: Record<number, number>;
  /** Окно плана паркинга: уровень и выбранное место. */
  parkingPlan: { level: number; spotId: string | null } | null;

  /** v1.8: режим «Солнце» — дата (YYYY-MM-DD), минуты от местной полуночи, проигрывание дня; dateSet — дата выбрана человеком (иначе фильтр «Солнце» берёт 21 марта). */
  sun: { date: string; minutes: number | null; playing: boolean; dateSet: boolean };
  /** Класс инсоляции квартир активного ЖК на дату sun.date (null — не посчитано) и часы прямого солнца. */
  sunClass: Map<string, SunClass> | null;
  sunHours: Map<string, number> | null;
  /** Ключ расчёта (ЖК|дата) и доля готовности 0…1 (null — расчёт не идёт). */
  sunKey: string | null;
  sunProgress: number | null;
  /** Компас: угол стрелки «С» на экране, ° по часовой от «вверх» (обновляет CameraRig). */
  compassDeg: number;

  camera: CameraCommand | null;
  viewAz: number;
  /** Этап 16: «Вид из окна» — id помещения, из окон которого смотрит камера сцены. */
  windowView: string | null;
  /** Этап 17: открыта карта города; unit — помещение, для которого её открыли (null — весь ЖК). */
  cityMap: { unit: string | null } | null;
  /** Занятые панелями поля экрана (px): сцена центрируется в свободной области. */
  insets: { left: number; right: number; bottom: number };

  setEnvCatalog: (c: EnvCatalog | null) => void;
  focusEnv: (id: string | null) => void;
  setComplexId: (id: string) => void;
  setNeighbors: (n: Complex[]) => void;
  setParkingBuilding: (id: string | null) => void;
  setData: (d: { complex: Complex | null; units: Unit[]; catalogs: Record<string, ModelCatalog> }) => void;
  setMatchIds: (ids: Set<string>) => void;
  setFilters: (patch: Partial<Filters>) => void;
  resetFilters: () => void;
  setHover: (id: string | null, pos?: { x: number; y: number } | null) => void;
  select: (id: string | null) => void;
  /** Нажатие на объект в 3D, на этаже или кадре: мышь — сразу выбор; палец — первое касание показывает план, второе выбирает. Возвращает true, если объект выбран. */
  tapUnit: (id: string) => boolean;
  clearPreview: () => void;
  setWindowView: (id: string | null) => void;
  openMap: (req: { unit: string | null } | null) => void;
  set: (patch: Partial<Pick<State, 'mode' | 'colorMode' | 'cityStyle' | 'autoRotate' | 'traffic' | 'footfall' | 'envModels' | 'floorBuildingId' | 'floorN' | 'viewAz' | 'parkingLevel' | 'parkingExplode'>>) => void;
  flyTo: (pos: Vec3, target: Vec3) => void;
  setInsets: (left: number, right: number, bottom?: number) => void;
  openParkingPlan: (level: number, spotId?: string | null) => void;
  closeParkingPlan: () => void;
  setLaneArrows: (level: number, n: number) => void;
  setSun: (patch: Partial<State['sun']>) => void;
  setSunResult: (r: { key: string | null; hours: Map<string, number> | null; classes: Map<string, SunClass> | null; progress: number | null }) => void;
}

let camId = 0;

export const useShowcase = create<State>((set) => ({
  complexId: null,
  complex: null,
  buildings: [],
  env: [],
  units: [],
  unitById: new Map(),
  matchIds: new Set(),
  catalogs: {},
  envCatalog: null,
  focusEnvId: null,
  phaseByBuilding: new Map(),
  neighbors: [],
  parkingBuildingId: null,
  filters: DEFAULT_FILTERS,
  hoverId: null,
  hoverPos: null,
  selectedId: null,
  previewId: null,
  mode: 'scene',
  colorMode: 'status',
  cityStyle: 'matte',
  autoRotate: false,
  traffic: typeof window !== 'undefined' && (isCoarseDevice() || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) ? 'still' : 'on',
  footfall: false,
  envModels: true,
  floorBuildingId: null,
  floorN: 2,
  parkingLevel: 'all',
  parkingExplode: false,
  laneArrows: {},
  parkingPlan: null,
  sun: { date: todayStr(), minutes: null, playing: false, dateSet: false },
  sunClass: null,
  sunHours: null,
  sunKey: null,
  sunProgress: null,
  compassDeg: 0,
  camera: null,
  viewAz: 35,
  windowView: null,
  cityMap: null,
  insets: { left: 0, right: 0, bottom: 0 },

  setComplexId: (id) => set((s) => ({ complexId: id, ...(s.complexId && s.complexId !== id ? { filters: DEFAULT_FILTERS, mode: 'scene' as Mode } : {}), selectedId: null, windowView: null, cityMap: null, previewId: null, hoverId: null, hoverPos: null, floorBuildingId: null, floorN: 2, focusEnvId: null, parkingPlan: null, parkingBuildingId: null, parkingLevel: 'all', parkingExplode: false, autoRotate: false, camera: null, viewAz: 35, neighbors: [], sunClass: null, sunHours: null, sunKey: null, sunProgress: null, sun: { ...s.sun, playing: false } })),
  setData: ({ complex, units, catalogs }) => {
    detectRotUnits(complex?.buildings ?? []);
    orientUnits(units, complex);
    set({
      complex,
      buildings: complex?.buildings ?? [],
      env: complex?.env ?? [],
      units,
      unitById: new Map(units.map((u) => [u.id, u])),
      phaseByBuilding: new Map((complex?.buildings ?? []).map((b) => [b.id, b.phase ?? null])),
      catalogs,
    });
  },
  setNeighbors: (neighbors) => set({ neighbors }),
  setParkingBuilding: (parkingBuildingId) => set({ parkingBuildingId, parkingPlan: null }),
  setEnvCatalog: (envCatalog) => set({ envCatalog }),
  focusEnv: (focusEnvId) => set({ focusEnvId }),
  setMatchIds: (matchIds) => set({ matchIds }),
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  resetFilters: () => set({ filters: DEFAULT_FILTERS }),
  setHover: (hoverId, hoverPos = null) =>
    set((s) => (s.hoverId === hoverId && (hoverPos === null || (s.hoverPos?.x === hoverPos.x && s.hoverPos?.y === hoverPos.y)) ? s : { hoverId, hoverPos })),
  select: (selectedId) => set({ selectedId, previewId: null }),
  tapUnit: (id) => {
    if (!lastInputIsTouch()) {
      set({ selectedId: id, previewId: null });
      return true;
    }
    if (useShowcase.getState().previewId === id) {
      set({ selectedId: id, previewId: null });
      return true;
    }
    set({ previewId: id, hoverId: id, hoverPos: null });
    return false;
  },
  clearPreview: () => set((s) => (s.previewId ? { previewId: null, hoverId: null, hoverPos: null } : s)),
  setWindowView: (windowView) => set((s) => ({ windowView, hoverId: null, hoverPos: null, ...(windowView && !isSceneMode(s.mode) ? { mode: 'scene' as Mode } : {}) })),
  openMap: (cityMap) => set({ cityMap, hoverId: null, hoverPos: null }),
  set: (patch) => set(patch),
  flyTo: (pos, target) => set({ camera: { id: ++camId, pos, target } }),
  openParkingPlan: (level, spotId = null) => set({ parkingPlan: { level, spotId } }),
  closeParkingPlan: () => set({ parkingPlan: null }),
  setSun: (patch) => set((s) => ({ sun: { ...s.sun, ...patch } })),
  setSunResult: ({ key, hours, classes, progress }) => set({ sunKey: key, sunHours: hours, sunClass: classes, sunProgress: progress }),
  setLaneArrows: (level, n) => set((s) => (s.laneArrows[level] === n ? s : { laneArrows: { ...s.laneArrows, [level]: n } })),
  setInsets: (left, right, bottom = 0) => set((s) => (s.insets.left === left && s.insets.right === right && s.insets.bottom === bottom ? s : { insets: { left, right, bottom } })),
}));

// Хук для e2e и отладки витрины (только чтение состояния из консоли и тестов)
(window as unknown as Record<string, unknown>).__showcase = useShowcase;
