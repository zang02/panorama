/* Фото-режим: кадры серверного облёта (манифест из contract/renderer-api.md) с перетаскиванием
   и SVG-полигонами квартир. Режим ?photo=dev берёт фикстуру из web/public/dev. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronLeft, ChevronRight, ChevronsUpDown, ImageOff, Pause, Play } from 'lucide-react';
import clsx from 'clsx';
import { absUrl, type RenderJob } from '../../api/client';
import { STATUS, SELECT_COLOR } from '../../lib/status';
import { useRenderJobs } from '../data';
import { useShowcase } from '../store';
import { isTouchEvent } from '../../lib/input';
import { IconButton } from './common';

interface FrameInfo {
  e: number;
  i: number;
  az: number;
  el: number;
  img: string;
  units: Record<string, [number, number][]>;
}
export interface FramesManifest {
  complexId: string;
  name: string;
  hash: string;
  w: number;
  h: number;
  frames: number;
  elevs: number[];
  list: FrameInfo[];
  /** Фикстура разработки: ключи полигонов — номера квартир, а не id. */
  keyBy?: 'number';
}

export const DEV_MANIFEST_URL = `${import.meta.env.BASE_URL}dev/manifest.json`;

/** Последняя готовая задача кадров; при совпадении хэша геометрии она в приоритете. */
export function pickFramesJob(jobs: RenderJob[] | undefined, hash: string | undefined): RenderJob | null {
  const done = (jobs ?? []).filter((j) => j.kind === 'frames' && j.state === 'done' && j.manifestUrl);
  const time = (j: RenderJob) => Date.parse(j.finishedAt ?? j.createdAt ?? '') || 0;
  done.sort((a, b) => Number(b.geometryHash === hash) - Number(a.geometryHash === hash) || time(b) - time(a));
  return done[0] ?? null;
}

export function usePhotoSource(complexId: string | null, hash: string | undefined, dev: boolean) {
  const jobs = useRenderJobs(dev ? null : complexId);
  const job = dev ? null : pickFramesJob(jobs.data, hash);
  const url = dev ? DEV_MANIFEST_URL : job?.manifestUrl ? absUrl(job.manifestUrl) : null;
  return { url, ready: !!url, loading: !dev && jobs.isLoading, dev };
}

function useManifest(url: string | null) {
  return useQuery({
    queryKey: ['frames-manifest', url],
    enabled: !!url,
    staleTime: 60_000,
    queryFn: async (): Promise<FramesManifest> => {
      const r = await fetch(url!);
      if (!r.ok) throw new Error(`Манифест не загрузился (${r.status})`);
      return r.json();
    },
  });
}

