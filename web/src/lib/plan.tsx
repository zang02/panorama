/* Схемы квартир: планировка (как planSVG прототипа) и локатор «этаж × секция» на фасаде корпуса. */
import type { Building, Unit } from '../api/client';
import { STATUS } from './status';

type PlanRoom = [x: number, y: number, w: number, h: number, name: string];

const LAYOUTS: Record<number, PlanRoom[]> = {
  1: [[0, 0, 70, 58, 'Комната'], [70, 0, 50, 38, 'Кухня'], [70, 38, 50, 52, 'С/у'], [0, 58, 70, 32, 'Прихожая']],
  2: [[0, 0, 58, 50, 'Спальня'], [58, 0, 62, 50, 'Гостиная'], [0, 50, 40, 40, 'Кухня'], [40, 50, 40, 40, 'Холл'], [80, 50, 40, 40, 'С/у']],
  3: [[0, 0, 40, 46, 'Спальня'], [40, 0, 40, 46, 'Спальня'], [80, 0, 40, 46, 'Гостиная'], [0, 46, 40, 44, 'Кухня'], [40, 46, 40, 44, 'Холл'], [80, 46, 40, 44, 'С/у']],
  4: [[0, 0, 40, 44, 'Спальня'], [40, 0, 44, 44, 'Гостиная'], [84, 0, 36, 44, 'Спальня'], [0, 44, 36, 46, 'Кухня'], [36, 44, 30, 46, 'С/у'], [66, 44, 54, 46, 'Мастер']],
};
const STUDIO: PlanRoom[] = [[0, 0, 84, 62, 'Студия'], [84, 0, 36, 40, 'С/у'], [84, 40, 36, 50, 'Кухня'], [0, 62, 84, 28, 'Прихожая']];

const WALL = '#6366f1';
const TXT = '#94a3b8';

export function PlanSVG({ unit, className = '' }: { unit: Pick<Unit, 'category' | 'rooms'>; className?: string }) {
  const cls = `w-full rounded-lg bg-black/30 ${className}`;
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
  const cols = building.perFloor;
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
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-lg bg-black/30" role="img" aria-label={`${building.name}: этаж ${unit.floor}, секция ${unit.idx + 1}`}>
      {cells}
      <text x={W / 2} y={H - 5} textAnchor="middle" fontSize="7" fill="#64748b">
        {building.name}: этаж {unit.floor}, секция {unit.idx + 1}
      </text>
    </svg>
  );
}
