/* Подсветка объекта в 3D: контур и мягкое свечение вокруг ячейки при наведении и выборе. */
import { useMemo } from 'react';
import * as THREE from 'three';
import type { Building, Unit } from '../../api/client';
import { PIVOT_Y, geoOf, parkingCell, residentialCell, rotAngle } from '../../lib/layout';
import { unitSpanBoxes } from './sectional';
import { SELECT_COLOR, STATUS } from '../../lib/status';
import { useShowcase } from '../store';

function cellBox(b: Building, u: Unit): { pos: [number, number, number]; size: [number, number, number] } {
  if (b.kind === 'parking') {
    const c = parkingCell(b, u);
    return { pos: [c.x, c.y, c.z], size: [c.w, c.h, c.d] };
  }
  const c = residentialCell(b, u);
  return { pos: [c.x, c.y, c.winZ], size: [c.winW, c.winH, c.winD] };
}

type Box = { pos: [number, number, number]; size: [number, number, number] };

function boxesOf(b: Building, u: Unit): Box[] {
  const g = geoOf(b);
  if (g && u.category !== 'parking') {
    const list = unitSpanBoxes(g, u);
    if (list.length) return list;
  }
  return [cellBox(b, u)];
}

function MarkerBox({ box, kind, glow, color, underground }: { box: Box; kind: 'hover' | 'selected'; glow: string; color: string; underground: boolean }) {
  const { pos, size } = box;
  const grow = kind === 'selected' ? 0.34 : 0.2;
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0] + grow, size[1] + grow, size[2] + grow)), [size, grow]);
  return (
    <group position={pos}>
      <lineSegments geometry={edges} renderOrder={10} raycast={() => null}>
        <lineBasicMaterial color={color} transparent opacity={kind === 'selected' ? 1 : 0.95} depthTest={!underground} />
      </lineSegments>
      <mesh renderOrder={9} raycast={() => null}>
        <boxGeometry args={[size[0] + grow, size[1] + grow, size[2] + grow * 0.5]} />
        <meshBasicMaterial color={glow} transparent opacity={kind === 'selected' ? 0.22 : 0.16} depthWrite={false} depthTest={!underground} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  );
}

/** Подсветка квартиры: по рамке на каждый участок её фасада (угловая — на двух фасадах). */
function Marker({ unit, kind }: { unit: Unit; kind: 'hover' | 'selected' }) {
  const b = useShowcase((s) => s.buildings.find((x) => x.id === unit.buildingId));
  const boxes = useMemo(() => (b ? boxesOf(b, unit) : []), [b, unit]);
  const underground = b?.kind === 'parking' && b.ptype === 'underground';
  const color = kind === 'selected' ? SELECT_COLOR : '#ffffff';
  const glow = kind === 'selected' ? SELECT_COLOR : STATUS[unit.status].color;
  if (!b) return null;
  return (
    <group position={[b.x, PIVOT_Y, b.z]} rotation-y={rotAngle(b.rot)} data-testid="marker">
      {boxes.map((bx, i) => <MarkerBox key={i} box={bx} kind={kind} glow={glow} color={color} underground={!!underground} />)}
    </group>
  );
}

export function Markers() {
  const hoverId = useShowcase((s) => s.hoverId);
  const selectedId = useShowcase((s) => s.selectedId);
  const hovered = useShowcase((s) => (hoverId ? s.unitById.get(hoverId) : undefined));
  const selected = useShowcase((s) => (selectedId ? s.unitById.get(selectedId) : undefined));
  return (
    <>
      {selected && <Marker key={`s${selected.id}`} unit={selected} kind="selected" />}
      {hovered && hovered.id !== selectedId && <Marker key={`h${hovered.id}`} unit={hovered} kind="hover" />}
    </>
  );
}
