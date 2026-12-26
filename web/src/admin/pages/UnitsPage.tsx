import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Check, Pencil, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type Building, type MortgageProgram, type Unit, type UnitInput } from '../../api/client';
import { CATEGORY, CATEGORY_ORDER, STATUS, STATUS_ORDER, type UnitStatus } from '../../lib/status';
import { formatArea } from '../../lib/format';
import { terraces, TERRACE_KINDS, type TerraceKind } from '../../lib/terraces';
import { unitLabel } from '../../lib/numbering';
import { Badge, Button, EmptyState, Input, NumberInput, Select, Spinner, StatusBadge, Table, TBody, Td, Th, THead, Tr, useToast } from '../../ui';
import { PageHeader, WithComplex } from '../PageHeader';
import { errorText, FINISH_SHORT, keys, mln, ok, useFinance, useInvalidateComplex, useMortgagePrograms } from '../api';
import { SPOT_LABEL } from '../parking';

type Filters = { buildingId: string; category: string; status: string; rooms: number[]; floorMin: number | null; floorMax: number | null; priceMin: number | null; priceMax: number | null; areaMin: number | null; areaMax: number | null; mortgage: string; no: string };
const EMPTY: Filters = { buildingId: '', category: '', status: '', rooms: [], floorMin: null, floorMax: null, priceMin: null, priceMax: null, areaMin: null, areaMax: null, mortgage: '', no: '' };
const ROOMS = [0, 1, 2, 3, 4];

function toQuery(f: Filters, limit: number, offset: number) {
  return {
    limit, offset,
    ...(f.buildingId && { buildingId: f.buildingId }),
    ...(f.category && { category: f.category as Unit['category'] }),
    ...(f.status && { status: f.status as UnitStatus }),
    ...(f.rooms.length && { rooms: f.rooms.join(',') }),
    ...(f.floorMin !== null && { floorMin: f.floorMin }), ...(f.floorMax !== null && { floorMax: f.floorMax }),
    ...(f.priceMin !== null && { priceMin: f.priceMin }), ...(f.priceMax !== null && { priceMax: f.priceMax }),
    ...(f.areaMin !== null && { areaMin: f.areaMin }), ...(f.areaMax !== null && { areaMax: f.areaMax }),
    ...(f.mortgage && { mortgage: f.mortgage }),
    ...(/^\d{1,6}$/.test(f.no.trim()) && { no: Number(f.no.trim()) }),
  };
}

const SIDE = { front: 'улица', back: 'двор', through: 'сквозная', start: 'торец', end: 'торец' } as const;

/** Фасад квартиры: двор / улица / сквозная и признак «угловая». */
function facadeLabel(u: Unit) {
  if (!u.side) return '—';
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span>{SIDE[u.side]}</span>
      {u.corner && <Badge tone="warn">угловая</Badge>}
      {u.terrace && <Badge tone="info"><span data-testid="unit-terrace">{terraces().SHORT[u.terrace.kind]}</span></Badge>}
    </span>
  );
}

/** Паркинг: уровень −n (floor хранится положительным), иначе номер этажа. */
const levelLabel = (u: Unit) => (u.category === 'parking' || u.category === 'storage' ? `−${Math.abs(u.floor)}` : u.floor);

/** Тип машино-места и ближайший лифт. */
function spotCell(u: Unit) {
  if (u.category === 'storage') {
    return (
      <span className="flex flex-wrap items-center gap-1">
        <Badge tone="info">кладовая</Badge>
        {u.nearLift && <span className="text-xs text-slate-400" data-testid="near-lift">лифт {u.nearLift.code}·{u.nearLift.section}, {u.nearLift.distance} м</span>}
      </span>
    );
  }
  if (!u.spotType) return <span className="text-slate-500">—</span>;
  return (
    <span className="flex flex-wrap items-center gap-1">
      <Badge tone={u.spotType === 'accessible' ? 'warn' : 'neutral'}>{SPOT_LABEL[u.spotType]}</Badge>
      {u.nearLift && <span className="text-xs text-slate-400" data-testid="near-lift">лифт {u.nearLift.code}·{u.nearLift.section}, {u.nearLift.distance} м</span>}
    </span>
  );
}

