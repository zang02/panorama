/* Благоустройство дворов: дорожки от входов подъездов, площадка у центра двора, тротуары вдоль фасадов, деревья.
   У ЖК с очередями каждая очередь — свой двор (квадрат); у «Авроры» — один двор на весь квартал. Рампа паркинга лежит
   во дворе и в проезде квадрата: дорожки и деревья обходят её, чтобы проём и стенки рампы оставались видны.
   Соседние ЖК района (variant="neighbor") — только покрытия и деревья, без дорожек от входов. */
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyPhoto, scaleBoxUV } from '../../lib/textures';
import type { Building, EnvObject } from '../../api/client';
import { PIVOT_Y, geoOf, rotAngle, rotY, toWorld, siteBounds } from '../../lib/layout';
import { findParkings } from '../../lib/parking';
import { phasesOf } from '../../lib/phases';
import { hash01 } from './appearance';
import { useProfile } from '../../lib/quality';
import { useShowcase } from '../store';
import { parkToWorld } from './ParkingXray';

const PATH = '#cfc9bb';
const WALK = '#c9c6bd';

/** Общие материалы двора: фото-текстуры (брусчатка дорожек, бетонные тротуары, плитка площадки) поверх прежних цветов. */
let MATS: { path: THREE.MeshStandardMaterial; walk: THREE.MeshStandardMaterial; hub: THREE.MeshStandardMaterial } | null = null;
const mats = () => (MATS ??= {
  path: applyPhoto(new THREE.MeshStandardMaterial({ color: PATH, roughness: 0.95 }), 'paving-grey', { tint: 0.3 }),
  walk: applyPhoto(new THREE.MeshStandardMaterial({ color: WALK, roughness: 0.95 }), 'concrete-rough', { tint: 0.4 }),
  hub: applyPhoto(new THREE.MeshStandardMaterial({ color: PATH, roughness: 0.95 }), 'tiles-sand', { tint: 0.2 }),
});

const hubGeo = (() => {
  const g = new THREE.CylinderGeometry(6.5, 6.5, 0.06, 40);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 13, uv.getY(i) * 13); // UV в метрах
  return g;
})();

interface Strip { a: [number, number]; b: [number, number]; w: number; walk?: boolean; y: number }

/** Полоса покрытия в мировых координатах: бокс с UV в метрах, уже повёрнутый и поставленный на место. */
function stripGeo(s: Strip): THREE.BufferGeometry | null {
  const dx = s.b[0] - s.a[0];
  const dz = s.b[1] - s.a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.1) return null;
  const g = scaleBoxUV(new THREE.BoxGeometry(s.w, 0.06, len), s.w, 0.06, len, 1);
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(dx, dz)).setPosition((s.a[0] + s.b[0]) / 2, s.y, (s.a[1] + s.b[1]) / 2));
  return g;
}

/** Точка в системе корпуса → мировые x, z. */
const world = (b: Building, x: number, z: number): [number, number] => {
  const p = toWorld(b, [x, 0, z]);
  return [p[0], p[2]];
};

/** Расстояние от точки до прямоугольника корпуса (в плане, с учётом поворота); внутри — 0. */
function distToBuilding(b: Building, wx: number, wz: number): number {
  const g = geoOf(b);
  if (!g) return Infinity;
  const [lx, lz] = rotY(wx - b.x, wz - b.z, -(b.rot ?? 0) * 1);
  return Math.hypot(Math.max(0, Math.abs(lx) - g.length / 2), Math.max(0, Math.abs(lz) - g.depth / 2));
}

interface Rect { x0: number; x1: number; z0: number; z1: number }
const inRect = (r: Rect, x: number, z: number, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;

/** Рампы паркингов в мировых координатах (проём в земле): их не закрывают ни дорожки, ни деревья. */
export function rampRects(buildings: Building[]): Rect[] {
  return findParkings(buildings).map(({ building: b, geo }) => {
    const r = geo.ramp;
    const pts = [parkToWorld(b, r.x0, r.z0), parkToWorld(b, r.x1, r.z0), parkToWorld(b, r.x1, r.z1), parkToWorld(b, r.x0, r.z1)];
    return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])) };
  });
}

interface Quarter { key: string; buildings: Building[]; bounds: ReturnType<typeof siteBounds>; hub: [number, number] }

