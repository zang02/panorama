/* Витрина выбора квартиры: 3D-сцена, фильтры и список, карточка объекта, вид этажа, фото-режим. */
import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Box, Building2, MapPinned, SlidersHorizontal } from 'lucide-react';
import clsx from 'clsx';
import type { Unit } from '../api/client';
import { matchUnit } from '../lib/filters';
import { unitLabel } from '../lib/numbering';
import { fetchCatalog, useAllUnits, useComplex, useComplexes, useEnvCatalog, useNeighbors } from './data';
import { InfraPanel } from './ui/Infra';
import { focusOn } from './scene/views';
import { isSceneMode, useShowcase, type ModelCatalog } from './store';
import { Compass } from './ui/Compass';
import { SunPanel, useSunPlayer } from './ui/SunPanel';
import { useSunInsolation } from './sunCompute';
import { ComplexPicker } from './ui/ComplexPicker';
import { Filters } from './ui/Filters';
import { FloorView } from './ui/FloorView';
import { ParkingControls } from './ui/ParkingOverlay';
import { ParkingPlanWindow } from './ui/ParkingPlan';
import { findParking, isParkingCategory, isParkingUnit } from '../lib/parking';
import { CameraNav, HoverCard, FootLegend, Legend, SettingsMenu } from './ui/Overlays';
import { PhotoView, usePhotoSource } from './ui/PhotoView';
import { Results, useResults } from './ui/Results';
import { Sheet, type SheetState } from './ui/Sheet';
import { UnitCard } from './ui/UnitCard';
import { useIsMobile, useIsTouch } from './ui/common';
import { CardScreen, FilterSheet, MODES, TabBar, TapPreview } from './ui/Mobile';
import { hideSplash } from '../lib/native';

const Scene3D = lazy(() => import('./scene/Scene3D'));
const CityMapHost = lazy(() => import('./ui/CityMapHost'));

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="grid h-full place-items-center p-8 text-center text-slate-300" role="alert">
        <div>
          <Box className="mx-auto mb-3 size-10 text-slate-500" />
          <p className="font-bold text-white">3D-сцена недоступна</p>
          <p className="mt-1 text-sm text-slate-400">Браузер не смог запустить WebGL. Список, план этажа и карточки работают как обычно.</p>
        </div>
      </div>
    );
  }
}

function ModeSwitch({ compact }: { compact?: boolean }) {
  const mode = useShowcase((s) => s.mode);
  const set = useShowcase((s) => s.set);
  const hasParking = useShowcase((s) => !!findParking(s.buildings));
  const freeSpots = useShowcase((s) => s.units.reduce((n, u) => n + (u.category === 'parking' && u.status === 'free' ? 1 : 0), 0));
  return (
    <div className="glass flex gap-0.5 rounded-2xl p-1 shadow-xl" role="tablist" aria-label="Режим просмотра" data-testid="mode-switch">
      {MODES.filter((m) => m.id !== 'parking' || hasParking).map((m) => (
        <button
          key={m.id}
          role="tab"
          aria-selected={mode === m.id}
          data-testid={`mode-${m.id}`}
          onClick={() => set({ mode: m.id })}
          className={clsx(
            'inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-bold transition-colors',
            mode === m.id ? 'bg-indigo-500 text-white shadow' : 'text-slate-300 hover:text-white',
          )}
        >
          <m.icon className="size-4" />
          {!compact && m.label}
          {compact && <span className="sr-only">{m.label}</span>}
          {m.id === 'parking' && <span data-testid="parking-free-badge" className={clsx('rounded-full px-1.5 text-[11px] font-extrabold tabular-nums', mode === m.id ? 'bg-white/25' : 'bg-emerald-500/25 text-emerald-300')}>{freeSpots}</span>}
        </button>
      ))}
    </div>
  );
}

function Browse({ onPick }: { onPick: (u: Unit) => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Results onPick={onPick} hideCount />
    </div>
  );
}

/** Карта города с ориентирами: открывается поверх любого режима. */
function MapButton() {
  const openMap = useShowcase((s) => s.openMap);
  return (
    <button type="button" onClick={() => openMap({ unit: null })} data-testid="open-map" className="glass inline-flex min-h-12 items-center gap-1.5 rounded-2xl px-4 text-[13px] font-bold text-slate-200 shadow-xl hover:text-white">
      <MapPinned className="size-4" />Карта
    </button>
  );
}

