/* Схемы квартир: планировка (как planSVG прототипа) и локатор «этаж × секция» на фасаде корпуса. */
import { terraces } from './terraces';
import type { Building, FinishId, Unit } from '../api/client';
import { STATUS } from './status';
import { canonUnit, loggiaIndex, planBox, roomPlan, windowLayout } from './sections';
import { formatNumber } from './format';

type PlanRoom = [x: number, y: number, w: number, h: number, name: string];

const LAYOUTS: Record<number, PlanRoom[]> = {
  1: [[0, 0, 70, 58, 'Комната'], [70, 0, 50, 38, 'Кухня'], [70, 38, 50, 52, 'С/у'], [0, 58, 70, 32, 'Прихожая']],
  2: [[0, 0, 58, 50, 'Спальня'], [58, 0, 62, 50, 'Гостиная'], [0, 50, 40, 40, 'Кухня'], [40, 50, 40, 40, 'Холл'], [80, 50, 40, 40, 'С/у']],
  3: [[0, 0, 40, 46, 'Спальня'], [40, 0, 40, 46, 'Спальня'], [80, 0, 40, 46, 'Гостиная'], [0, 46, 40, 44, 'Кухня'], [40, 46, 40, 44, 'Холл'], [80, 46, 40, 44, 'С/у']],
  4: [[0, 0, 40, 44, 'Спальня'], [40, 0, 44, 44, 'Гостиная'], [84, 0, 36, 44, 'Спальня'], [0, 44, 36, 46, 'Кухня'], [36, 44, 30, 46, 'С/у'], [66, 44, 54, 46, 'Мастер']],
};
const STUDIO: PlanRoom[] = [[0, 0, 84, 62, 'Студия'], [84, 0, 36, 40, 'С/у'], [84, 40, 36, 50, 'Кухня'], [0, 62, 84, 28, 'Прихожая']];

const WALL = '#6366f1';

/** Оформление плана по отделке: черновая — бетон, предчистовая — белые стены и серая стяжка, чистовая — паркет и плитка в санузле. */
const WET = /с\/у|санузел|ванн/i;
function finishLook(finish: FinishId | null | undefined, name: string) {
  if (!finish) return { fill: '#0a0f1e', wall: WALL, text: TXT, outer: '#c7d2fe' };
  if (finish === 'rough') return { fill: '#8d8f8c', wall: '#52544f', text: '#1f2937', outer: '#3f413c' };
  if (finish === 'whitebox') return { fill: '#c9ccd1', wall: '#ffffff', text: '#334155', outer: '#ffffff' };
  return { fill: WET.test(name) ? 'url(#fin-tile)' : 'url(#fin-parquet)', wall: '#f8fafc', text: '#1e293b', outer: '#f8fafc' };
}
function FinishDefs() {
  return (
    <defs>
      <pattern id="fin-parquet" width="1.2" height="1.2" patternUnits="userSpaceOnUse">
        <rect width="1.2" height="1.2" fill="#b98a56" />
        <rect width="0.6" height="1.2" fill="#a97a47" />
        <line x1="0.6" y1="0" x2="0.6" y2="1.2" stroke="#8a5f33" strokeWidth="0.05" />
        <line x1="0" y1="0.6" x2="0.6" y2="0.6" stroke="#8a5f33" strokeWidth="0.05" />
      </pattern>
      <pattern id="fin-tile" width="0.8" height="0.8" patternUnits="userSpaceOnUse">
        <rect width="0.8" height="0.8" fill="#bcd6de" />
        <path d="M0 0H0.8V0.8" fill="none" stroke="#e6f1f4" strokeWidth="0.06" />
      </pattern>
    </defs>
  );
}
const TXT = '#94a3b8';

