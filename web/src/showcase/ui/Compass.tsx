/* Компас: роза с «С», которая поворачивается вместе с камерой (учитывает northDeg ЖК); клик — камера смотрит на север.
   В режиме «Солнце» на окружности — точка по азимуту солнца. */
import clsx from 'clsx';
import { useShowcase } from '../store';
import { camPose } from '../scene/pose';
import { geoOfComplex } from '../../lib/sun';
import { useSunTime } from './SunPanel';

/** Север сцены (x, z) при повороте northDeg: направление азимута 0. */
export const northVec = (northDeg: number): [number, number] => {
  const a = (northDeg * Math.PI) / 180;
  return [-Math.sin(a), -Math.cos(a)];
};

/** Угол стрелки «С» на экране (° по часовой от «вверх») для камеры, смотрящей из pos на target. */
export function needleAngle(pos: [number, number, number], target: [number, number, number], northDeg: number): number {
  const fx = target[0] - pos[0];
  const fz = target[2] - pos[2];
  const [nx, nz] = northVec(northDeg);
  const sx = -nx * fz + nz * fx;
  const sy = nx * fx + nz * fz;
  return (Math.atan2(sx, sy) * 180) / Math.PI;
}

/** Развернуть камеру так, чтобы север был вверху (высота и расстояние сохраняются). */
export function northUp(): void {
  const st = useShowcase.getState();
  const { pos, target } = camPose;
  const geo = geoOfComplex(st.complex);
  const [nx, nz] = northVec(geo.northDeg);
  const h = Math.max(1, Math.hypot(pos[0] - target[0], pos[2] - target[2]));
  st.set({ autoRotate: false });
  st.flyTo([target[0] - nx * h, pos[1], target[2] - nz * h], target);
}

export function Compass({ className, size = 84, fixedDeg, interactive = true }: { className?: string; size?: number; fixedDeg?: number; interactive?: boolean }) {
  const live = useShowcase((s) => s.compassDeg);
  const sunMode = useShowcase((s) => s.mode === 'sun');
  const deg = fixedDeg ?? live;
  const R = 50;
  const at = (a: number, r: number): [number, number] => [R + Math.sin((a * Math.PI) / 180) * r, R - Math.cos((a * Math.PI) / 180) * r];
  const letters: [string, number][] = [['С', 0], ['В', 90], ['Ю', 180], ['З', 270]];
  const body = (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      <circle cx={R} cy={R} r={47} fill="rgba(15,23,42,.78)" stroke="rgba(255,255,255,.28)" strokeWidth={1.5} />
      {Array.from({ length: 36 }, (_, i) => {
        const a = deg + i * 10;
        const [x1, y1] = at(a, 47);
        const [x2, y2] = at(a, i % 9 === 0 ? 40 : 43);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(255,255,255,.4)" strokeWidth={1} />;
      })}
      <polygon points={[at(deg, 36), at(deg + 150, 20), at(deg, 6), at(deg - 150, 20)].map((p) => p.join(',')).join(' ')} fill="#ef4444" opacity={0.95} />
      <polygon points={[at(deg + 180, 28), at(deg + 160, 14), at(deg, 6), at(deg - 160, 14)].map((p) => p.join(',')).join(' ')} fill="rgba(226,232,240,.85)" />
      {letters.map(([t, a]) => {
        const [x, y] = at(deg + a, 30.5);
        return (
          <text key={t} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={t === 'С' ? 15 : 11} fontWeight={800} fill={t === 'С' ? '#fecaca' : '#cbd5e1'}>
            {t}
          </text>
        );
      })}
    </svg>
  );
  return (
    <button
      type="button"
      onClick={interactive ? northUp : undefined}
      disabled={!interactive}
      aria-label="Компас: север — повернуть камеру севером вверх"
      title="Север вверху"
      data-testid="compass"
      data-angle={deg.toFixed(1)}
      className={clsx('glass relative rounded-full shadow-xl disabled:cursor-default', className)}
      style={{ width: size, height: size }}
    >
      {body}
      {sunMode && <SunDot deg={deg} size={size} />}
    </button>
  );
}

function SunDot({ deg, size }: { deg: number; size: number }) {
  const t = useSunTime();
  const a = ((deg + t.az) * Math.PI) / 180;
  const r = size * 0.47;
  return (
    <span
      data-testid="compass-sun"
      data-az={t.az.toFixed(1)}
      className="pointer-events-none absolute size-3.5 rounded-full bg-amber-300 shadow-[0_0_8px_3px_rgba(251,191,36,.7)] ring-1 ring-amber-100"
      style={{ left: size / 2 + Math.sin(a) * r - 7, top: size / 2 - Math.cos(a) * r - 7, opacity: t.alt > 0 ? 1 : 0.35 }}
    />
  );
}
