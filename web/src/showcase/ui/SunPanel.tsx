/* Режим «Солнце»: дата, ползунок от восхода до заката, проигрывание дня, легенда классов инсоляции с числом квартир. */
import { useEffect, useMemo } from 'react';
import { Pause, Play, Sun } from 'lucide-react';
import clsx from 'clsx';
import { useShowcase } from '../store';
import { SUN_CLASSES, SUN_COLOR, SUN_LABEL, clock, dayLabel, dayTimes, geoOfComplex, quickDates, sunAt } from '../../lib/sun';

/** Время режима «Солнце» для активного ЖК: восход, закат, текущее время (в пределах дня), положение солнца. */
export function useSunTime() {
  const complex = useShowcase((s) => s.complex);
  const date = useShowcase((s) => s.sun.date);
  const raw = useShowcase((s) => s.sun.minutes);
  const geo = geoOfComplex(complex);
  return useMemo(() => {
    const { rise, set } = dayTimes(geo, date);
    const minutes = Math.min(set, Math.max(rise, raw ?? 12 * 60));
    const pos = sunAt(geo, date, minutes);
    return { geo, date, rise, set, minutes, az: pos.az, alt: pos.alt };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo.lat, geo.lon, geo.northDeg, geo.utcOffset, date, raw]);
}

/** Проигрывание дня за ~20 с: шаг по таймеру, в конце дня останавливается. */
export function useSunPlayer() {
  const playing = useShowcase((s) => s.sun.playing);
  const t = useSunTime();
  useEffect(() => {
    if (!playing) return;
    const span = Math.max(1, t.set - t.rise);
    const from = t.minutes >= t.set - 0.5 ? t.rise : t.minutes;
    const t0 = performance.now();
    // по часам, а не по числу тиков: при тяжёлой отрисовке таймер отстаёт, а день всё равно проигрывается за ~20 с
    const id = window.setInterval(() => {
      const cur = from + ((performance.now() - t0) / 20000) * span;
      if (cur >= t.set) {
        useShowcase.getState().setSun({ minutes: t.set, playing: false });
        return;
      }
      useShowcase.getState().setSun({ minutes: cur });
    }, 50);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, t.rise, t.set, t.date]);
}

export function SunLegend({ className }: { className?: string }) {
  const units = useShowcase((s) => s.units);
  const ids = useShowcase((s) => s.matchIds);
  const cls = useShowcase((s) => s.sunClass);
  const progress = useShowcase((s) => s.sunProgress);
  const counts = { sunny: 0, partial: 0, shade: 0 };
  if (cls) for (const u of units) if (ids.has(u.id)) { const c = cls.get(u.id); if (c) counts[c]++; }
  return (
    <div className={clsx('flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-semibold text-slate-200', className)} data-testid="sun-legend" data-ready={cls && progress === null ? '1' : '0'}>
      {SUN_CLASSES.map((c) => (
        <span key={c} className="inline-flex items-center gap-1.5" data-testid={`sun-legend-${c}`}>
          <span className="size-2.5 rounded-full ring-1 ring-white/30" style={{ background: SUN_COLOR[c] }} />
          {SUN_LABEL[c]}
          <span className="tabular-nums text-slate-400" data-testid={`sun-count-${c}`}>{counts[c]}</span>
        </span>
      ))}
      {progress !== null && (
        <span className="inline-flex items-center gap-1.5 text-slate-400" data-testid="sun-progress" role="status">
          <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-white/15"><span className="absolute inset-y-0 left-0 bg-amber-300" style={{ width: `${Math.round(progress * 100)}%` }} /></span>
          считаем {Math.round(progress * 100)}%
        </span>
      )}
    </div>
  );
}

export function SunPanel({ className, compact, style }: { className?: string; compact?: boolean; style?: React.CSSProperties }) {
  const sun = useShowcase((s) => s.sun);
  const setSun = useShowcase((s) => s.setSun);
  const t = useSunTime();
  const quick = quickDates(sun.date);
  return (
    <section className={clsx('glass rounded-2xl p-3 shadow-xl', className)} style={style} data-testid="sun-panel" data-layout={compact ? 'compact' : 'full'} aria-label="Солнце">
      <div className="flex flex-wrap items-center gap-2">
        {!compact && <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-white"><Sun className="size-4 text-amber-300" />Солнце</span>}
        <input
          type="date"
          value={sun.date}
          onChange={(e) => e.target.value && setSun({ date: e.target.value, dateSet: true })}
          aria-label="Дата"
          data-testid="sun-date"
          className="h-9 rounded-lg bg-ink-950/70 px-2 text-[13px] text-white ring-1 ring-white/10 [color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-indigo-400"
        />
        <div className="flex gap-1" role="group" aria-label="Быстрые даты">
          {quick.map((q) => (
            <button
              key={q.id}
              type="button"
              data-testid={`sun-date-${q.id}`}
              aria-pressed={sun.date === q.date}
              onClick={() => setSun({ date: q.date, dateSet: true })}
              className={clsx('min-h-9 rounded-lg px-2 text-[12px] font-semibold ring-1', sun.date === q.date ? 'bg-amber-400/90 text-ink-950 ring-amber-300' : 'bg-ink-950/60 text-slate-300 ring-white/10 hover:text-white')}
            >
              {q.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2.5 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => setSun({ playing: !sun.playing })}
          aria-label={sun.playing ? 'Остановить' : 'Проиграть день'}
          aria-pressed={sun.playing}
          data-testid="sun-play"
          className={clsx('grid size-10 shrink-0 place-items-center rounded-xl', sun.playing ? 'bg-amber-400 text-ink-950' : 'bg-white/10 text-white hover:bg-white/15')}
        >
          {sun.playing ? <Pause className="size-5" /> : <Play className="size-5" />}
        </button>
        <div className="min-w-0 flex-1">
          <input
            type="range"
            min={Math.round(t.rise)}
            max={Math.round(t.set)}
            step={1}
            value={Math.round(t.minutes)}
            onChange={(e) => setSun({ minutes: Number(e.target.value), playing: false })}
            aria-label="Время суток"
            data-testid="sun-time"
            data-min={Math.round(t.rise)}
            data-max={Math.round(t.set)}
            className="h-6 w-full accent-amber-400"
          />
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
            <span data-testid="sun-rise">Восход {clock(t.rise)}</span>
            <span className="text-[13px] font-extrabold text-white tabular-nums" data-testid="sun-clock">{clock(t.minutes)}</span>
            <span data-testid="sun-set">Закат {clock(t.set)}</span>
          </div>
        </div>
      </div>
      <div className="mt-1.5 text-[11px] text-slate-400" data-testid="sun-info">
        {dayLabel(sun.date)} · высота {Math.round(t.alt)}° · азимут {Math.round(t.az)}°
      </div>
      <SunLegend className="mt-2" />
    </section>
  );
}
