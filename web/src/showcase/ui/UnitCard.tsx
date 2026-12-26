/* Карточка объекта: планировка, параметры, ипотечные программы по названиям, форма заявки (POST /leads). */
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AppWindow, Box, CheckCircle2, Crosshair, MapPinned, X } from 'lucide-react';
import { ApiError, api, unwrap, type FinishId, type Unit } from '../../api/client';
import { formatArea, formatNumber, formatPerSqm, formatPriceShort, formatRub, unitKind } from '../../lib/format';
import { ZHK3D } from '../../lib/zhk3d';
import { market, sidesOf } from '../../lib/market';
import { terraces } from '../../lib/terraces';
import { LocatorSVG, PlanSVG } from '../../lib/plan';
import clsx from 'clsx';
import { CATEGORY } from '../../lib/status';
import { FINISH_LABEL, FINISH_ORDER } from '../../lib/finish';
import { finishOfFilters, priceIn } from '../../lib/filters';
import { levelLabel, nearLiftText, spotKindText } from '../../lib/parking';
import { useFinanceCatalog, useFinishCatalog } from '../data';
import { unitPlaceLine } from '../../lib/phases';
import { programName, stageLine, tenge, type LeadFinance } from '../../lib/finance';
import { BuyBlock } from './Buy';
import { useShowcase } from '../store';
import { SUN_LABEL, dayLabel, geoOfComplex, hoursText, klassOf, windowsText } from '../../lib/sun';
import { unitSunHours } from '../sunCompute';
import { IconButton, StatusBadge } from './common';
import { unitLabel } from '../../lib/numbering';

const InteriorView = lazy(() => import('./InteriorView'));

function Fact({ label, value, testId }: { label: string; value: React.ReactNode; testId?: string }) {
  return (
    <div className="rounded-xl bg-ink-950/50 px-3 py-2.5 ring-1 ring-white/5">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-0.5 text-[15px] font-bold text-white" data-testid={testId}>{value}</div>
    </div>
  );
}

function SpotFacts({ unit }: { unit: Unit }) {
  const openPlan = useShowcase((s) => s.openParkingPlan);
  const lift = nearLiftText(unit);
  return (
    <div className="rounded-xl bg-ink-950/50 p-3 text-sm text-slate-300 ring-1 ring-white/5" data-testid="spot-facts">
      <div className="font-semibold text-white">{spotKindText(unit)}</div>
      {lift && <div className="mt-0.5">{lift}</div>}
      <button type="button" onClick={() => openPlan(unit.floor, unit.id)} data-testid="card-on-plan" className="mt-2 rounded-lg bg-white/10 px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-white/15">На плане</button>
    </div>
  );
}

function StorageFacts({ unit }: { unit: Unit }) {
  const openPlan = useShowcase((s) => s.openParkingPlan);
  const lift = nearLiftText(unit);
  return (
    <div className="rounded-xl bg-ink-950/50 p-3 text-sm text-slate-300 ring-1 ring-white/5" data-testid="storage-facts">
      <div className="font-semibold text-white">Кладовая {formatArea(unit.area)} · 2,5 × 3,4 м</div>
      <div className="mt-0.5">Уровень {levelLabel(unit.floor)}, дверь в проезд, без отделки</div>
      {lift && <div className="mt-0.5">{lift}</div>}
      <button type="button" onClick={() => openPlan(unit.floor, unit.id)} data-testid="card-on-plan" className="mt-2 rounded-lg bg-white/10 px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-white/15">На плане</button>
    </div>
  );
}

function leadError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return 'Слишком много заявок за короткое время. Подождите минуту и отправьте снова.';
    if (e.status === 422) return e.message || 'Проверьте имя и телефон.';
    if (e.status === 404) return 'Объект больше недоступен. Обновите страницу.';
    return e.message;
  }
  return 'Не удалось отправить заявку. Проверьте соединение.';
}

