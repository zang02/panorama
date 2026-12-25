/* Террасы как часть квартиры: область наведения и касания, подсветка цветом статуса при фильтре террас, наведении и выборе. */
import { useMemo } from 'react';
import * as THREE from 'three';
import type { Unit } from '../../api/client';
import type { BuildingGeometry } from '../../lib/layout';
import { isTouchEvent, markUnitTap } from '../../lib/input';
import { STATUS } from '../../lib/status';
import { useShowcase } from '../store';

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const unitEdges = new THREE.EdgesGeometry(unitBox);
const PAD = 0.06;

function Mark({ unit, position, scale }: { unit: Unit; position: [number, number, number]; scale: [number, number, number] }) {
  const hover = useShowcase((s) => s.hoverId === unit.id);
  const selected = useShowcase((s) => s.selectedId === unit.id);
  const match = useShowcase((s) => s.filters.terraces.length > 0 && s.matchIds.has(unit.id));
  const setHover = useShowcase((s) => s.setHover);
  const tapUnit = useShowcase((s) => s.tapUnit);
  const wv = useShowcase((s) => s.windowView !== null);
  const on = !wv && (hover || selected || match);
  const color = selected ? '#818cf8' : unit.status === 'sold' ? '#51607a' : STATUS[unit.status].color;
  return (
    <group position={position} scale={scale}>
      <mesh
        geometry={unitBox}
        renderOrder={2}
        userData={{ terraceOf: unit.id }}
        onPointerMove={(e) => { if (isTouchEvent(e)) return; e.stopPropagation(); setHover(unit.id, { x: e.clientX, y: e.clientY }); }}
        onPointerOut={(e) => { if (!isTouchEvent(e)) setHover(null); }}
        onClick={(e) => { if (e.delta > 5) return; e.stopPropagation(); markUnitTap(); tapUnit(unit.id); }}
      >
        {/* невидимая область остаётся доступной для луча: видимость отключает материал, а не меш */}
        <meshBasicMaterial color={color} transparent opacity={hover || selected ? 0.45 : 0.32} depthWrite={false} visible={on} toneMapped={false} />
      </mesh>
      {on && <lineSegments geometry={unitEdges} renderOrder={2} raycast={() => null}><lineBasicMaterial color={color} transparent opacity={0.95} toneMapped={false} /></lineSegments>}
    </group>
  );
}

export function TerraceMarks({ geo, units }: { geo: BuildingGeometry; units: Unit[] }) {
  const marks = useMemo(() => units.filter((u) => u.terrace).map((u) => {
    const t = u.terrace!, sec = geo.sections.find((s) => s.index === u.section)!;
    const xs = t.plan.map((p) => p[0]), zs = t.plan.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const y = t.kind === 'roof' ? sec.height + 0.25 : t.kind === 'garden' ? 0 : (sec.floorY?.[u.floor - 1] ?? geo.groundFloorHeight + (u.floor - 2) * geo.floorHeight) + 0.02;
    const h = t.kind === 'garden' ? 1.8 : 1.35;
    return { u, position: [(x0 + x1) / 2, y + h / 2, (z0 + z1) / 2] as [number, number, number], scale: [x1 - x0 + 2 * PAD, h, z1 - z0 + 2 * PAD] as [number, number, number] };
  }), [geo, units]);
  return <>{marks.map((m) => <Mark key={m.u.id} unit={m.u} position={m.position} scale={m.scale} />)}</>;
}