/** Цены квартиры по отделкам корпуса. */
function finishCell(u: Unit) {
  if (!u.finishPrices) return <span className="text-slate-500">—</span>;
  return (
    <ul className="space-y-0.5">
      {Object.entries(u.finishPrices).map(([k, v]) => <li key={k} className="whitespace-nowrap">{FINISH_SHORT[k] ?? k}: <b className="tabular-nums">{mln(v)}</b></li>)}
    </ul>
  );
}

export function UnitsPage() {
  return <WithComplex>{(c) => <Content complexId={c.id} buildings={c.buildings} />}</WithComplex>;
}

function Content({ complexId, buildings }: { complexId: string; buildings: Building[] }) {
  const toast = useToast();
  const invalidate = useInvalidateComplex();
  const programs = useMortgagePrograms().data ?? [];
  const quotas = useFinance().data?.quotas ?? [];
  const [f, setF] = useState<Filters>(EMPTY);
  const [limit, setLimit] = useState(50);
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [editId, setEditId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: [...keys.units(complexId), f, limit, offset],
    placeholderData: keepPreviousData,
    queryFn: async () => ok(await api.GET('/complexes/{complexId}/units', { params: { path: { complexId }, query: toQuery(f, limit, offset) } })),
  });
  const page = q.data;
  const bName = (id: string) => buildings.find((b) => b.id === id)?.code ?? '—';
  const pName = (id: string) => programs.find((p) => p.id === id)?.short ?? id;

  // Смена фильтров или ЖК — на первую страницу и без выделения
  useEffect(() => { setOffset(0); setPicked(new Set()); setEditId(null); }, [f, limit, complexId]);

  const setFilter = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((o) => ({ ...o, [k]: v }));
  const items = page?.items ?? [];
  const allPicked = items.length > 0 && items.every((u) => picked.has(u.id));

  /** Виды террас, которые подходят квартире: на первом этаже — сад, на последнем этаже секции — три верхних. */
  function terraceOptions(u: Unit): TerraceKind[] {
    const b = buildings.find((x) => x.id === u.buildingId);
    if (u.category !== 'apartment' || !b?.layout) return [];
    if (u.floor === 1) return ['garden'];
    return u.floor === (b.sectionFloors?.[(u.section ?? 1) - 1] ?? b.floors) ? TERRACE_KINDS.filter((k) => k !== 'garden') : [];
  }

  async function save(id: string, body: UnitInput, terrace?: TerraceKind | null) {
    try {
      const u = items.find((x) => x.id === id);
      const b = u && buildings.find((x) => x.id === u.buildingId);
      if (terrace !== undefined && u && b) {
        // терраса хранится в корпусе (Building.terraces): сервер пересчитает площадь и цену этой квартиры
        const key = u.number.slice(u.number.indexOf('-') + 1);
        const { id: _i, complexId: _c, geometry: _g, ...rest } = b;
        ok(await api.PUT('/buildings/{buildingId}', { params: { path: { buildingId: b.id } }, body: { ...rest, terraces: [...(b.terraces ?? []).filter((t) => t.unit !== key), ...(terrace ? [{ unit: key, kind: terrace }] : [])] } }));
        if (body.price === u.price) delete body.price;
        if (body.area === u.area) delete body.area;
      }
      ok(await api.PUT('/units/{unitId}', { params: { path: { unitId: id } }, body }));
      toast.show('Сохранено');
      setEditId(null);
      await invalidate(complexId);
    } catch (e) {
      toast.error(new Error(errorText(e)));
    }
  }

  /** Массовое изменение по выделенным: по 8 запросов параллельно. */
  async function bulk(make: (u: Unit) => UnitInput, label: string) {
    const targets = items.filter((u) => picked.has(u.id));
    let done = 0;
    try {
      for (let i = 0; i < targets.length; i += 8) {
        await Promise.all(targets.slice(i, i + 8).map(async (u) => { ok(await api.PUT('/units/{unitId}', { params: { path: { unitId: u.id } }, body: make(u) })); done++; }));
      }
      toast.show(`${label}: ${done} шт.`);
    } catch (e) {
      toast.error(new Error(`Изменено ${done} из ${targets.length}. ${errorText(e)}`));
    }
    setPicked(new Set());
    await invalidate(complexId);
  }

  return (
    <>
      <PageHeader title="Квартиры и объекты" />
      <section aria-label="Фильтры" className="mb-4 grid gap-3 rounded-2xl border border-white/10 bg-ink-850 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input aria-label="Поиск по номеру" data-testid="admin-search" inputMode="numeric" placeholder="Номер: 125" value={f.no} onChange={(e) => setFilter('no', e.target.value.replace(/\D/g, '').slice(0, 6))} />
        <Select aria-label="Корпус" placeholder="Все корпуса" value={f.buildingId} onChange={(e) => setFilter('buildingId', e.target.value)} options={buildings.map((b) => ({ value: b.id, label: `${b.code} · ${b.name}` }))} />
        <Select aria-label="Категория" placeholder="Любая категория" value={f.category} onChange={(e) => setFilter('category', e.target.value)} options={CATEGORY_ORDER.map((c) => ({ value: c, label: CATEGORY[c].plural }))} />
        <Select aria-label="Статус" placeholder="Любой статус" value={f.status} onChange={(e) => setFilter('status', e.target.value)} options={STATUS_ORDER.map((s) => ({ value: s, label: STATUS[s].label }))} />
        <Select aria-label="Ипотека" placeholder="Ипотека: любая" value={f.mortgage} onChange={(e) => setFilter('mortgage', e.target.value)} options={programs.map((p) => ({ value: p.id, label: p.name }))} />
        <fieldset className="flex items-center gap-1.5">
          <legend className="sr-only">Комнаты</legend>
          <span className="mr-1 text-xs text-slate-400">Комнат</span>
          {ROOMS.map((r) => (
            <button key={r} type="button" aria-pressed={f.rooms.includes(r)} onClick={() => setFilter('rooms', f.rooms.includes(r) ? f.rooms.filter((x) => x !== r) : [...f.rooms, r])}
              className={'size-8 rounded-lg border text-sm font-semibold focus-visible:outline-2 focus-visible:outline-indigo-400 ' + (f.rooms.includes(r) ? 'border-indigo-400 bg-indigo-500/25' : 'border-white/10')}>
              {r === 0 ? 'С' : r}
            </button>
          ))}
        </fieldset>
        <Select aria-label="Уровень паркинга" placeholder="Уровень паркинга: любой" value={f.floorMin !== null && f.floorMin === f.floorMax && (f.category === 'parking' || f.category === 'storage') ? String(f.floorMin) : ''}
          onChange={(e) => setF((o) => ({ ...o, category: e.target.value ? (o.category === 'storage' ? 'storage' : 'parking') : o.category, floorMin: e.target.value ? +e.target.value : null, floorMax: e.target.value ? +e.target.value : null }))}
          options={[1, 2, 3].map((n) => ({ value: String(n), label: `Уровень −${n}` }))} />
        <Range label="Этаж / уровень" a={f.floorMin} b={f.floorMax} onA={(v) => setFilter('floorMin', v)} onB={(v) => setFilter('floorMax', v)} />
        <Range label="Цена, млн ₸" a={f.priceMin} b={f.priceMax} onA={(v) => setFilter('priceMin', v)} onB={(v) => setFilter('priceMax', v)} />
        <Range label="Площадь, м²" a={f.areaMin} b={f.areaMax} onA={(v) => setFilter('areaMin', v)} onB={(v) => setFilter('areaMax', v)} />
        <div className="lg:col-span-4"><Button size="sm" variant="ghost" onClick={() => setF(EMPTY)}>Сбросить фильтры</Button></div>
      </section>

      {picked.size > 0 && <BulkBar count={picked.size} onStatus={(s) => bulk(() => ({ status: s }), 'Статус изменён')} onPercent={(p) => bulk((u) => ({ price: Math.max(0, Math.round(u.price * (1 + p / 100) * 100) / 100) }), 'Цена изменена')} />}

      {!page ? <Spinner showLabel /> : items.length === 0 ? (
        <EmptyState title="Ничего не найдено" text="Измените фильтры." />
      ) : (
        <Table caption="Квартиры и объекты">
          <THead>
            <tr>
              <Th><input type="checkbox" aria-label="Выбрать все на странице" checked={allPicked} onChange={(e) => setPicked(e.target.checked ? new Set(items.map((u) => u.id)) : new Set())} /></Th>
              <Th>№</Th><Th>Корпус</Th><Th>Тип</Th><Th className="text-right">Этаж</Th><Th className="text-right">Секция</Th><Th>Фасад / место</Th><Th className="text-right">Комн.</Th><Th className="text-right">Площадь</Th><Th className="text-right">Цена</Th><Th>Цены по отделкам</Th><Th>Статус</Th><Th>Ипотека</Th><Th className="text-right">Действия</Th>
            </tr>
          </THead>
          <TBody>
            {items.map((u) =>
              editId === u.id ? (
                <EditRow key={u.id} unit={u} programs={programs} onCancel={() => setEditId(null)} onSave={(b, t) => save(u.id, b, t)} terraceKinds={terraceOptions(u)} bName={bName} quotas={quotas} />
              ) : (
                <Tr key={u.id} aria-selected={picked.has(u.id)} data-unit={u.number}>
                  <Td><input type="checkbox" aria-label={`Выбрать ${unitLabel(u)}`} checked={picked.has(u.id)} onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(u.id); else n.delete(u.id); return n; })} /></Td>
                  <Td><div className="font-bold" data-testid="unit-label">{unitLabel(u)}</div><div className="text-[11px] font-normal text-slate-500" data-testid="unit-code">{u.number}</div></Td>
                  <Td>{bName(u.buildingId)}</Td>
                  <Td>{CATEGORY[u.category].label}</Td>
                  <Td className="text-right tabular-nums">{levelLabel(u)}</Td>
                  <Td className="text-right tabular-nums" data-testid="section">{u.section ?? '—'}</Td>
                  <Td data-testid="facade">{u.category === 'parking' || u.category === 'storage' ? spotCell(u) : facadeLabel(u)}</Td>
                  <Td className="text-right tabular-nums">{u.category === 'apartment' ? u.rooms : '—'}</Td>
                  <Td className="text-right tabular-nums">{formatArea(u.area)}</Td>
                  <Td className="whitespace-nowrap text-right tabular-nums" data-testid="price">{mln(u.price)}</Td>
                  <Td data-testid="finish-prices" className="text-xs">{finishCell(u)}</Td>
                  <Td><StatusBadge status={u.status} /></Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {u.mortgage.map((m) => <Badge key={m} tone={u.mortgageOverride ? 'warn' : 'neutral'}>{pName(m)}</Badge>)}
                      {u.mortgageOverride && <span className="text-xs text-amber-300">вручную</span>}
                      {u.quotas?.map((qid) => <Badge key={qid} tone="info"><span data-testid="unit-quota">{quotas.find((x) => x.id === qid)?.name ?? qid}</span></Badge>)}
                    </div>
                  </Td>
                  <Td className="text-right"><Button size="sm" aria-label={`Изменить ${unitLabel(u)}`} onClick={() => setEditId(u.id)}><Pencil className="size-4" /></Button></Td>
                </Tr>
              ),
            )}
          </TBody>
        </Table>
      )}

      {page && (
        <nav aria-label="Страницы" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-300">
          <span data-testid="range">{page.total === 0 ? '0' : `${offset + 1}–${Math.min(offset + limit, page.total)}`} из {page.total}</span>
          <Button size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>Назад</Button>
          <Button size="sm" disabled={offset + limit >= page.total} onClick={() => setOffset(offset + limit)}>Вперёд</Button>
          <label className="ml-auto flex items-center gap-2 whitespace-nowrap">На странице
            <Select aria-label="На странице" className="w-24" value={String(limit)} onChange={(e) => setLimit(Number(e.target.value))} options={[25, 50, 100, 200].map((n) => ({ value: String(n), label: String(n) }))} />
          </label>
        </nav>
      )}
    </>
  );
}