export function LeadForm({ unit, finish, finance, onClearFinance }: { unit: Unit; finish?: string | null; finance?: LeadFinance | null; onClearFinance?: () => void }) {
  const cat = useFinanceCatalog().data;
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [comment, setComment] = useState('');
  const send = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/leads', { body: { unitId: unit.id, name: name.trim(), phone: phone.trim(), comment: comment.trim() || null, ...(finish ? { finish: finish as FinishId } : {}), ...(finance ? { finance } : {}) } })),
  });
  const input = 'w-full rounded-lg bg-ink-950/70 px-3 py-2.5 text-sm text-white ring-1 ring-white/10 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400';

  if (send.isSuccess) {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-emerald-500/10 p-4 text-emerald-200 ring-1 ring-emerald-400/30" data-testid="lead-success" role="status">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
        <div>
          <div className="font-bold">Заявка отправлена</div>
          <div className="mt-0.5 text-sm text-emerald-200/80">Менеджер свяжется с вами по номеру {phone} и подтвердит просмотр.</div>
        </div>
      </div>
    );
  }
  return (
    <form
      className="space-y-2.5"
      data-testid="lead-form"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      {finance && (
        <div className="flex items-start gap-2 rounded-xl bg-indigo-500/10 px-3 py-2 text-[13px] text-indigo-100 ring-1 ring-indigo-400/25" data-testid="lead-finance" data-method={finance.method}>
          <div className="min-w-0 flex-1"><LeadFinanceText finance={finance} cat={cat} /></div>
          <button type="button" onClick={onClearFinance} aria-label="Убрать расчёт из заявки" data-testid="lead-finance-clear" className="grid size-8 shrink-0 place-items-center rounded-lg text-indigo-200 hover:bg-white/10"><X className="size-4" /></button>
        </div>
      )}
      <input className={input} placeholder="Ваше имя" aria-label="Имя" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} data-testid="lead-name" maxLength={120} />
      <input className={input} placeholder="Телефон" aria-label="Телефон" autoComplete="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="lead-phone" maxLength={30} />
      <textarea className={`${input} min-h-16 resize-none`} placeholder="Комментарий (необязательно)" aria-label="Комментарий" value={comment} onChange={(e) => setComment(e.target.value)} data-testid="lead-comment" maxLength={1000} />
      {send.isError && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300 ring-1 ring-red-400/30" role="alert" data-testid="lead-error" data-status={send.error instanceof ApiError ? send.error.status : 0}>
          {leadError(send.error)}
        </p>
      )}
      <button
        type="submit"
        disabled={send.isPending}
        data-testid="lead-submit"
        className="w-full rounded-xl bg-indigo-500 py-3 text-[15px] font-bold text-white shadow-lg shadow-indigo-500/25 transition-colors hover:bg-indigo-400 disabled:opacity-60"
      >
        {send.isPending ? 'Отправляем…' : 'Оставить заявку'}
      </button>
      <p className="text-center text-[11px] text-slate-500">Нажимая кнопку, вы соглашаетесь на обработку персональных данных.</p>
    </form>
  );
}

function LeadFinanceText({ finance, cat }: { finance: LeadFinance; cat: ReturnType<typeof useFinanceCatalog>['data'] }) {
  const m = finance.method;
  if (m === 'tradein') return <><b>Trade-in</b> · заявка на оценку вашей квартиры</>;
  const prog = m === 'mortgage' && finance.programId ? programName(cat, finance.programId) : m === 'installment' ? 'Рассрочка' : '100 % оплата';
  return (
    <>
      <b>{prog}</b>
      {finance.dp != null && <> · взнос {Math.round(finance.dp * 100)} %</>}
      {finance.term != null && <> · {finance.term} мес.</>}
      {finance.monthly != null && <> · {tenge(finance.monthly)}/мес.</>}
    </>
  );
}

