/* Жилой корпус: каркас, фасадные ячейки квартир (инстансинг), первый этаж коммерции. */
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate } from '@react-three/fiber';
import type { Building, Unit } from '../../api/client';
import { PIVOT_Y, geoOf, residentialCell, rotAngle } from '../../lib/layout';
import { SectionalBuilding } from './SectionalBuilding';
import { Cells, type CellPlacement } from './Cells';
import { buildResidential } from './geometry';
import { glassMaterial, trimMaterial, wallMaterial } from './materials';

export const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

type P = CellPlacement;
const dummy = new THREE.Object3D();

/** Статичные инстансы одного вида (рамы, балконы…): без событий, цвет — материал. */
function Instances({ placements, material, cast = false }: { placements: P[]; material: THREE.Material; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    placements.forEach((p, i) => {
      dummy.position.set(...p.position);
      dummy.scale.set(...p.scale);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [placements]);
  useEffect(() => () => geo.dispose(), [geo]);
  if (!placements.length) return null;
  return <instancedMesh ref={ref} args={[geo, material, placements.length]} frustumCulled={false} castShadow={cast} raycast={() => null} />;
}

function ResidentialImpl({ building: b, units }: { building: Building; units: Unit[] }) {
  const geo = useMemo(() => buildResidential(b), [b]);
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);

  const wall = useMemo(() => wallMaterial(b.material, b.color), [b.material, b.color]);
  const trim = useMemo(() => trimMaterial(b.material), [b.material]);
  const glass = useMemo(() => glassMaterial(b.material), [b.material]);
  const door = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x101722, metalness: 0.4, roughness: 0.2 }), []);
  const balustrade = useMemo(() => glassMaterial(b.material, 0.4), [b.material]);

  const cells = useMemo(() => units.map((u) => residentialCell(b, u)), [b, units]);
  const windows = useMemo<P[]>(
    () => cells.map((c) => ({ position: [c.x, c.y, c.winZ], scale: [c.winW, c.winH, c.winD] })),
    [cells],
  );
  const frames = useMemo<P[]>(() => cells.map((c) => ({ position: [c.x, c.y, c.z - 0.12], scale: [c.uw, c.uh, 0.18] })), [cells]);
  const mullions = useMemo<P[]>(() => cells.map((c) => ({ position: [c.x, c.y, c.winZ + 0.02], scale: [0.07, c.winH, 0.52] })), [cells]);
  const slabs = useMemo<P[]>(
    () => cells.filter((c) => !c.isComm).map((c) => ({ position: [c.x, c.y - c.uh / 2 + 0.1, c.z + 0.5], scale: [c.uw * 0.78, 0.14, 0.9] })),
    [cells],
  );
  const rails = useMemo<P[]>(
    () => cells.filter((c) => !c.isComm).map((c) => ({ position: [c.x, c.y - c.uh / 2 + 0.42, c.z + 0.92], scale: [c.uw * 0.78, 0.6, 0.05] })),
    [cells],
  );
  const signs = useMemo<P[]>(
    () => cells.filter((c) => c.isComm).map((c) => ({ position: [c.x, c.y + c.uh / 2 + 0.1, c.z + 0.1], scale: [c.uw * 0.9, 0.5, 0.1] })),
    [cells],
  );

  return (
    <group position={[b.x, PIVOT_Y, b.z]} rotation-y={rotAngle(b.rot)}>
      {/* оболочки перекрывают лучи к ячейкам за корпусом, чтобы клик не «проваливался» сквозь здание */}
      <mesh geometry={geo.wall} material={wall} castShadow receiveShadow onPointerMove={stop} onClick={stop} />
      <mesh geometry={geo.trim} material={trim} castShadow receiveShadow onPointerMove={stop} onClick={stop} />
      <mesh geometry={geo.glass} material={glass} raycast={() => null} />
      <mesh geometry={geo.door} material={door} raycast={() => null} />
      <Instances placements={frames} material={trim} cast />
      <Instances placements={slabs} material={trim} cast />
      <Instances placements={rails} material={balustrade} />
      <Instances placements={signs} material={trim} />
      <Cells building={b} units={units} placements={windows} />
      <Instances placements={mullions} material={trim} />
    </group>
  );
}

const ResidentialLegacy = memo(ResidentialImpl);

/** Корпус с geometry (контракт 1.2) строится из секций, без неё — сетка прототипа. */
export function Residential({ building, units }: { building: Building; units: Unit[] }) {
  const geo = geoOf(building);
  return geo ? <SectionalBuilding building={building} geo={geo} units={units} /> : <ResidentialLegacy building={building} units={units} />;
}