export function PhotoView({ sourceUrl, dev, className, style }: { sourceUrl: string | null; dev: boolean; className?: string; style?: React.CSSProperties }) {
  const complex = useShowcase((s) => s.complex);
  const unitById = useShowcase((s) => s.unitById);
  const units = useShowcase((s) => s.units);
  const matchIds = useShowcase((s) => s.matchIds);
  const hoverId = useShowcase((s) => s.hoverId);
  const selectedId = useShowcase((s) => s.selectedId);
  const setHover = useShowcase((s) => s.setHover);
  const tapUnit = useShowcase((s) => s.tapUnit);
  const manifestQ = useManifest(sourceUrl);
  const man = manifestQ.data;

  const [ring, setRing] = useState(0);
  const [idx, setIdx] = useState(0);
  const [play, setPlay] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const imgs = useRef<Map<string, HTMLImageElement>>(new Map());
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fit, setFit] = useState<{ w: number; h: number } | null>(null);
  const drag = useRef<{ x: number; y: number; idx: number; ring: number; moved: boolean } | null>(null);

  const frameOf = useMemo(() => {
    const m = new Map<string, FrameInfo>();
    man?.list.forEach((f) => m.set(`${f.e}:${f.i}`, f));
    return m;
  }, [man]);
  const frame = frameOf.get(`${ring}:${idx}`);

  // номер квартиры → id (для фикстуры)
  const idOf = useMemo(() => {
    if (man?.keyBy !== 'number') return null;
    return new Map(units.map((u) => [u.number, u.id]));
  }, [man?.keyBy, units]);

  // загрузка кадров: сначала текущее кольцо
  useEffect(() => {
    if (!man || !sourceUrl) return;
    let alive = true;
    imgs.current = new Map();
    setLoaded(0);
    setRing(0);
    setIdx(0);
    const order = [...man.list].sort((a, b) => a.e - b.e || a.i - b.i);
    let n = 0;
    for (const f of order) {
      const im = new Image();
      im.onload = () => {
        if (!alive) return;
        imgs.current.set(`${f.e}:${f.i}`, im);
        setLoaded(++n);
      };
      im.src = new URL(f.img, new URL(sourceUrl, window.location.href)).toString();
    }
    return () => {
      alive = false;
    };
  }, [man, sourceUrl]);

  // отрисовка кадра на canvas
  useEffect(() => {
    const cv = canvas.current;
    const im = imgs.current.get(`${ring}:${idx}`);
    if (!cv || !man || !im) return;
    cv.getContext('2d')?.drawImage(im, 0, 0, man.w, man.h);
  }, [ring, idx, man, loaded]);

  // размер области кадра: вписываем с сохранением пропорций
  useEffect(() => {
    const el = box.current;
    if (!el || !man) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const k = Math.min(r.width / man.w, r.height / man.h);
      setFit({ w: Math.floor(man.w * k), h: Math.floor(man.h * k) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [man]);

  useEffect(() => {
    if (!play || !man) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % man.frames), 110);
    return () => clearInterval(t);
  }, [play, man]);

  const step = (d: number) => man && setIdx((i) => (i + d + man.frames) % man.frames);

  const stale = !!man && !dev && !!complex && man.hash !== complex.geometryHash;

  if (!sourceUrl) {
    return (
      <div className={clsx('grid place-items-center p-8 text-center', className)} style={style} data-testid="photo-empty">
        <div className="max-w-sm">
          <ImageOff className="mx-auto mb-3 size-10 text-slate-500" />
          <h2 className="text-lg font-bold text-white">Фотооблёт ещё не готов</h2>
          <p className="mt-1.5 text-sm text-slate-400">Для этого ЖК нет готового серверного рендера. Запустить его можно в админке, на странице «Рендер». Пока доступна 3D-сцена.</p>
        </div>
      </div>
    );
  }
  if (manifestQ.isError) {
    return <div className={clsx('grid place-items-center p-8 text-sm text-red-300', className)} role="alert">Не удалось загрузить облёт: {String(manifestQ.error)}</div>;
  }
  const ready = !!man && loaded >= Math.min(man.frames, man.list.length);

  return (
    <div className={clsx('flex flex-col', className)} style={style} data-testid="photo-view">
      {stale && (
        <div className="absolute inset-x-3 top-3 z-10 flex items-start gap-2.5 rounded-xl bg-amber-500/15 px-4 py-3 text-sm text-amber-100 ring-1 ring-amber-400/40 backdrop-blur" role="status" data-testid="photo-stale">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span><b>Рендер устарел.</b> Геометрия ЖК изменилась после съёмки: здания на кадрах могут не совпадать с данными, а контуры квартир — лежать не на своих окнах. Запустите новый рендер в админке.</span>
        </div>
      )}
      <div ref={box} className="relative grid min-h-0 flex-1 place-items-center overflow-hidden">
        {man && fit && (
          <div
            className="relative touch-none select-none overflow-hidden rounded-xl bg-black shadow-2xl ring-1 ring-white/10"
            style={{ width: fit.w, height: fit.h, cursor: drag.current ? 'grabbing' : 'grab' }}
            data-testid="photo-stage"
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, y: e.clientY, idx, ring, moved: false };
              setPlay(false);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !man) return;
              const dx = e.clientX - d.x;
              const dy = e.clientY - d.y;
              if (!d.moved && Math.hypot(dx, dy) > 5) {
                d.moved = true;
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); // захват только при настоящем перетаскивании, иначе клик не дойдёт до полигона
              }
              if (!d.moved) return;
              const per = fit.w / man.frames / 1.6;
              setIdx((((d.idx - Math.round(dx / per)) % man.frames) + man.frames) % man.frames);
              if (man.elevs.length > 1) setRing(Math.max(0, Math.min(man.elevs.length - 1, d.ring + Math.round(dy / 90))));
            }}
            onPointerUp={() => {
              window.setTimeout(() => (drag.current = null), 0);
            }}
          >
            <canvas ref={canvas} width={man.w} height={man.h} className="block size-full" />
            <svg viewBox={`0 0 ${man.w} ${man.h}`} className="absolute inset-0 size-full" data-testid="photo-overlay">
              {frame &&
                Object.entries(frame.units).map(([key, poly]) => {
                  const id = idOf ? idOf.get(key) : key;
                  const u = id ? unitById.get(id) : undefined;
                  if (!id || !u) return null;
                  const matched = matchIds.has(id);
                  const sel = id === selectedId;
                  const hov = id === hoverId;
                  const color = sel ? SELECT_COLOR : STATUS[u.status].color;
                  return (
                    <polygon
                      key={key}
                      data-testid="photo-poly"
                      data-unit-id={id}
                      points={poly.map((p) => p.join(',')).join(' ')}
                      fill={color}
                      fillOpacity={sel ? 0.62 : hov ? 0.6 : matched ? 0.34 : 0.04}
                      stroke={sel || hov ? '#fff' : color}
                      strokeOpacity={matched || sel || hov ? 0.95 : 0.15}
                      strokeWidth={sel || hov ? 2.4 : 1.1}
                      strokeLinejoin="round"
                      className="cursor-pointer transition-[fill-opacity] duration-100"
                      onPointerEnter={(e) => !isTouchEvent(e) && setHover(id, { x: e.clientX, y: e.clientY })}
                      onPointerMove={(e) => !isTouchEvent(e) && setHover(id, { x: e.clientX, y: e.clientY })}
                      onPointerLeave={(e) => !isTouchEvent(e) && setHover(null)}
                      onClick={() => {
                        if (!drag.current?.moved) tapUnit(id);
                      }}
                    />
                  );
                })}
            </svg>
            {!ready && (
              <div className="absolute inset-x-0 bottom-0 h-1 bg-white/10" role="progressbar" aria-label="Загрузка кадров">
                <div className="h-full bg-indigo-400 transition-[width]" style={{ width: `${(loaded / Math.max(1, man.list.length)) * 100}%` }} />
              </div>
            )}
          </div>
        )}
        {!man && <div className="text-sm text-slate-400" role="status">Загружаем облёт…</div>}
      </div>
      {man && (
        <div className="flex items-center justify-center gap-2 pb-3 pt-2">
          <div className="glass flex items-center gap-1 rounded-2xl p-1.5 shadow-xl" data-testid="photo-controls">
            <IconButton label="Кадр назад" onClick={() => step(-1)} testId="photo-prev"><ChevronLeft className="size-5" /></IconButton>
            <IconButton label={play ? 'Остановить' : 'Облёт'} onClick={() => setPlay((p) => !p)} testId="photo-play" className={play ? 'bg-indigo-500/30' : ''}>
              {play ? <Pause className="size-5" /> : <Play className="size-5" />}
            </IconButton>
            <IconButton label="Кадр вперёд" onClick={() => step(1)} testId="photo-next"><ChevronRight className="size-5" /></IconButton>
            {man.elevs.length > 1 && (
              <button type="button" onClick={() => setRing((r) => (r + 1) % man.elevs.length)} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold text-slate-200 hover:bg-white/10" data-testid="photo-ring">
                <ChevronsUpDown className="size-4" />
                Ракурс {Math.round(man.elevs[ring])}°
              </button>
            )}
            <span className="px-2 text-xs tabular-nums text-slate-400" data-testid="photo-frame">{idx + 1}/{man.frames}</span>
          </div>
        </div>
      )}
    </div>
  );
}