export default function ShowcasePage() {
  const isMobile = useIsMobile();
  const [params] = useSearchParams();
  const dev = params.get('photo') === 'dev';
  const complexes = useComplexes();
  const complexId = useShowcase((s) => s.complexId);
  const setComplexId = useShowcase((s) => s.setComplexId);
  const complexQ = useComplex(complexId);
  const unitsQ = useAllUnits(complexId);
  const filters = useShowcase((s) => s.filters);
  const mode = useShowcase((s) => s.mode);
  const selectedId = useShowcase((s) => s.selectedId);
  const selected = useShowcase((s) => (selectedId ? s.unitById.get(selectedId) : undefined));
  const select = useShowcase((s) => s.select);
  const set = useShowcase((s) => s.set);
  const flyTo = useShowcase((s) => s.flyTo);
  const results = useResults();
  const neighborsQ = useNeighbors(complexId);
  const isTouch = useIsTouch();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetState>('peek');
  const [sheetH, setSheetH] = useState(136);
  /** Мобильная карточка на весь экран; «Показать в 3D» прячет её, не снимая выбор. */
  const [cardHidden, setCardHidden] = useState(false);
  const photo = usePhotoSource(complexId, complexQ.data?.geometryHash, dev);

  // выбор ЖК: из адреса или первый в списке
  useEffect(() => {
    if (complexId || !complexes.data?.length) return;
    const want = params.get('complex');
    setComplexId(complexes.data.find((c) => c.id === want)?.id ?? complexes.data[0].id);
  }, [complexes.data, complexId, params, setComplexId]);

  useEffect(() => {
    if (dev) set({ mode: 'photo' });
  }, [dev, set]);

  // каталоги моделей всех наборов, упомянутых в объектах района
  const sets = useMemo(() => {
    const s = new Set(['kenney-city-commercial']);
    for (const e of complexQ.data?.env ?? []) if (e.model) s.add(e.model.split('/')[0]);
    for (const b of complexQ.data?.buildings ?? []) if (b.model && b.model.includes('/')) s.add(b.model.split('/')[0]);
    for (const n of neighborsQ.data ?? []) for (const e of n.env) if (e.model) s.add(e.model.split('/')[0]);
    return [...s].sort();
  }, [complexQ.data, neighborsQ.data]);
  const catalogsQ = useQuery({
    queryKey: ['catalogs', sets.join(',')],
    staleTime: Infinity,
    queryFn: async () => {
      const out: Record<string, ModelCatalog> = {};
      for (const name of sets) {
        const c = await fetchCatalog(name);
        if (c) out[name] = c;
      }
      return out;
    },
  });

  useEffect(() => {
    useShowcase.getState().setNeighbors(neighborsQ.data ?? []);
  }, [neighborsQ.data]);

  const envCat = useEnvCatalog();
  useEffect(() => {
    useShowcase.getState().setEnvCatalog(envCat.data ?? null);
  }, [envCat.data]);

  const ready = !!complexQ.data && !!unitsQ.data && complexQ.data.id === complexId;
  useEffect(() => {
    if (ready) useShowcase.getState().setData({ complex: complexQ.data!, units: unitsQ.data!, catalogs: catalogsQ.data ?? {} });
  }, [ready, complexQ.data, unitsQ.data, catalogsQ.data]);

  // оболочка Capacitor: заставка снимается, когда данные ЖК загружены
  useEffect(() => {
    if (ready) hideSplash();
  }, [ready]);

  // ссылка из «Поделиться»: ?unit=<id> открывает карточку объекта
  const deepLinked = useRef(false);
  useEffect(() => {
    const id = params.get('unit');
    if (!ready || deepLinked.current || !id) return;
    deepLinked.current = true;
    if (useShowcase.getState().unitById.has(id)) select(id);
  }, [ready, params, select]);

  // результаты фильтров: единый набор для списка, 3D, плана этажа и кадров
  const units = useShowcase((s) => s.units);
  const phaseByBuilding = useShowcase((s) => s.phaseByBuilding);
  const parkingBuildingId = useShowcase((s) => s.parkingBuildingId);
  const sunClass = useShowcase((s) => s.sunClass);
  useSunPlayer();
  const nbrStore = useShowcase((s) => s.neighbors.length);
  useSunInsolation(ready && (neighborsQ.isError || (neighborsQ.isSuccess && nbrStore === neighborsQ.data.length)));
  useEffect(() => {
    // режим «Паркинг»: в списке и на плане — места и кладовые выбранного паркинга
    const only = mode === 'parking' && isParkingCategory(filters.category) ? findParking(useShowcase.getState().buildings, parkingBuildingId)?.building.id : null;
    useShowcase.getState().setMatchIds(new Set(units.filter((u) => matchUnit(u, filters, phaseByBuilding, sunClass) && (!only || u.buildingId === only)).map((u) => u.id)));
  }, [units, filters, phaseByBuilding, mode, parkingBuildingId, sunClass]);

  // режим «Паркинг»: фильтры переключаются на места, камера уходит в наклонный вид на контур
  const savedFilters = useRef<typeof filters | null>(null);
  // смена ЖК сбрасывает сохранённые фильтры режима «Паркинг» (сам стор уже вернул фильтры по умолчанию и режим «Сцена»)
  useEffect(() => {
    savedFilters.current = null;
  }, [complexId]);
  useEffect(() => {
    const st = useShowcase.getState();
    if (mode === 'parking') {
      const site = findParking(st.buildings, st.parkingBuildingId);
      if (!site) return;
      if (!savedFilters.current) savedFilters.current = st.filters;
      const sel = st.selectedId ? st.unitById.get(st.selectedId) : undefined;
      st.setFilters({ category: isParkingCategory(st.filters.category) ? st.filters.category : sel?.category === 'storage' ? 'storage' : 'parking', status: 'all' });
      const b = site.building;
      const R = Math.max(site.geo.width, site.geo.depth);
      st.flyTo([b.x + R * 0.45, R * 1.3, b.z + R * 1.2], [b.x + 10, -4, b.z]);
    } else if (savedFilters.current) {
      st.setFilters(savedFilters.current);
      savedFilters.current = null;
      st.closeParkingPlan();
    }
  }, [mode, ready, parkingBuildingId]);

  // выбор категории «Паркинг» сам включает режим; смена категории возвращает обычный вид, если режим включился автоматически
  const autoParking = useRef(false);
  const category = filters.category;
  useEffect(() => {
    const st = useShowcase.getState();
    if (isParkingCategory(category) && st.mode !== 'parking' && findParking(st.buildings)) {
      autoParking.current = true;
      st.set({ mode: 'parking' });
    } else if (!isParkingCategory(category) && st.mode === 'parking' && autoParking.current) {
      autoParking.current = false;
      savedFilters.current = null;
      st.closeParkingPlan();
      st.set({ mode: 'scene' });
    }
  }, [category, ready]);
  useEffect(() => {
    if (mode !== 'parking') autoParking.current = false;
  }, [mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && select(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [select]);

  const locate = useCallback((u: Unit) => {
    const st = useShowcase.getState();
    const b = st.buildings.find((x) => x.id === u.buildingId);
    if (!b) return;
    if (isParkingUnit(u) && findParking(st.buildings)) {
      if (st.parkingBuildingId !== u.buildingId) st.setParkingBuilding(u.buildingId);
      if (st.mode !== 'parking') set({ mode: 'parking' });
      st.openParkingPlan(u.floor, u.id);
    } else if (isSceneMode(st.mode)) {
      const v = focusOn(b, u);
      flyTo(v.pos, v.target);
    } else if (st.mode === 'floor') set({ floorBuildingId: b.id, floorN: u.floor });
  }, [flyTo, set]);

  const pick = useCallback((u: Unit) => {
    select(u.id);
    setCardHidden(false);
    // телефон: карточка открывается на весь экран, камера летит по кнопке «Показать в 3D»; на этаже переключаем план сразу
    if (!isMobile || (!isParkingUnit(u) && useShowcase.getState().mode === 'floor')) locate(u);
  }, [select, locate, isMobile]);
  useEffect(() => setCardHidden(false), [selectedId]);
  // режим меняется — незавершённый предпросмотр по касанию не нужен
  useEffect(() => useShowcase.getState().clearPreview(), [mode]);

  const loading = !ready;
  const card = selected ? <UnitCard unit={selected} onClose={() => select(null)} onLocate={() => locate(selected)} /> : null;
  const rightInset = !isMobile && card ? 'right-[432px]' : 'right-4';
  const setInsets = useShowcase((s) => s.setInsets);
  useEffect(() => {
    // телефон: сцена центрируется над свёрнутой шторкой и таб-панелью (по высоте, не зависящей от положения шторки)
    setInsets(isMobile ? 0 : 396, !isMobile && card ? 432 : 0, isMobile ? (isSceneMode(mode) ? 104 + 56 + 48 : 0) : 0);
  }, [isMobile, card, mode, setInsets]);

  // над шторкой и таб-панелью: CSS-калк с безопасной зоной (на iPhone с «подбородком» — --sab)
  const above = (extra: number) => `calc(var(--tab-h) + var(--sab) + ${sheetH + extra}px)`;
  const showCard = isMobile && selected && !cardHidden;

  const header = isMobile && (
    <div className="flex items-center justify-between gap-3 pb-1.5">
      <div className="min-w-0 text-sm font-bold text-white" data-testid="sheet-count">
        {selected ? unitLabel(selected) : <>Найдено: {results.length}</>}
        {!selected && <span className="font-medium text-slate-500"> из {units.length}</span>}
      </div>
      {selected ? (
        <div className="flex shrink-0 gap-1.5">
          <button type="button" onClick={() => setCardHidden(false)} className="h-11 rounded-xl bg-indigo-500 px-3.5 text-[13px] font-bold text-white" data-testid="sheet-open-card">Карточка</button>
          <button type="button" onClick={() => select(null)} className="h-11 rounded-xl px-3 text-[13px] font-semibold text-indigo-300" data-testid="sheet-deselect">К списку</button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setFiltersOpen(true)}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-[13px] font-semibold text-white"
          data-testid="filters-toggle"
        >
          <SlidersHorizontal className="size-4" />
          Фильтры
        </button>
      )}
    </div>
  );

  return (
    <div className={clsx('relative h-full overflow-hidden bg-ink-950 text-slate-100', isMobile && 'touch-ui')} data-testid="showcase" data-mode={mode} data-ready={loading ? '0' : '1'} data-layout={isMobile ? 'mobile' : 'desktop'}>
      <SceneBoundary>
        <Suspense fallback={<div className="absolute inset-0 bg-gradient-to-b from-sky-300 to-slate-200" />}>
          <Scene3D />
        </Suspense>
      </SceneBoundary>

      {/* Фото и этаж закрывают сцену */}
      {(mode === 'photo' || mode === 'floor') && (
        <div className={clsx('absolute inset-0 bg-ink-950', mode === 'floor' && 'bg-gradient-to-br from-ink-900 to-ink-950')} />
      )}
      {mode === 'photo' && (
        <PhotoView
          sourceUrl={photo.url}
          dev={dev}
          className={clsx('absolute', isMobile ? 'inset-x-2' : `bottom-2 left-[396px] top-16 ${rightInset}`)}
          style={isMobile ? { top: 'calc(var(--sat) + 60px)', bottom: above(4) } : undefined}
          key={photo.url ?? 'none'}
        />
      )}
      {mode === 'floor' && (
        <FloorView
          className={clsx('absolute', isMobile ? 'inset-x-3' : `bottom-4 left-[396px] top-16 ${rightInset}`)}
          style={isMobile ? { top: 'calc(var(--sat) + 64px)', bottom: above(8) } : undefined}
        />
      )}

      {/* верхняя панель: на десктопе — режимы, на телефоне режимы уходят в нижнюю таб-панель */}
      <div
        className={clsx('absolute z-20 flex items-center gap-2', isMobile ? 'justify-between' : `top-4 ${rightInset}`)}
        style={isMobile ? { top: 'calc(var(--sat) + 10px)', left: 'max(12px, var(--sal))', right: 'max(12px, var(--sar))' } : undefined}
      >
        {isMobile && <div className="glass flex min-h-11 min-w-0 max-w-[70%] items-center rounded-2xl px-3 shadow-xl"><ComplexPicker /></div>}
        {!isMobile && <ModeSwitch />}
        {!isMobile && <MapButton />}
        <SettingsMenu />
      </div>

      {!isMobile && (
        <aside className="glass absolute bottom-4 left-4 top-4 z-20 flex w-[372px] flex-col gap-3 rounded-3xl p-4 shadow-2xl" data-testid="left-panel">
          <header>
            <h1 className="text-[22px] font-extrabold leading-tight tracking-tight text-white">Выбор квартиры</h1>
            <div className="mt-1"><ComplexPicker /></div>
          </header>
          {/* фильтры прокручиваются сами, списку квартир всегда остаётся не меньше 40 % высоты панели */}
          <div className="-mr-2 min-h-0 shrink overflow-y-auto pr-2" data-testid="filters-scroll"><Filters /></div>
          <div className="flex min-h-[40%] flex-1 flex-col border-t border-white/10 pt-3">
            <Results onPick={pick} />
          </div>
        </aside>
      )}

      {!isMobile && card && (
        <aside className="glass absolute bottom-4 right-4 top-16 z-20 w-[408px] overflow-y-auto rounded-3xl p-5 shadow-2xl" data-testid="card-panel">
          {card}
        </aside>
      )}

      {!isMobile && isSceneMode(mode) && <InfraPanel className={clsx('absolute top-[72px] z-10', rightInset)} />}
      {isMobile && isSceneMode(mode) && (
        <InfraPanel
          defaultOpen={false}
          collapseOnPick
          compact
          className="absolute left-3 top-[calc(var(--sat)+68px)] z-10 !w-auto min-w-[170px] max-w-[min(290px,calc(100vw-24px))]"
        />
      )}
      {!isMobile && mode === 'parking' && <div className={clsx('absolute bottom-4 left-[396px] z-10', rightInset.replace('right-', 'right-'))}><ParkingControls /></div>}
      {isMobile && mode === 'parking' && <div className="absolute inset-x-2 z-10" style={{ bottom: above(10) }}><ParkingControls /></div>}

      {!isMobile && isSceneMode(mode) && (
        <div className={clsx('pointer-events-none absolute bottom-4 left-[396px] z-10 flex items-end justify-between gap-3', rightInset)}>
          {mode === 'sun' || card ? <div /> : <Legend className="pointer-events-auto" />}
          <CameraNav className="pointer-events-auto" />
          <div className="flex w-[180px] justify-end"><Compass className="pointer-events-auto" /></div>
        </div>
      )}
      {isSceneMode(mode) && <FootLegend className={clsx('absolute z-10', isMobile ? 'inset-x-3 top-[calc(var(--sat)+132px)]' : `${mode === 'sun' ? 'top-[72px]' : 'bottom-[88px]'} left-[396px]`)} />}
      {!isMobile && mode === 'sun' && <SunPanel className={clsx('absolute bottom-[88px] left-[396px] z-10 w-[440px]')} />}
      {!isMobile && mode === 'parking' && <div className={clsx('absolute bottom-4 z-10', rightInset)}><Compass /></div>}

      {isMobile && mode === 'scene' && (
        <div className="absolute inset-x-0 z-10 flex justify-center transition-[bottom] duration-300" style={{ bottom: above(10) }}>
          <CameraNav compact />
        </div>
      )}
      {isMobile && mode === 'sun' && <SunPanel compact className="absolute inset-x-2 z-10 transition-[bottom] duration-300" style={{ bottom: above(10) }} />}
      {isMobile && (mode === 'scene' || mode === 'sun' || mode === 'parking') && (
        <div className="absolute right-3 z-10" style={{ top: 'calc(var(--sat) + 64px)' }}><Compass size={60} /></div>
      )}

      {isMobile && (
        <>
          <Sheet state={sheet} onState={setSheet} onHeight={setSheetH} header={header}>
            <Browse onPick={pick} />
          </Sheet>
          <TabBar />
        </>
      )}

      {/* касание по квартире: план и цена, второе касание открывает карточку (без hover) */}
      {(isMobile || isTouch) && <TapPreview bottom={isMobile ? above(12) : '96px'} />}

      {showCard && selected && (
        <CardScreen unit={selected} onBack={() => select(null)}>
          <UnitCard unit={selected} onClose={() => select(null)} onLocate={() => { setCardHidden(true); locate(selected); }} />
        </CardScreen>
      )}
      {isMobile && <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} count={results.length} />}

      {!isMobile && <HoverCard />}
      <ParkingPlanWindow />
      <Suspense fallback={null}><CityMapHost /></Suspense>

      {loading && (
        <div className="absolute inset-0 z-50 grid place-items-center bg-ink-950/80 backdrop-blur-sm" role="status" data-testid="loading">
          <div className="flex items-center gap-3 px-6 text-center text-slate-300">
            <span className="size-3 shrink-0 animate-pulse rounded-full bg-indigo-500" />
            {complexes.isError ? 'Не удалось загрузить данные. Попробуйте обновить страницу.' : 'Загружаем жилой комплекс…'}
          </div>
        </div>
      )}
      <div className="sr-only" data-testid="building-icon"><Building2 /></div>
    </div>
  );
}