/** «Солнце: ~4,5 ч в день (21 марта) · окна на юг и восток» — по инсоляции на дату режима «Солнце». */
function SunLine({ unit }: { unit: Unit }) {
  const building = useShowcase((s) => s.buildings.find((b) => b.id === unit.buildingId));
  const complex = useShowcase((s) => s.complex);
  const date = useShowcase((s) => s.sun.date);
  const computed = useShowcase((s) => s.sunHours);
  const info = useMemo(() => {
    const h = unitSunHours(unit);
    if (h === null) return null;
    return { h, klass: klassOf(h), sides: windowsText(unit, building, geoOfComplex(complex).northDeg) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit.id, building?.id, complex?.id, date, computed]);
  if (!info) return null;
  return (
    <div className="rounded-xl bg-amber-400/10 px-3 py-2.5 text-[13px] text-amber-50 ring-1 ring-amber-300/25" data-testid="card-sun" data-hours={info.h.toFixed(2)} data-class={info.klass}>
      <span className="font-bold">Солнце: ~{hoursText(info.h)} ч в день</span> ({dayLabel(date)}) · {SUN_LABEL[info.klass].toLowerCase()}
      {info.sides && <> · <span data-testid="card-sun-sides">{info.sides}</span></>}
    </div>
  );
}

/** Коммерция: проходимость (условная оценка по линии, не замер) и парковка у входа. */
function Footfall({ unit }: { unit: Unit }) {
  const building = useShowcase((s) => s.buildings.find((b) => b.id === unit.buildingId));
  const env = useShowcase((s) => s.env);
  const catalog = useShowcase((s) => s.envCatalog);
  const [name, why] = market().FOOT[unit.line!];
  return (
    <div className="col-span-2 rounded-xl bg-ink-950/60 px-3 py-2.5 ring-1 ring-white/5" data-testid="card-footfall" data-line={unit.line}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] text-slate-400">Проходимость</span>
        <b className="text-sm" style={{ color: `#${ZHK3D.traffic.LEVEL[unit.line!].color.toString(16).padStart(6, '0')}` }}>{name}</b>
      </div>
      <p className="text-[12px] text-slate-300">{why[0].toUpperCase() + why.slice(1)}. Оценка по расположению, не замер.</p>
      <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-white/10 pt-1.5" data-testid="card-shop-parking">
        <span className="text-[12px] text-slate-400">Парковка</span>
        <b className="text-right text-[13px] text-white">{market().parkingText(unit, building, env, catalog)}</b>
      </div>
    </div>
  );
}