/** Дворы ЖК: по очереди — свой квадрат и своя площадка (courtyard внутри квадрата); без очередей — один на весь квартал. */
export function quartersOf(buildings: Building[], env: EnvObject[]): Quarter[] {
  const geoB = buildings.filter((b) => geoOf(b));
  if (!geoB.length) return [];
  const phases = phasesOf(buildings);
  const groups: [string, Building[]][] = phases.length
    ? phases.map((p) => [p, geoB.filter((b) => b.phase === p)] as [string, Building[]])
    : [['', geoB]];
  return groups.filter(([, l]) => l.length).map(([key, list]) => {
    const bounds = siteBounds(list, []);
    const yards = env.filter((e) => e.type === 'courtyard');
    const own = phases.length ? yards.find((e) => e.x > bounds.minX && e.x < bounds.maxX && e.z > bounds.minZ && e.z < bounds.maxZ) : yards[0];
    return { key, buildings: list, bounds, hub: own ? ([own.x, own.z] as [number, number]) : ([bounds.cx, bounds.cz] as [number, number]) };
  });
}

/** Деревья одним набором инстансов: ствол и две кроны (цвет листвы — по инстансу). */
function Trees({ items, cast }: { items: [number, number, number, number][]; cast: boolean }) {
  const trunk = useRef<THREE.InstancedMesh>(null);
  const crownA = useRef<THREE.InstancedMesh>(null);
  const crownB = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => ({ trunk: new THREE.CylinderGeometry(0.14, 0.2, 1.2, 7), crown: new THREE.IcosahedronGeometry(1.1, 1) }), []);
  const mat = useMemo(() => ({ trunk: new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.8 }), leaf: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }) }), []);
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    const greens = [0x2f7d37, 0x3f8f45, 0x276b30];
    items.forEach(([x, z, sc, seed], i) => {
      d.rotation.set(0, 0, 0);
      d.position.set(x, PIVOT_Y + 0.6 * sc, z);
      d.scale.setScalar(sc);
      d.updateMatrix();
      trunk.current?.setMatrixAt(i, d.matrix);
      d.position.set(x, PIVOT_Y + 1.9 * sc, z);
      d.scale.set(sc, sc * 1.15, sc);
      d.updateMatrix();
      crownA.current?.setMatrixAt(i, d.matrix);
      d.position.set(x + 0.55 * sc, PIVOT_Y + 1.45 * sc, z + 0.2 * sc);
      d.scale.setScalar(0.7 * sc);
      d.updateMatrix();
      crownB.current?.setMatrixAt(i, d.matrix);
      col.set(greens[Math.floor(hash01(`lf${seed}`) * greens.length)]);
      crownA.current?.setColorAt(i, col);
      crownB.current?.setColorAt(i, col);
    });
    for (const m of [trunk.current, crownA.current, crownB.current]) {
      if (!m) continue;
      m.count = items.length;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
    invalidate();
  }, [items]);
  if (!items.length) return null;
  const n = items.length;
  return (
    <>
      <instancedMesh ref={trunk} args={[geo.trunk, mat.trunk, n]} frustumCulled={false} castShadow={cast} raycast={() => null} />
      <instancedMesh ref={crownA} args={[geo.crown, mat.leaf, n]} frustumCulled={false} castShadow={cast} raycast={() => null} />
      <instancedMesh ref={crownB} args={[geo.crown, mat.leaf, n]} frustumCulled={false} castShadow={cast} raycast={() => null} />
    </>
  );
}

