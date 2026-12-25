/* Машины на улицах и у объектов района: Kenney Car Kit, один InstancedMesh на модель, размеры по каталогу набора. */
import { Suspense, memo, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { useQuery } from '@tanstack/react-query';
import { ZHK3D, type CarPlacement as CarBase } from '../../lib/zhk3d';
import { LIFTED } from './Env';
import { PIVOT_Y } from '../../lib/layout';

type CarPlacement = CarBase & { lift?: number };
import { CAR_TINTS, hashStr } from '../../lib/parking';
import { siteStreets } from '../../lib/context';
import { neighborBuildings, neighborEnv } from '../../lib/district';
import { ModelBoundary } from './ModelBoundary';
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
      dummy.position.set(c.x, 0.06 + (c.lift ?? 0), c.z);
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
  const neighbors = useShowcase((s) => s.neighbors);
  const density = useProfile().density;
  const groups = useMemo(() => {
    if (!cat || !ZHK3D || !complexId) return [];
    const st = siteStreets(buildings, env, neighborBuildings(neighbors));
    // район: внешние улицы идут вдоль всего района; одиночный ЖК — 150 м в обе стороны от центра
    const halfX = neighbors.length ? (st.bounds.maxX - st.bounds.minX) / 2 + 20 : 150;
    const halfZ = neighbors.length ? (st.bounds.maxZ - st.bounds.minZ) / 2 + 20 : 150;
    const streets = [
      ...st.roads.zs.map((z) => ({ x0: st.bounds.cx - halfX, x1: st.bounds.cx + halfX, z0: z - 4.5, z1: z + 4.5, dir: 'x' as const })),
      ...st.roads.xs.map((x) => ({ x0: x - 4.5, x1: x + 4.5, z0: st.bounds.cz - halfZ, z1: st.bounds.cz + halfZ, dir: 'z' as const })),
    ];
    const avoid = env.filter((e) => e.type === 'stop').map((e) => ({ x: e.x, z: e.z, r: 8 }));
    const all: CarPlacement[] = [...ZHK3D.streetCars(streets, hashStr(complexId), cat, { avoid, max: Math.max(16, Math.round((neighbors.length ? 120 : 60) * density)) })];
    const sectional = buildings.some((b) => !!b.geometry);
    for (const e of [...env, ...neighborEnv(env, neighbors)]) {
      if (!ZHK3D.handles(e.type)) continue;
      const lift = sectional && LIFTED.has(e.type) ? PIVOT_Y : 0; // машины в карманах малых улиц стоят на приподнятом покрытии
      for (const c of ZHK3D.envCars(e, envCatalog, cat)) all.push(lift ? { ...c, lift } : c);
    }
    // район: машин много (улицы, карманы вдоль малых улиц) — оставляем ограниченный детерминированный набор
    const CAP = 130;
    const kept = neighbors.length && all.length > CAP ? [...all].sort((p, q) => hashStr(`${p.x.toFixed(1)},${p.z.toFixed(1)}`) - hashStr(`${q.x.toFixed(1)},${q.z.toFixed(1)}`)).slice(0, Math.max(40, Math.round(CAP * density))) : all;
    const by = new Map<string, CarPlacement[]>();
    for (const c of kept) {
      if (!cat.models[c.model]) continue;
      const l = by.get(c.model);
      if (l) l.push(c);
      else by.set(c.model, [c]);
    }
    return [...by.entries()].map(([k, items]) => ({ k, items, model: cat.models[k] }));
  }, [cat, buildings, env, neighbors, envCatalog, complexId, density]);
  return (
    <>
      {groups.map((g) => (
        <Suspense key={g.k} fallback={null}>
          <ModelBoundary><Group file={g.model.file} scale={g.model.scale} items={g.items} /></ModelBoundary>
        </Suspense>
      ))}
    </>
  );
}

export const Fleet = memo(FleetImpl);