export function UnitCard({ unit, onClose, onLocate }: { unit: Unit; onClose: () => void; onLocate: () => void }) {
  const building = useShowcase((s) => s.buildings.find((b) => b.id === unit.buildingId));
  const units = useShowcase((s) => s.units);
  const complex = useShowcase((s) => s.complex);
  const [leadFin, setLeadFin] = useState<LeadFinance | null>(null);
  const finCat = useFinishCatalog();
  const filterFinish = useShowcase((s) => s.filters);
  const openPlan = useShowcase((s) => s.openParkingPlan);
  const offered = FINISH_ORDER.filter((f) => unit.category === 'apartment' && unit.finishPrices?.[f] != null);
  const [finish, setFinish] = useState<FinishId | null>(null);
  const [view3d, setView3d] = useState(false);
  const noWindows = unit.category === 'apartment' && !sidesOf(unit).length;
  const setWindowView = useShowcase((s) => s.setWindowView);
  const openMap = useShowcase((s) => s.openMap);
  useEffect(() => setView3d(false), [unit.id]);
  useEffect(() => {
    setFinish(finishOfFilters(unit, filterFinish) ?? offered[0] ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit.id, filterFinish.finishes, filterFinish.excl]);
  const price = priceIn(unit, finish);
  useEffect(() => setLeadFin(null), [unit.id]);
  const pickFinance = (f: LeadFinance) => {
    setLeadFin(f);
    // форма заявки — внизу карточки: показываем её и ставим курсор в имя
    window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>('[data-testid=lead-form]');
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.querySelector<HTMLInputElement>('[data-testid=lead-name]')?.focus({ preventScroll: true });
    }, 30);
  };
  const finInfo = finish ? finCat.data?.finishes.find((f) => f.id === finish) : undefined;
  const isStorage = unit.category === 'storage';
  const isSpot = unit.category === 'parking' || isStorage;
  const sold = unit.status === 'sold';

  return (
    <article className="flex flex-col gap-4" data-testid="unit-card" data-unit-id={unit.id}>
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-slate-400"><span className="font-bold text-slate-200" data-testid="card-label">{unitLabel(unit)}</span> · {building?.name ?? CATEGORY[unit.category].label}</div>
          <h2 className="text-xl font-extrabold leading-tight text-white" data-testid="card-title">{unitKind(unit)}</h2>
          {building?.phase && !isSpot && <div className="mt-0.5 text-[13px] font-semibold text-indigo-200" data-testid="card-place">{unitPlaceLine(unit, building, unit.ceiling ?? null)}</div>}
          {building && building.kind !== 'parking' && <div className="mt-0.5 text-[12px] font-semibold text-sky-200" data-testid="card-stage" data-stage={building.salesStage ?? 'ddu'}>{stageLine(building)}</div>}
          {building?.phase && isSpot && <div className="mt-0.5 text-[13px] font-semibold text-indigo-200" data-testid="card-place">Очередь {building.phase} · паркинг {building.code} · уровень {levelLabel(unit.floor)}</div>}
          <div className="mt-1.5"><StatusBadge status={unit.status} /></div>
        </div>
        <IconButton label={isSpot ? 'Показать на плане' : 'Показать в 3D'} onClick={isSpot ? () => openPlan(unit.floor, unit.id) : onLocate} testId="card-locate"><Crosshair className="size-5" /></IconButton>
        <IconButton label="Закрыть карточку" onClick={onClose} testId="card-close"><X className="size-5" /></IconButton>
      </header>

      {isStorage ? <StorageFacts unit={unit} /> : isSpot ? <SpotFacts unit={unit} /> : <PlanSVG unit={unit} finish={finish} />}
      {!isSpot && (unit.category === 'apartment' || unit.category === 'commercial') && (
        <button type="button" onClick={() => setView3d(true)} data-testid="card-3d-view" className="-mt-2 flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-bold text-white hover:bg-white/15">
          <Box className="size-4" />3D-вид в отделке
        </button>
      )}
      {!isSpot && !!unit.plan && (
        <button type="button" disabled={noWindows} title={noWindows ? 'Все окна закрыты соседним корпусом' : undefined} onClick={() => setWindowView(unit.id)} data-testid="card-window-view" className="disabled:opacity-50 -mt-2 flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-bold text-white hover:bg-white/15">
          <AppWindow className="size-4" />{noWindows ? 'Вида из окна нет: окна закрыты соседним корпусом' : 'Вид из окна'}
        </button>
      )}
      {!isSpot && !!unit.plan && (
        <button type="button" onClick={() => openMap({ unit: unit.id })} data-testid="card-map" className="-mt-2 flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-bold text-white hover:bg-white/15">
          <MapPinned className="size-4" />На карте города
        </button>
      )}
      {view3d && (
        <Suspense fallback={null}>
          <InteriorView unit={unit} building={building} finish={finish} onFinish={setFinish} onClose={() => setView3d(false)} onWindow={unit.plan && !noWindows ? () => { setView3d(false); setWindowView(unit.id); } : undefined} />
        </Suspense>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Fact label="Цена" value={formatPriceShort(price)} testId="card-price" />
        {(!isSpot || isStorage) && <Fact label="За м²" value={formatPerSqm(price, unit.area)} />}
        <Fact label="Площадь" value={formatArea(unit.area)} testId="card-area" />
        <Fact label={isSpot ? 'Уровень' : 'Этаж'} value={isSpot ? levelLabel(unit.floor) : building ? `${unit.floor} из ${building.floors}` : unit.floor} />
        {unit.section != null && <Fact label="Секция" value={unit.section} testId="card-section" />}
        {unit.depth != null && <Fact label="Глубина" value={`${formatNumber(unit.depth, 1)} м`} testId="card-depth" />}
        {unit.ceiling != null && !isSpot && <Fact label="Потолок" value={`${formatNumber(unit.ceiling, 1)} м`} testId="card-ceiling" />}
        {unit.kitchen === 'studio' && <Fact label="Кухня" value={market().KITCHEN.studio} testId="card-kitchen" />}
        {unit.line && <Fact label="Расположение" value={market().LINE[unit.line]} testId="card-line" />}
        {unit.category === 'apartment' && !!unit.views?.length && <div className="col-span-2"><Fact label="Вид из окон" value={market().viewsText(unit)} testId="card-views" /></div>}
        {unit.category === 'commercial' && unit.line && <Footfall unit={unit} />}
        {unit.liquid && (
          <div className="col-span-2 rounded-xl bg-indigo-500/15 px-3 py-2.5 ring-1 ring-indigo-400/30" data-testid="card-liquid">
            <b className="block text-[13px] text-indigo-200">Высоколиквидный вариант</b>
            <span className="text-[12px] text-slate-300">{market().why(unit, building)}</span>
          </div>
        )}
        {unit.terrace && (
          <div className="col-span-2 flex items-center justify-between gap-2 rounded-xl bg-emerald-500/10 px-3 py-2.5 ring-1 ring-emerald-400/25" data-testid="card-terrace" data-kind={unit.terrace.kind}>
            <span className="text-[13px] font-semibold text-emerald-200">{terraces().NAME[unit.terrace.kind]}</span>
            <b className="whitespace-nowrap text-sm text-white">{formatArea(unit.terrace.area)}</b>
          </div>
        )}
      </div>
      <div className="-mt-2 text-xs text-slate-500">{formatRub(price)}{unit.category === 'apartment' ? ` · ${formatNumber(unit.area / Math.max(1, unit.rooms || 1), 1)} м² на комнату` : ''}</div>

      {unit.category === 'apartment' && <SunLine unit={unit} />}

      {(unit.view || unit.purpose) && (
        <div className="text-sm text-slate-300">
          {unit.purpose && <div><span className="text-slate-500">Назначение: </span>{unit.purpose}</div>}
          {unit.view && <div><span className="text-slate-500">Вид: </span>{unit.view}</div>}
        </div>
      )}

      {finish && offered.length > 0 && (
        <section data-testid="card-finish">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Отделка</h3>
          {offered.length === 1 ? (
            // контракт 1.6: квартира продаётся в одной отделке (finishMix) — вместо переключателя строка
            <div className="rounded-xl bg-ink-950/60 px-3 py-2.5 ring-1 ring-white/5" data-testid="card-finish-single" data-finish={finish}>
              <span className="text-[13px] text-slate-400">Отделка: </span>
              <span className="text-[14px] font-bold text-white" data-testid="finish-single-label">{finish === 'turnkey' ? 'чистовая' : 'предчистовая'}</span>
              <span className="ml-2 text-[12px] tabular-nums text-slate-400" data-testid={`finish-price-${finish}`}>{formatPriceShort(unit.finishPrices![finish]!)}</span>
            </div>
          ) : (
          <div role="radiogroup" aria-label="Отделка" className="grid gap-1 rounded-xl bg-ink-950/60 p-1 ring-1 ring-white/5" style={{ gridTemplateColumns: `repeat(${offered.length}, 1fr)` }}>
            {offered.map((f) => (
              <button key={f} type="button" role="radio" aria-checked={finish === f} data-testid={`finish-${f}`} onClick={() => setFinish(f)}
                className={clsx('rounded-lg px-2 py-2 text-center transition-colors', finish === f ? 'bg-indigo-500 text-white shadow' : 'text-slate-300 hover:bg-white/5')}>
                <span className="block text-[13px] font-bold">{FINISH_LABEL[f]}</span>
                <span className="block text-[11px] tabular-nums opacity-80" data-testid={`finish-price-${f}`}>{formatPriceShort(unit.finishPrices![f]!)}</span>
              </button>
            ))}
          </div>
          )}
          {finInfo && (
            <ul className="mt-2 space-y-0.5 text-[13px] text-slate-300" data-testid="finish-includes">
              {finInfo.includes.map((t) => <li key={t} className="flex gap-2"><span className="text-emerald-400">✓</span>{t}</li>)}
            </ul>
          )}
        </section>
      )}

      {building && building.kind !== 'parking' && <LocatorSVG building={building} units={units} unit={unit} />}

      <BuyBlock key={unit.id} unit={unit} price={price} finish={finish} building={building} complex={complex} onLead={pickFinance} />

      <section className="border-t border-white/10 pt-4">
        {sold ? (
          <p className="rounded-xl bg-slate-500/10 px-4 py-3 text-sm text-slate-300 ring-1 ring-white/5">Объект продан. Оставьте заявку на другой — подберём похожие варианты.</p>
        ) : (
          <>
            <h3 className="mb-2.5 text-sm font-bold text-white">{unit.status === 'reserved' ? 'Объект в брони — встать в очередь' : 'Записаться на просмотр'}</h3>
            <LeadForm key={unit.id} unit={unit} finish={finish} finance={leadFin} onClearFinance={() => setLeadFin(null)} />
          </>
        )}
      </section>
    </article>
  );
}