/** Планировка по реальному контуру квартиры (поле plan): комнаты, окна на фасадах, лоджия, вход со стороны коридора. */
function RealPlanSVG({ unit: src, className, finish }: { unit: Pick<Unit, 'category' | 'rooms' | 'plan' | 'side' | 'facade' | 'idx' | 'corner' | 'depth'> & Partial<Pick<Unit, 'terrace' | 'kitchen'>>; className: string; finish?: FinishId | null }) {
  const unit = canonUnit(src);
  const box = planBox(unit)!;
  const { w, d } = box;
  const through = unit.side === 'through';
  const facadeBottom = unit.side !== 'back'; // front и through: фасад front внизу плана (z растёт вниз)
  const comm = unit.category === 'commercial';
  // черновая: межкомнатных перегородок нет
  const open = finish === 'rough' && !comm;
  const full = comm ? null : roomPlan(unit, w, d);
  const plan = full && open ? { ...full, rooms: [] as typeof full.rooms, doors: [] as typeof full.doors } : full;
  const ter = unit.terrace, tz = ter && ter.kind !== 'roof' ? ter.depth : 0;
  // доли: u — вдоль фасада, v — от фасада (0) ко входу (1); у квартир на двор план повёрнут на 180°, как в 3D-виде
  const flip = !facadeBottom && !through;
  const rooms = open ? [{ u0: 0, u1: 1, v0: 0, v1: 1, name: 'Без перегородок' }] : plan ? plan.rooms.map(([x0, z0, x1, z1, name]) => ({ u0: (flip ? w - x1 : x0) / w, u1: (flip ? w - x0 : x1) / w, v0: 1 - z1 / d, v1: 1 - z0 / d, name })) : [{ u0: 0, u1: 1, v0: 0, v1: 1, name: 'Торговый зал' }];
  const px = (x: number) => (flip ? w - x : x), py = (z: number) => (flip ? d - z : z);
  const pad = 2.2;
  const Y = (v: number) => (facadeBottom ? d * (1 - v) : d * v);
  const span = unit.facade?.find((f) => f.side === 'front' || f.side === 'back');
  const fw = span ? span.to - span.from : w;
  const lay = windowLayout(fw);
  const logI = comm || unit.toret || (ter && ter.kind !== 'roof') || unit.idx === undefined ? null : loggiaIndex(unit as Pick<Unit, 'rooms' | 'idx' | 'side' | 'category'>, fw);
  const endWin = unit.facade?.find((f) => f.side === 'start' || f.side === 'end');
  const WIN = '#38bdf8';
  const winRects: React.ReactNode[] = [];
  const faces = through ? [0, d] : [facadeBottom ? d : 0];
  faces.forEach((fy, fi) => {
    if (comm) {
      winRects.push(<line key={`s${fi}`} x1={0.3} x2={w - 0.3} y1={fy} y2={fy} stroke={WIN} strokeWidth={0.5} />);
      return;
    }
    full!.windows(through && fi === 0 ? 0 : d).map(([a, b]) => ({ c: px((a + b) / 2), h: (b - a) / 2 })).forEach(({ c, h }, k) => winRects.push(<line key={`${fi}-${k}`} x1={c - h} x2={c + h} y1={fy} y2={fy} stroke={WIN} strokeWidth={0.5} />));
  });
  if (endWin) {
    const x = endWin.side === 'start' ? 0 : w;
    const ew = windowLayout(endWin.to - endWin.from);
    const baseZ = facadeBottom ? 0 : 0;
    ew.centers.forEach((c, k) => {
      const y = facadeBottom ? d - c - baseZ : c;
      winRects.push(<line key={`e${k}`} x1={x} x2={x} y1={y - ew.w / 2} y2={y + ew.w / 2} stroke={WIN} strokeWidth={0.5} />);
    });
  }
  const ldir = facadeBottom ? 1 : -1;
  return (
    <svg viewBox={`${-pad} ${-pad - (facadeBottom ? 0 : tz)} ${w + pad * 2} ${d + tz + pad * 2 + 1.6}`} className={className} style={{ maxHeight: 300 }} role="img" aria-label="Планировка по контуру квартиры" data-testid="plan-real" data-finish={finish ?? ''}>
      {finish && <FinishDefs />}
      {ter && tz > 0 && (() => {
        const xs = ter.plan.map((q) => q[0]), tw = Math.max(...xs) - Math.min(...xs), tx = (w - tw) / 2, ty = facadeBottom ? d : -tz;
        const label = `${terraces().SHORT[ter.kind]} ${String(ter.area).replace('.', ',')} м²`, fs = Math.min(0.75, tw / (label.length * 0.56));
        return (
          <g data-testid="plan-terrace" data-kind={ter.kind}>
            <rect x={tx} y={ty} width={tw} height={tz} fill={ter.hedge ? '#24452a' : '#5a4632'} stroke={ter.hedge ? '#5b9a4a' : '#b98f66'} strokeWidth={ter.hedge ? 0.45 : 0.16} />
            <text x={w / 2} y={ty + tz / 2 + fs * 0.35} textAnchor="middle" fontSize={fs} fill="#e6f6df" fontWeight={600}>{label}</text>
          </g>
        );
      })()}
      {rooms.map((r) => {
        const look = finishLook(finish, r.name);
        const x = r.u0 * w, rw = (r.u1 - r.u0) * w;
        const y0 = Y(r.v0), y1 = Y(r.v1);
        const y = Math.min(y0, y1), rh = Math.abs(y1 - y0);
        const fs = Math.max(0.36, Math.min(0.85, rw / (r.name.length * 0.62), rh * 0.3));
        return (
          <g key={r.name + r.u0 + r.v0}>
            <rect x={x} y={y} width={rw} height={rh} fill={look.fill} stroke={look.wall} strokeWidth={finish ? 0.22 : 0.14} />
            <text x={x + rw / 2} y={y + rh / 2 + fs * 0.35} textAnchor="middle" fontSize={fs} fill={look.text} fontWeight={finish ? 700 : 400}>{r.name}</text>
          </g>
        );
      })}
      {plan?.doors.map((dr) => {
        const to = plan.rooms[dr.b], alongX = dr.axis === 'x', half = dr.w / 2 - (dr.open ? 0.08 : 0);
        const look = finishLook(finish, 'Коридор');
        const pt = (t: number, o: number): [number, number] => (alongX ? [px(dr.c + t), py(dr.fixed + o)] : [px(dr.fixed + o), py(dr.c + t)]);
        const [a, b] = [pt(-half, 0), pt(half, 0)];
        const mid = alongX ? (to[1] + to[3]) / 2 : (to[0] + to[2]) / 2;
        const o = (mid > dr.fixed ? 1 : -1) * (to[4] === 'С/у' ? -1 : 1) * dr.w;
        const leaf = pt(-half, o);
        return (
          <g key={`d${dr.a}-${dr.b}`} data-door={dr.open ? 'open' : 'door'}>
            <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={look.fill} strokeWidth={0.3} />
            {!dr.open && <path d={`M${a[0]} ${a[1]}L${leaf[0]} ${leaf[1]}A${dr.w} ${dr.w} 0 0 ${o > 0 === alongX ? 0 : 1} ${b[0]} ${b[1]}`} fill="none" stroke={finish ? look.text : '#a5b4fc'} strokeWidth={0.07} />}
          </g>
        );
      })}
      <rect x={0} y={0} width={w} height={d} fill="none" stroke={finishLook(finish, '').outer} strokeWidth={0.34} />
      {winRects}
      {logI !== null && span && (
        <rect x={lay.centers[logI] - lay.w / 2 - 0.45} y={facadeBottom ? d : -1.3} width={lay.w + 0.9} height={1.3} fill="none" stroke="#a5b4fc" strokeWidth={0.14} strokeDasharray="0.4 0.3" />
      )}
      {through && full?.entrance && <rect x={(full.entrance.wall === 'x1' ? w : 0) - 0.2} y={full.entrance.c - 0.45} width={0.4} height={0.9} fill="#f59e0b" />}
      {!through && !comm && <rect x={px(full?.entrance?.c ?? w * 0.2) - 0.45} y={facadeBottom ? -0.2 : d - 0.2} width={0.9} height={0.4} fill="#f59e0b" />}
      <text x={w / 2} y={d + (ldir > 0 ? (logI !== null ? 3.4 : 2.1) : 2.1) + (facadeBottom ? 0 : 0)} textAnchor="middle" fontSize={0.8} fill="#64748b">{formatNumber(w, 1)} × {formatNumber(d, 1)} м{unit.side === 'through' ? ' · окна на две стороны' : unit.toret ? ' · окна на торец' : ''}</text>
    </svg>
  );
}

