/* Общее состояние витрины. Сцена R3F живёт в отдельном рендерере и не видит React-контекст,
   поэтому данные ЖК, результаты фильтров и выбор объекта лежат в zustand. */
import { create } from 'zustand';
import type { Building, Complex, EnvObject, Unit } from '../api/client';
import { DEFAULT_FILTERS, type Filters } from '../lib/filters';
import { detectRotUnits, type Vec3 } from '../lib/layout';

export type Mode = 'scene' | 'photo' | 'floor';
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

  filters: Filters;
  hoverId: string | null;
  /** Координаты курсора (px), если наведение пришло из 3D или фото; из списка — null. */
  hoverPos: { x: number; y: number } | null;
  selectedId: string | null;

  mode: Mode;
  colorMode: ColorMode;
  cityStyle: CityStyle;
  autoRotate: boolean;
  /** Готовые модели Kenney вместо процедурных для зданий района (shop/house/school/hospital). */
  envModels: boolean;
  floorBuildingId: string | null;
  floorN: number;

  camera: CameraCommand | null;
  viewAz: number;
  /** Занятые панелями поля экрана (px): сцена центрируется в свободной области. */
  insets: { left: number; right: number };

  setComplexId: (id: string) => void;
  setData: (d: { complex: Complex | null; units: Unit[]; catalogs: Record<string, ModelCatalog> }) => void;
  setMatchIds: (ids: Set<string>) => void;
  setFilters: (patch: Partial<Filters>) => void;
  resetFilters: () => void;
  setHover: (id: string | null, pos?: { x: number; y: number } | null) => void;
  select: (id: string | null) => void;
  set: (patch: Partial<Pick<State, 'mode' | 'colorMode' | 'cityStyle' | 'autoRotate' | 'envModels' | 'floorBuildingId' | 'floorN' | 'viewAz'>>) => void;
  flyTo: (pos: Vec3, target: Vec3) => void;
  setInsets: (left: number, right: number) => void;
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
  filters: DEFAULT_FILTERS,
  hoverId: null,
  hoverPos: null,
  selectedId: null,
  mode: 'scene',
  colorMode: 'status',
  cityStyle: 'matte',
  autoRotate: false,
  envModels: true,
  floorBuildingId: null,
  floorN: 2,
  camera: null,
  viewAz: 35,
  insets: { left: 0, right: 0 },

  setComplexId: (id) => set({ complexId: id, selectedId: null, hoverId: null, floorBuildingId: null, camera: null, viewAz: 35 }),
  setData: ({ complex, units, catalogs }) => {
    detectRotUnits(complex?.buildings ?? []);
    set({
      complex,
      buildings: complex?.buildings ?? [],
      env: complex?.env ?? [],
      units,
      unitById: new Map(units.map((u) => [u.id, u])),
      catalogs,
    });
  },
  setMatchIds: (matchIds) => set({ matchIds }),
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  resetFilters: () => set({ filters: DEFAULT_FILTERS }),
  setHover: (hoverId, hoverPos = null) =>
    set((s) => (s.hoverId === hoverId && (hoverPos === null || (s.hoverPos?.x === hoverPos.x && s.hoverPos?.y === hoverPos.y)) ? s : { hoverId, hoverPos })),
  select: (selectedId) => set({ selectedId }),
  set: (patch) => set(patch),
  flyTo: (pos, target) => set({ camera: { id: ++camId, pos, target } }),
  setInsets: (left, right) => set((s) => (s.insets.left === left && s.insets.right === right ? s : { insets: { left, right } })),
}));

// Отладка в dev-режиме: состояние доступно из консоли и скриптов скриншотов
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__showcase = useShowcase;
