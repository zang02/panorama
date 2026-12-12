/* Паркинги: надземный, подземный и гостевой (геометрия как js/parking/*.js прототипа). */
import { memo, useMemo } from 'react';
import * as THREE from 'three';
import type { Building, Unit } from '../../api/client';
import { PARKING_LEVEL_H, PIVOT_Y, parkingCell, parkingDims, rotAngle } from '../../lib/layout';
import { scaleBoxUV } from '../../lib/textures';
import { Cells, type CellPlacement } from './Cells';
import { glassMaterial, trimMaterial, wallMaterial } from './materials';
import { PILL_SMALL, useLabel } from './labels';
import { RampMouth } from './ParkingXray';
import { parkingGeoOf } from '../../lib/layout';
import { stop } from './Residential';

type V3 = [number, number, number];

function Box({ size, pos, material, cast = true, rot, interactive = false }: { size: V3; pos: V3; material: THREE.Material; cast?: boolean; rot?: V3; interactive?: boolean }) {
  return (
    <mesh position={pos} rotation={rot} material={material} castShadow={cast} receiveShadow raycast={interactive ? undefined : () => null} onPointerMove={interactive ? stop : undefined} onClick={interactive ? stop : undefined}>
      <boxGeometry args={size} />
    </mesh>
  );
}

function ParkingImpl({ building: b, units }: { building: Building; units: Unit[] }) {
  const geo = parkingGeoOf(b);
  if (geo) return <RampMouth site={{ building: b, geo }} />;
  return <ParkingLegacy building={b} units={units} />;
}

function ParkingLegacy({ building: b, units }: { building: Building; units: Unit[] }) {
  const { w, d, type } = parkingDims(b);
  const wall = useMemo(() => wallMaterial('concrete', b.color ?? 0x9a9a92), [b.color]);
  const trim = useMemo(() => trimMaterial('concrete'), []);
  const glass = useMemo(() => glassMaterial('concrete'), []);
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.5 }), []);
  const asphalt = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x2f343b, roughness: 0.9 }), []);
  const ramp = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.9 }), []);
  const grass = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x4f7d45, roughness: 0.95 }), []);
  const booth = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.5 }), []);
  const barrier = useMemo(() => new THREE.MeshStandardMaterial({ color: 0xef4444 }), []);
  const lines = useMemo(() => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 }), []);

  const placements = useMemo<CellPlacement[]>(
    () => units.map((u) => {
      const c = parkingCell(b, u);
      return { position: [c.x, c.y, c.z], scale: [c.w, c.h, c.d] };
    }),
    [b, units],
  );

  const shellGeo = useMemo(() => {
    const hgt = b.floors * PARKING_LEVEL_H.above;
    return scaleBoxUV(new THREE.BoxGeometry(w, hgt, d), w, hgt, d);
  }, [b.floors, w, d]);
  useLabel(`p-${b.id}`, type === 'underground' ? { pos: [b.x + w / 2 - 2, PIVOT_Y + 4.2, b.z + d / 2 - 1.5], text: 'P ↓', className: PILL_SMALL, maxDist: 160 } : null);
  const hgt = b.floors * PARKING_LEVEL_H.above;
  const lh = PARKING_LEVEL_H.above;

  return (
    <group position={[b.x, PIVOT_Y, b.z]} rotation-y={rotAngle(b.rot)}>
      {type === 'above' && (
        <>
          <mesh geometry={shellGeo} material={wall} position={[0, hgt / 2 + 0.2, 0]} castShadow receiveShadow onPointerMove={stop} onClick={stop} />
          {Array.from({ length: b.floors }, (_, f) => (
            <Box key={f} size={[w - 1.2, 0.75, d + 0.1]} pos={[0, 0.2 + f * lh + lh * 0.55, 0]} material={dark} cast={false} />
          ))}
          <Box size={[w + 0.4, 0.3, d + 0.4]} pos={[0, hgt + 0.3, 0]} material={trim} />
          <Box size={[3, 0.2, 5]} pos={[-w / 2 + 1.5, 0.4, d / 2 + 3]} rot={[-0.2, 0, 0]} material={ramp} />
        </>
      )}
      {type === 'underground' && (
        <>
          <Box size={[w + 2, 0.3, d + 2]} pos={[0, 0.15, 0]} material={grass} cast={false} interactive />
          <Box size={[4, 2.6, 3]} pos={[w / 2 - 2, 1.3, d / 2 - 1.5]} material={glass} />
          <Box size={[3.4, 0.2, 6]} pos={[-w / 2 + 2, -0.6, d / 2 + 2]} rot={[0.28, 0, 0]} material={ramp} />
        </>
      )}
      {type === 'guest' && (
        <>
          <Box size={[w, 0.14, d]} pos={[0, 0.1, 0]} material={asphalt} cast={false} interactive />
          {units.map((u) => {
            const c = parkingCell(b, u);
            return (
              <mesh key={u.id} position={[c.x, 0.19, c.z]} rotation-x={-Math.PI / 2} material={lines} raycast={() => null}>
                <planeGeometry args={[2.4, 4.6]} />
              </mesh>
            );
          })}
          <Box size={[2, 2.4, 2]} pos={[-w / 2 - 1.5, 1.2, d / 2 - 1]} material={booth} />
          <Box size={[4, 0.15, 0.15]} pos={[-w / 2 + 2, 1.1, d / 2 - 1]} material={barrier} />
        </>
      )}
      <Cells building={b} units={units} placements={placements} noShadow={type !== 'above'} />
    </group>
  );
}

export const Parking = memo(ParkingImpl);