export function PlanSVG({ unit, className = '', finish }: { unit: Pick<Unit, 'category' | 'rooms'> & Partial<Pick<Unit, 'plan' | 'side' | 'facade' | 'idx' | 'corner' | 'depth'>>; className?: string; finish?: FinishId | null }) {
  const cls = `w-full rounded-lg bg-black/30 ${className}`;
  if (unit.category !== 'parking' && planBox(unit)) return <RealPlanSVG unit={unit as never} className={cls} finish={unit.category === 'apartment' ? finish : null} />;
  if (unit.category === 'parking') {
    return (
      <svg viewBox="-2 -2 124 74" className={cls} role="img" aria-label="Схема машино-места">
        <rect x="8" y="8" width="104" height="54" fill="#0a0f1e" stroke={WALL} strokeWidth="1.2" />
        <rect x="40" y="18" width="40" height="34" fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="4,3" />
        <text x="60" y="38" textAnchor="middle" fontSize="8" fill={TXT}>Машино-место</text>
      </svg>
    );
  }
  if (unit.category === 'commercial') {
    return (
      <svg viewBox="-2 -2 124 74" className={cls} role="img" aria-label="Схема помещения">
        <rect x="6" y="6" width="108" height="58" fill="#0a0f1e" stroke="#e2e8f0" strokeWidth="2" />
        <line x1="12" y1="62" x2="108" y2="62" stroke="#38bdf8" strokeWidth="3" />
        <text x="60" y="30" textAnchor="middle" fontSize="8" fill="#e2e8f0">Торговый зал</text>
        <text x="60" y="52" textAnchor="middle" fontSize="6.5" fill="#38bdf8">Витрина, вход с улицы</text>
      </svg>
    );
  }
  const rooms = unit.rooms === 0 ? STUDIO : (LAYOUTS[unit.rooms] ?? LAYOUTS[2]);
  return (
    <svg viewBox="-2 -2 124 94" className={cls} role="img" aria-label="Планировка квартиры">
      {rooms.map(([x, y, w, h, name]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width={w} height={h} fill="#0a0f1e" stroke={WALL} strokeWidth="1.2" />
          <text x={x + w / 2} y={y + h / 2 + 2} textAnchor="middle" fontSize="6" fill={TXT}>{name}</text>
        </g>
      ))}
    </svg>
  );
}

