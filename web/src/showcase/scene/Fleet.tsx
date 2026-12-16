/* Машины на улицах и у объектов района: Kenney Car Kit, один InstancedMesh на модель, размеры по каталогу набора. */
import { Suspense, memo, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { useQuery } from '@tanstack/react-query';
import { ZHK3D, type CarPlacement } from '../../lib/zhk3d';
import { CAR_TINTS, hashStr } from '../../lib/parking';
import { siteStreets } from '../../lib/context';
import { useShowcase } from '../store';
import { mergeCarScene } from './ParkingXray';
import { serverUrl } from '../../lib/base';
import { useProfile } from '../../lib/quality';

export interface CarCatalog {
  use: Record<string, string[]>;
  models: Record<string, { file: string; scale: [number, number, number] }>;
}

export function useCarCatalog() {
  return useQuery({
    queryKey: ['car-catalog'],
    staleTime: Infinity,
    queryFn: async (): Promise<CarCatalog | null> => {
      try {
        const r = await fetch(serverUrl('/static/models/kenney-car-kit/catalog.json'));
        return r.ok ? ((await r.json()) as CarCatalog) : null;
      } catch {
        return null;
      }
    },
  });
}

const dummy = new THREE.Object3D();
const tmp = new THREE.Color();

function Group({ file, scale, items }: { file: string; scale: [number, number, number]; items: CarPlacement[] }) {
  const gltf = useGLTF(serverUrl(`/static/models/kenney-car-kit/${file}`));
  const part = useMemo(() => mergeCarScene(gltf.scene), [gltf.scene]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m || !part) return;
    items.forEach((c, i) => {
      dummy.position.set(c.x, 0.06, c.z);
      dummy.rotation.set(0, (c.rot * Math.PI) / 180, 0);
      dummy.scale.set(...scale);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      tmp.set(CAR_TINTS[hashStr(`${c.x.toFixed(1)},${c.z.toFixed(1)}`) % CAR_TINTS.length]);
      m.setColorAt(i, tmp);
    });
    m.count = items.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    invalidate();
  }, [items, part, scale]);
  if (!part) return null;
  return <instancedMesh ref={ref} args={[part.geometry, part.material, Math.max(1, items.length)]} frustumCulled={false} castShadow raycast={() => null} />;
}

function FleetImpl() {
  const cat = useCarCatalog().data;
  const buildings = useShowcase((s) => s.buildings);
  const env = useShowcase((s) => s.env);
  const envCatalog = useShowcase((s) => s.envCatalog);
  const complexId = useShowcase((s) => s.complexId);
  const density = useProfile().density;
  const groups = useMemo(() => {
    if (!cat || !ZHK3D || !complexId) return [];
    const st = siteStreets(buildings, env);
    const half = 150;
    const streets = [
      ...st.roads.zs.map((z) => ({ x0: st.bounds.cx - half, x1: st.bounds.cx + half, z0: z - 4.5, z1: z + 4.5, dir: 'x' as const })),
      ...st.roads.xs.map((x) => ({ x0: x - 4.5, x1: x + 4.5, z0: st.bounds.cz - half, z1: st.bounds.cz + half, dir: 'z' as const })),
    ];
    const avoid = env.filter((e) => e.type === 'stop').map((e) => ({ x: e.x, z: e.z, r: 8 }));
    const all: CarPlacement[] = [...ZHK3D.streetCars(streets, hashStr(complexId), cat, { avoid, max: Math.max(16, Math.round(60 * density)) })];
    for (const e of env) if (ZHK3D.handles(e.type)) all.push(...ZHK3D.envCars(e, envCatalog, cat));
    const by = new Map<string, CarPlacement[]>();
    for (const c of all) {
      if (!cat.models[c.model]) continue;
      const l = by.get(c.model);
      if (l) l.push(c);
      else by.set(c.model, [c]);
    }
    return [...by.entries()].map(([k, items]) => ({ k, items, model: cat.models[k] }));
  }, [cat, buildings, env, envCatalog, complexId, density]);
  return (
    <>
      {groups.map((g) => (
        <Suspense key={g.k} fallback={null}>
          <Group file={g.model.file} scale={g.model.scale} items={g.items} />
        </Suspense>
      ))}
    </>
  );
}

export const Fleet = memo(FleetImpl);