function CourtyardImpl({ buildings, env, variant = 'active' }: { buildings: Building[]; env: EnvObject[]; variant?: 'active' | 'neighbor' }) {
  const quarters = useMemo(() => quartersOf(buildings, env), [buildings, env]);
  const ramps = useMemo(() => rampRects(buildings), [buildings]);
  const neighbor = variant === 'neighbor';
  const phased = useMemo(() => phasesOf(buildings).length > 0, [buildings]);

  const geos = useMemo(() => {
    const walk: THREE.BufferGeometry[] = [];
    const path: THREE.BufferGeometry[] = [];
    const crossesRamp = (a: [number, number], b: [number, number], w: number) => {
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        if (ramps.some((r) => inRect(r, x, z, w / 2 + 1))) return true;
      }
      return false;
    };
    const put = (s: Strip) => {
      if (crossesRamp(s.a, s.b, s.w)) return;
      const g = stripGeo(s);
      if (g) (s.walk ? walk : path).push(g);
    };
    for (const q of quarters) {
      for (const b of q.buildings) {
        const g = geoOf(b)!;
        // тротуар вдоль фасада со стороны города (front) и дворовая дорожка вдоль тыла (back)
        put({ a: world(b, -g.length / 2 - 1.5, g.depth / 2 + 2.6), b: world(b, g.length / 2 + 1.5, g.depth / 2 + 2.6), w: 3.4, walk: true, y: 0.21 });
        put({ a: world(b, -g.length / 2 - 1.5, -g.depth / 2 - 2.2), b: world(b, g.length / 2 + 1.5, -g.depth / 2 - 2.2), w: 2.6, y: 0.22 });
        if (neighbor) continue;
        // от входа каждого подъезда — к центру двора: сначала по нормали, затем к узлу
        for (const e of g.entrances ?? []) {
          const cx = (e.from + e.to) / 2;
          const s0 = world(b, cx, -g.depth / 2 - 2.2);
          const [nx, nz] = rotY(0, -1, b.rot ?? 0);
          const t = (q.hub[0] - s0[0]) * nx + (q.hub[1] - s0[1]) * nz;
          if (t > 3) {
            const mid: [number, number] = [s0[0] + nx * t, s0[1] + nz * t];
            put({ a: s0, b: mid, w: 2.4, y: 0.23 });
            put({ a: mid, b: q.hub, w: 2.4, y: 0.23 });
          } else put({ a: s0, b: q.hub, w: 2.4, y: 0.23 });
        }
      }
    }
    const merge = (l: THREE.BufferGeometry[]) => (l.length ? mergeGeometries(l, false) : null);
    return { walk: merge(walk), path: merge(path) };
  }, [quarters, ramps, neighbor]);

  const density = useProfile().density; // на слабых устройствах деревьев меньше
  const trees = useMemo(() => {
    const out: [number, number, number, number][] = [];
    const step = phased ? 8 : 9;
    let k = 0;
    for (const q of quarters) {
      const bd = q.bounds;
      const m = phased ? 0 : 8;
      for (let x = bd.minX - m; x <= bd.maxX + m; x += step) {
        for (let z = bd.minZ - m; z <= bd.maxZ + m; z += step) {
          const jx = x + (hash01(`tx${x}:${z}`) - 0.5) * 6;
          const jz = z + (hash01(`tz${x}:${z}`) - 0.5) * 6;
          if (hash01(`tk${x}:${z}`) > (neighbor ? 0.3 : phased ? 0.5 : 0.62)) continue;
          if (q.buildings.some((b) => distToBuilding(b, jx, jz) < 6.5)) continue;
          if (env.some((e) => e.type !== 'courtyard' && Math.hypot(e.x - jx, e.z - jz) < (e.type === 'gate' || e.type === 'fence' ? 4 : 8))) continue;
          if (env.some((e) => e.type === 'guest_parking' && Math.abs((jx - e.x) * Math.cos(rotAngle(e.rot)) - (jz - e.z) * Math.sin(rotAngle(e.rot))) < (e.w ?? 60) / 2 + 1.5 && Math.abs((jx - e.x) * Math.sin(rotAngle(e.rot)) + (jz - e.z) * Math.cos(rotAngle(e.rot))) < (e.d ?? 11) / 2 + 1.5)) continue; // гостевые парковки
          if (ramps.some((r) => inRect(r, jx, jz, 3))) continue;
          if (Math.hypot(q.hub[0] - jx, q.hub[1] - jz) < 7) continue;
          const inQuarter = jx > bd.minX - (phased ? 0 : 6) && jx < bd.maxX + (phased ? 0 : 6) && jz > bd.minZ - (phased ? 0 : 6) && jz < bd.maxZ + (phased ? 0 : 6);
          if (!inQuarter) continue;
          if (hash01(`d${k++}`) >= density) continue;
          out.push([jx, jz, 0.9 + hash01(`s${k}`) * 0.45, k]);
        }
      }
    }
    return out;
  }, [quarters, env, ramps, phased, neighbor, density]);

  const rec = !neighbor;
  return (
    <group>
      {geos.path && <mesh geometry={geos.path} material={mats().path} receiveShadow={rec} raycast={() => null} />}
      {geos.walk && <mesh geometry={geos.walk} material={mats().walk} receiveShadow={rec} raycast={() => null} />}
      {quarters.map((q) => (
        <mesh key={q.key} position={[q.hub[0], 0.22, q.hub[1]]} receiveShadow={rec} raycast={() => null}>
          <primitive object={hubGeo} attach="geometry" />
          <primitive object={mats().hub} attach="material" />
        </mesh>
      ))}
      <Trees items={trees} cast={!neighbor} />
    </group>
  );
}

const CourtyardMemo = memo(CourtyardImpl);

/** Двор активного ЖК (данные — из стора). */
export function Courtyard() {
  const buildings = useShowcase((s) => s.buildings);
  const env = useShowcase((s) => s.env);
  return <CourtyardMemo buildings={buildings} env={env} />;
}

export { CourtyardMemo as YardsOf };