function Range({ label, a, b, onA, onB }: { label: string; a: number | null; b: number | null; onA: (v: number | null) => void; onB: (v: number | null) => void }) {
  return (
    <fieldset className="flex items-center gap-2">
      <legend className="sr-only">{label}</legend>
      <span className="w-24 shrink-0 text-xs text-slate-400">{label}</span>
      <NumberInput aria-label={`${label}: от`} placeholder="от" value={a} onChange={onA} />
      <NumberInput aria-label={`${label}: до`} placeholder="до" value={b} onChange={onB} />
    </fieldset>
  );
}

function BulkBar({ count, onStatus, onPercent }: { count: number; onStatus: (s: UnitStatus) => void; onPercent: (p: number) => void }) {
  const [status, setStatus] = useState<UnitStatus>('free');
  const [pct, setPct] = useState<number | null>(5);
  return (
    <div role="region" aria-label="Массовые действия" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-indigo-400/40 bg-indigo-500/10 px-4 py-3 text-sm">
      <span className="font-semibold">Выбрано: {count}</span>
      <Select aria-label="Новый статус" className="w-40" value={status} onChange={(e) => setStatus(e.target.value as UnitStatus)} options={STATUS_ORDER.map((s) => ({ value: s, label: STATUS[s].label }))} />
      <Button size="sm" onClick={() => onStatus(status)}>Сменить статус</Button>
      <span className="mx-1 text-slate-500">|</span>
      <label className="flex items-center gap-2">Цена, %
        <NumberInput aria-label="Процент изменения цены" className="w-24" value={pct} onChange={setPct} />
      </label>
      <Button size="sm" disabled={pct === null || pct <= -100} onClick={() => pct !== null && onPercent(pct)}>Изменить цену</Button>
      <span className="text-xs text-slate-400">отрицательное число — скидка</span>
    </div>
  );
}