/** Схема фасада корпуса: где на нём квартира (этаж × секция). */
export function LocatorSVG({ building, units, unit }: { building: Building; units: Unit[]; unit: Unit }) {
  const cols = building.perFloor ?? 1;
  const rows = building.floors;
  const cw = Math.max(4, Math.min(22, Math.floor(300 / cols)));
  const ch = Math.max(3, Math.min(12, Math.floor(150 / rows)));
  const W = cols * cw + 40;
  const H = rows * ch + 26;
  const at = new Map<string, Unit>();
  for (const u of units) if (u.buildingId === building.id) at.set(`${u.floor}:${u.idx}`, u);
  const step = rows > 24 ? 5 : 1;
  const cells: React.ReactNode[] = [];
  for (let f = rows; f >= 1; f--) {
    const y = (rows - f) * ch + 4;
    if (f % step === 0 || f === 1 || f === unit.floor) {
      cells.push(<text key={`t${f}`} x={16} y={y + ch - 1.5} textAnchor="end" fontSize={Math.min(7, ch)} fill="#64748b">{f}</text>);
    }
    for (let i = 0; i < cols; i++) {
      const un = at.get(`${f}:${i}`);
      const sel = un?.id === unit.id;
      const fill = sel ? '#6366f1' : un ? (un.category === 'commercial' ? '#475569' : STATUS[un.status].color) : '#1e293b';
      cells.push(
        <rect key={`${f}-${i}`} x={20 + i * cw} y={y} width={cw - 1.5} height={ch - 1.5} rx={1.2} fill={fill}
          opacity={sel ? 1 : un ? 0.5 : 0.15} stroke={sel ? '#fff' : undefined} strokeWidth={sel ? 1.2 : 0} />,
      );
    }
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-lg bg-black/30" role="img" aria-label={`${building.name}: этаж ${unit.floor}, секция ${unit.section ?? unit.idx + 1}`}>
      {cells}
      <text x={W / 2} y={H - 5} textAnchor="middle" fontSize="7" fill="#64748b">
        {building.name}: этаж {unit.floor}, секция {unit.section ?? unit.idx + 1}
      </text>
    </svg>
  );
}
