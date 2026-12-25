/* Подписи в 3D: DOM-элементы поверх канваса, позиции проецируются каждый кадр.
   (drei <Html> под StrictMode даёт ошибки размонтирования корня React, поэтому свой слой.) */
import { useEffect } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { create } from 'zustand';
import { useShowcase } from '../store';
import { pickPhase, switchComplex } from '../actions';
import type { Vec3 } from '../../lib/layout';

export interface LabelSpec {
  pos: Vec3;
  text: string;
  className?: string;
  /** Подписи дальше этого расстояния от камеры скрываются. */
  maxDist?: number;
  /** Клик по подписи включает режим «Паркинг». */
  toParking?: boolean;
  /** Подпись-кнопка: 'phase:A' — очередь (камера и фильтр), 'complex:<id>' — переключение на соседний ЖК. */
  action?: string;
  testId?: string;
  /** Полное название для подсказки и скринридера, когда на экране сокращённая подпись. */
  title?: string;
  /** Вторая строка мелким шрифтом (стадия и срок сдачи очереди): рисуется CSS из data-sub, в textContent не входит. */
  sub?: string;
  /** Подпись не участвует в разведении подписей корпусов. */
  free?: boolean;
}

interface LabelState {
  items: Record<string, LabelSpec>;
  put: (id: string, spec: LabelSpec) => void;
  drop: (id: string) => void;
}

const useLabels = create<LabelState>((set) => ({
  items: {},
  put: (id, spec) => set((s) => ({ items: { ...s.items, [id]: spec } })),
  drop: (id) =>
    set((s) => {
      const { [id]: _removed, ...rest } = s.items;
      return { items: rest };
    }),
}));

let layerEl: HTMLDivElement | null = null;

/** Регистрирует подпись объекта сцены на время жизни компонента. */
export function useLabel(id: string, spec: LabelSpec | null) {
  const key = spec ? `${spec.pos.join(',')}|${spec.text}|${spec.title ?? ''}|${spec.className ?? ''}|${spec.maxDist ?? ''}|${spec.toParking ?? ''}|${spec.action ?? ''}|${spec.sub ?? ''}` : '';
  useEffect(() => {
    if (!spec) return;
    useLabels.getState().put(id, spec);
    return () => useLabels.getState().drop(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, key]);
}

function runAction(a: string) {
  const [kind, ...rest] = a.split(':');
  const arg = rest.join(':');
  if (kind === 'phase') pickPhase(arg);
  else if (kind === 'complex') switchComplex(arg);
  else if (kind === 'parking') {
    const st = useShowcase.getState();
    st.setParkingBuilding(arg);
    st.set({ mode: 'parking' });
  }
}

export const PILL = 'whitespace-nowrap rounded-full bg-ink-950/75 px-3 py-1 text-xs font-bold text-white shadow-lg ring-1 ring-white/15 backdrop-blur-sm';
/** Метка очереди над квадратом. */
export const PILL_PHASE = 'whitespace-nowrap rounded-full bg-indigo-600/85 px-3.5 py-1.5 text-[13px] font-extrabold text-white shadow-lg ring-1 ring-white/30 backdrop-blur-sm';
/** Метка соседнего ЖК района (клик — переключение). */
export const PILL_NEIGHBOR = 'whitespace-nowrap rounded-full bg-slate-800/85 px-3.5 py-1.5 text-[13px] font-bold text-slate-100 shadow-lg ring-1 ring-white/25 backdrop-blur-sm';
/** Узкий экран: только буква очереди в круглой плашке. */
export const PILL_PHASE_COMPACT = 'grid size-7 place-items-center rounded-full bg-indigo-600/85 text-[13px] font-extrabold leading-none text-white shadow-lg ring-1 ring-white/30';
/** Узкий экран: короткая мелкая метка соседнего ЖК. */
export const PILL_NEIGHBOR_COMPACT = 'whitespace-nowrap rounded-full bg-slate-800/80 px-2 py-0.5 text-[10px] font-bold text-slate-100 shadow ring-1 ring-white/20';
/** Мелкая метка корпуса («A1»). */
export const PILL_BUILDING = 'whitespace-nowrap rounded-md bg-slate-900/65 px-1.5 py-0.5 text-[10px] font-bold text-slate-100 shadow backdrop-blur-sm';
export const PILL_SMALL = 'whitespace-nowrap rounded-full bg-slate-900/70 px-2.5 py-1 text-[11px] font-semibold text-slate-100 shadow backdrop-blur-sm';

/** DOM-слой подписей: размещается рядом с канвасом. */
export function LabelLayer() {
  const items = useLabels((s) => s.items);
  return (
    <div ref={(el) => { layerEl = el; }} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden data-scene-labels data-testid="labels">
      {Object.entries(items).map(([id, l]) => (
        <div key={id} data-label={id} data-x={l.pos[0]} data-y={l.pos[1]} data-z={l.pos[2]} data-max={l.maxDist ?? ''} className="absolute left-0 top-0 hidden will-change-transform">
          {l.action
            ? <button type="button" data-testid={l.testId} data-action={l.action} data-sub={l.sub} title={l.title} aria-label={l.title} onClick={() => runAction(l.action!)} className={(l.className ?? PILL) + (l.sub ? ' !rounded-2xl text-center leading-tight after:block after:text-[10px] after:font-semibold after:opacity-90 after:content-[attr(data-sub)]' : '') + ' pointer-events-auto cursor-pointer hover:bg-indigo-500/80'}>{l.text}</button>
            : l.toParking
            ? <button type="button" data-testid="parking-entrance-label" onClick={() => useShowcase.getState().set({ mode: 'parking' })} className={(l.className ?? PILL) + ' pointer-events-auto cursor-pointer hover:bg-indigo-500/80'}>{l.text}</button>
            : <div className={l.className ?? PILL}>{l.text}</div>}
        </div>
      ))}
    </div>
  );
}

const v = new THREE.Vector3();

/** Проецирует подписи на экран; работает внутри Canvas. */
export function LabelProjector() {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useFrame(() => {
    if (!layerEl) return;
    const pills: { el: HTMLElement; x: number; y: number; dist: number }[] = [];
    for (const el of Array.from(layerEl.children) as HTMLElement[]) {
      v.set(Number(el.dataset.x), Number(el.dataset.y), Number(el.dataset.z));
      const dist = v.distanceTo(camera.position);
      const max = Number(el.dataset.max) || Infinity;
      v.project(camera);
      const visible = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && dist < max;
      el.style.display = visible ? 'block' : 'none';
      if (!visible) continue;
      const x = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      if (el.dataset.label?.startsWith('b-')) pills.push({ el, x, y, dist });
      else el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
    // подписи корпусов не слипаются: ближние остаются на месте, дальние поднимаются над соседями (7 очередей, 12 этажей)
    pills.sort((a, b) => a.dist - b.dist);
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const p of pills) {
      const w = p.el.offsetWidth || 80;
      const h = p.el.offsetHeight || 26;
      let y = p.y;
      for (let guard = 0; guard < 12; guard++) {
        const hit = placed.find((r) => p.x - w / 2 < r.x1 && p.x + w / 2 > r.x0 && y - h < r.y1 && y > r.y0);
        if (!hit) break;
        y = hit.y0 - 3;
      }
      placed.push({ x0: p.x - w / 2, x1: p.x + w / 2, y0: y - h, y1: y });
      p.el.style.transform = `translate(${p.x}px, ${y}px) translate(-50%, -100%)`;
    }
  });
  return null;
}