function EditRow({ unit, programs, quotas, onSave, onCancel, bName, terraceKinds }: { unit: Unit; terraceKinds: TerraceKind[]; programs: MortgageProgram[]; quotas: { id: string; name: string }[]; onSave: (b: UnitInput, terrace?: TerraceKind | null) => void; onCancel: () => void; bName: (id: string) => string }) {
  const [status, setStatus] = useState(unit.status);
  const [price, setPrice] = useState<number | null>(unit.price);
  const [area, setArea] = useState<number | null>(unit.area);
  const [rooms, setRooms] = useState<number | null>(unit.rooms);
  const [purpose, setPurpose] = useState(unit.purpose ?? '');
  const [view, setView] = useState(unit.view ?? '');
  const [auto, setAuto] = useState(unit.mortgageOverride == null);
  const [manual, setManual] = useState<string[]>(unit.mortgageOverride ?? unit.mortgage);
  const [qs, setQs] = useState<string[]>(unit.quotas ?? []);
  const [ter, setTer] = useState<string>(unit.terrace?.kind ?? '');
  const [err, setErr] = useState<string | null>(null);

  function submit() {
    if (price === null || price < 0) return setErr('Цена: число от 0');
    if (area === null || area <= 0) return setErr('Площадь больше 0');
    if (rooms === null || !Number.isInteger(rooms) || rooms < 0 || rooms > 10) return setErr('Комнаты: целое 0–10');
    onSave({ status, price, area, rooms, purpose: purpose.trim() || null, view: view.trim() || null, mortgageOverride: auto ? null : manual, quotas: qs }, ter === (unit.terrace?.kind ?? '') ? undefined : ((ter || null) as TerraceKind | null));
  }

  return (
    <Tr className="bg-indigo-500/5 align-top" aria-label={`Правка ${unitLabel(unit)}`}>
      <Td />
      <Td><div className="font-bold">{unitLabel(unit)}</div><div className="text-[11px] font-normal text-slate-500">{unit.number}</div></Td>
      <Td>{bName(unit.buildingId)}</Td>
      <Td>{CATEGORY[unit.category].label}</Td>
      <Td className="text-right tabular-nums">{levelLabel(unit)}</Td>
      <Td className="text-right tabular-nums">{unit.section ?? '—'}</Td>
      <Td>{unit.category === 'parking' || unit.category === 'storage' ? spotCell(unit) : facadeLabel(unit)}
        {terraceKinds.length > 0 && <Select aria-label="Терраса" className="mt-1.5 w-40" value={ter} onChange={(e) => setTer(e.target.value)} options={[{ value: '', label: 'Без террасы' }, ...terraceKinds.map((k) => ({ value: k, label: terraces().SHORT[k] }))]} />}
      </Td>
      <Td><NumberInput aria-label="Комнаты" className="w-16" value={rooms} onChange={setRooms} /></Td>
      <Td><NumberInput aria-label="Площадь" className="w-24" value={area} onChange={setArea} /></Td>
      <Td><NumberInput aria-label="Цена, млн ₸" className="w-24" value={price} onChange={setPrice} /></Td>
      <Td className="text-xs">{finishCell(unit)}</Td>
      <Td>
        <Select aria-label="Статус" value={status} onChange={(e) => setStatus(e.target.value as UnitStatus)} options={STATUS_ORDER.map((s) => ({ value: s, label: STATUS[s].label }))} />
        <Input aria-label="Назначение" placeholder="Назначение" className="mt-1.5" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
        <Input aria-label="Вид" placeholder="Вид" className="mt-1.5" value={view} onChange={(e) => setView(e.target.value)} />
      </Td>
      <Td>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Авто (по правилам)</label>
        {!auto && (
          <div className="mt-1.5 flex flex-col gap-1" role="group" aria-label="Программы ипотеки">
            {programs.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={manual.includes(p.id)} onChange={(e) => setManual((m) => (e.target.checked ? [...m, p.id] : m.filter((x) => x !== p.id)))} /> {p.name}
              </label>
            ))}
          </div>
        )}
        {quotas.length > 0 && (
          <fieldset className="mt-2 flex flex-col gap-1" data-testid="unit-quotas">
            <legend className="sr-only">Квоты</legend>
            {quotas.map((x) => (
              <label key={x.id} className="flex items-center gap-2 text-xs"><input type="checkbox" data-testid={`quota-${x.id}`} checked={qs.includes(x.id)} onChange={(e) => setQs((m) => (e.target.checked ? [...m, x.id] : m.filter((y) => y !== x.id)))} /> Квота: {x.name}</label>
            ))}
          </fieldset>
        )}
        {auto && <p className="mt-1 text-xs text-slate-400">Сейчас: {unit.mortgage.join(', ') || 'нет'}</p>}
        {err && <p role="alert" className="mt-1 text-xs text-rose-400">{err}</p>}
      </Td>
      <Td>
        <div className="flex justify-end gap-1.5">
          <Button size="sm" variant="primary" aria-label="Сохранить" onClick={submit}><Check className="size-4" /></Button>
          <Button size="sm" aria-label="Отмена" onClick={onCancel}><X className="size-4" /></Button>
        </div>
      </Td>
    </Tr>
  );
}
