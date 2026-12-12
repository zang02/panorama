/* Секционный корпус (контракт 1.2): статика из sectional.ts + интерактивные окна квартир (Cells). */
import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Building, Unit } from '../../api/client';
import { MATERIALS, PIVOT_Y, rotAngle, type BuildingGeometry } from '../../lib/layout';
import { Cells, type CellPlacement } from './Cells';
import { glassMaterial, wallMaterial } from './materials';
import { buildSectional } from './sectional';

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

function SectionalImpl({ building: b, geo, units }: { building: Building; geo: BuildingGeometry; units: Unit[] }) {
  const model = useMemo(() => buildSectional(geo, units), [geo, units]);
  useEffect(() => () => {
    const { panes: _p, ...geos } = model;
    Object.values(geos).forEach((g) => g.dispose());
  }, [model]);

  const m = MATERIALS[b.material] ?? MATERIALS.glass;
  const wall = useMemo(() => wallMaterial(b.material, b.color), [b.material, b.color]);
  const base = useMemo(() => {
    const mat = wallMaterial(b.material, b.color);
    mat.color.lerp(new THREE.Color(m.trim), 0.5);
    return mat;
  }, [b.material, b.color, m.trim]);
  const trim = useMemo(() => new THREE.MeshStandardMaterial({ color: new THREE.Color(m.trim).lerp(new THREE.Color(0xf2efe8), 0.62), roughness: 0.6, metalness: 0.05 }), [m.trim]);
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x151c27, roughness: 0.35, metalness: 0.3 }), []);
  const glass = useMemo(() => glassMaterial(b.material, 0.55), [b.material]);
  const roof = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.95 }), []);
  const signs = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x222222 }), []);

  const placements = useMemo<CellPlacement[]>(() => model.panes.map((p) => ({ position: p.position, scale: p.scale })), [model]);
  const owners = useMemo(() => model.panes.map((p) => p.unit), [model]);

  return (
    <group position={[b.x, PIVOT_Y, b.z]} rotation-y={rotAngle(b.rot)}>
      {/* оболочки перекрывают лучи к окнам за корпусом, чтобы клик не «проваливался» сквозь здание */}
      <mesh geometry={model.wall} material={wall} castShadow receiveShadow onPointerMove={stop} onClick={stop} />
      <mesh geometry={model.base} material={base} castShadow receiveShadow onPointerMove={stop} onClick={stop} />
      <mesh geometry={model.trim} material={trim} castShadow receiveShadow raycast={() => null} />
      <mesh geometry={model.roof} material={roof} receiveShadow raycast={() => null} />
      <mesh geometry={model.dark} material={dark} raycast={() => null} />
      <mesh geometry={model.signs} material={signs} raycast={() => null} />
      <mesh geometry={model.glass} material={glass} raycast={() => null} />
      <Cells building={b} units={units} placements={placements} owners={owners} />
    </group>
  );
}

export const SectionalBuilding = memo(SectionalImpl);
