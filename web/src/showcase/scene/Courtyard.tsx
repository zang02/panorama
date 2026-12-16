/* Благоустройство квартала с секционными корпусами: дворовые дорожки от входов подъездов, площадка у центра двора,
   тротуары вдоль фасадов, деревья. Всё в мировых координатах по geometry корпусов. */
import { memo, useMemo } from 'react';
import * as THREE from 'three';
import { applyPhoto, scaleBoxUV } from '../../lib/textures';
import type { Building } from '../../api/client';
import { PIVOT_Y, geoOf, rotAngle, rotY, toWorld, siteBounds } from '../../lib/layout';
import { hash01 } from './appearance';
import { Tree } from './Env';
import { useProfile } from '../../lib/quality';
import { useShowcase } from '../store';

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

function Strip({ a, b, w, y = 0.22, color = PATH }: { a: [number, number]; b: [number, number]; w: number; y?: number; color?: string }) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.1) return null;
  const geo = useMemo(() => scaleBoxUV(new THREE.BoxGeometry(w, 0.06, len), w, 0.06, len, 1), [w, len]);
  return (
    <mesh position={[(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2]} rotation-y={Math.atan2(dx, dz)} receiveShadow raycast={() => null} geometry={geo} material={color === WALK ? mats().walk : mats().path} />
  );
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

function CourtyardImpl() {
  const buildings = useShowcase((s) => s.buildings);
  const env = useShowcase((s) => s.env);
  const geoB = useMemo(() => buildings.filter((b) => geoOf(b)), [buildings]);
  const q = useMemo(() => siteBounds(buildings, []), [buildings]);
  const hubEnv = env.find((e) => e.type === 'courtyard');
  const hub: [number, number] = hubEnv ? [hubEnv.x, hubEnv.z] : [q.cx, q.cz];

  const strips = useMemo(() => {
    const out: { a: [number, number]; b: [number, number]; w: number; color?: string; y?: number }[] = [];
    for (const b of geoB) {
      const g = geoOf(b)!;
      // тротуар вдоль фасада со стороны города (front) и дворовая дорожка вдоль тыла (back)
      out.push({ a: world(b, -g.length / 2 - 1.5, g.depth / 2 + 2.6), b: world(b, g.length / 2 + 1.5, g.depth / 2 + 2.6), w: 3.4, color: WALK, y: 0.21 });
      out.push({ a: world(b, -g.length / 2 - 1.5, -g.depth / 2 - 2.2), b: world(b, g.length / 2 + 1.5, -g.depth / 2 - 2.2), w: 2.6, y: 0.22 });
      // от входа каждого подъезда — к центру двора: сначала по нормали, затем к узлу
      for (const e of g.entrances ?? []) {
        const cx = (e.from + e.to) / 2;
        const s0 = world(b, cx, -g.depth / 2 - 2.2);
        const [nx, nz] = rotY(0, -1, b.rot ?? 0);
        const t = (hub[0] - s0[0]) * nx + (hub[1] - s0[1]) * nz;
        if (t > 3) {
          const mid: [number, number] = [s0[0] + nx * t, s0[1] + nz * t];
          out.push({ a: s0, b: mid, w: 2.4, y: 0.23 });
          out.push({ a: mid, b: hub, w: 2.4, y: 0.23 });
        } else out.push({ a: s0, b: hub, w: 2.4, y: 0.23 });
      }
    }
    return out;
  }, [geoB, hub[0], hub[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  const density = useProfile().density; // на слабых устройствах деревьев меньше
  const trees = useMemo(() => {
    const out: [number, number, number][] = [];
    const step = 9;
    for (let x = q.minX - 8; x <= q.maxX + 8; x += step) {
      for (let z = q.minZ - 8; z <= q.maxZ + 8; z += step) {
        const jx = x + (hash01(`tx${x}:${z}`) - 0.5) * 6;
        const jz = z + (hash01(`tz${x}:${z}`) - 0.5) * 6;
        if (hash01(`tk${x}:${z}`) > 0.62) continue;
        if (geoB.some((b) => distToBuilding(b, jx, jz) < 6.5)) continue;
        if (env.some((e) => e.type !== 'courtyard' && Math.hypot(e.x - jx, e.z - jz) < 8)) continue;
        if (Math.hypot(hub[0] - jx, hub[1] - jz) < 7) continue;
        const inQuarter = jx > q.minX - 6 && jx < q.maxX + 6 && jz > q.minZ - 6 && jz < q.maxZ + 6;
        if (!inQuarter) continue;
        out.push([jx, PIVOT_Y, jz]);
      }
    }
    return out;
  }, [q, geoB, env, hub[0], hub[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  void rotAngle;
  return (
    <group>
      {strips.map((s, i) => <Strip key={i} {...s} />)}
      <mesh position={[hub[0], 0.22, hub[1]]} receiveShadow raycast={() => null}>
        <primitive object={hubGeo} attach="geometry" />
        <primitive object={mats().hub} attach="material" />
      </mesh>
      {trees.map((p, i) => hash01(`d${i}`) < density && <Tree key={i} position={p} scale={0.9 + hash01(`s${i}`) * 0.45} seed={i + 3} />)}
    </group>
  );
}

export const Courtyard = memo(CourtyardImpl);
