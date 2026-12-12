/* Режим «Паркинг»: прозрачный квартал и подземные уровни — плиты, стены, колонны, проезды, рампы, лифты, места и машины. */
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate, type ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { mergeBufferGeometries as mergeGeometries } from 'three-stdlib';
import type { Building, EnvObject, ParkingGeometry, Unit } from '../../api/client';
import { ENV_TYPES, geoOf, rotAngle } from '../../lib/layout';
import { CAR_TINTS, carFor, carYaw, floorYOf, innerRampUp, spotRect, trenchPolygon, type ParkingSite } from '../../lib/parking';
import { STATUS } from '../../lib/status';
import { useShowcase } from '../store';
import { PILL_SMALL, useLabel } from './labels';
import { useCarCatalog } from './Fleet';

export const LEVEL_GAP = 8;
const CARS_SET = 'kenney-car-kit';

/** Смещение уровня по Y при раздвижке: чем глубже уровень, тем ниже. */
export const levelOffset = (level: number, explode: boolean) => (explode ? -(level - 1) * LEVEL_GAP : 0);

/** Локальные координаты паркинга → мировые x, z. */
export function parkToWorld(b: Pick<Building, 'x' | 'z' | 'rot'>, x: number, z: number): [number, number] {
  const a = rotAngle(b.rot);
  return [b.x + x * Math.cos(a) + z * Math.sin(a), b.z - x * Math.sin(a) + z * Math.cos(a)];
}

const noRay = () => null;

/* ---------- прозрачный квартал ---------- */

const ghostMat = new THREE.MeshBasicMaterial({ color: '#8fb0d8', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
const edgeMat = new THREE.LineBasicMaterial({ color: '#6f94c4', transparent: true, opacity: 0.55 });

function GhostBox({ size, pos, rot }: { size: [number, number, number]; pos: [number, number, number]; rot?: number }) {
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(...size)), [size[0], size[1], size[2]]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group position={pos} rotation-y={rot ?? 0}>
      <mesh material={ghostMat} raycast={noRay} renderOrder={5}><boxGeometry args={size} /></mesh>
      <lineSegments geometry={edges} material={edgeMat} raycast={noRay} renderOrder={6} />
    </group>
  );
}

function GhostBuilding({ b }: { b: Building }) {
  const g = geoOf(b);
  if (!g) return null;
  return (
    <group position={[b.x, 0, b.z]} rotation-y={rotAngle(b.rot)}>
      {g.sections.map((s) => (
        <GhostBox key={s.index} size={[s.x1 - s.x0, s.height, g.depth]} pos={[(s.x0 + s.x1) / 2, s.height / 2, 0]} />
      ))}
    </group>
  );
}

function GhostEnv({ e }: { e: EnvObject }) {
  const cfg = ENV_TYPES[e.type];
  if (!cfg || e.type === 'courtyard' || e.type === 'installation') return null;
  const w = e.w ?? cfg.w;
  const d = e.d ?? cfg.d;
  const h = e.floors ? e.floors * 3.2 : cfg.h;
  if (e.type === 'alley' || e.type === 'park' || e.type === 'sports' || e.type === 'playground') return null;
  return <GhostBox size={[w, h, d]} pos={[e.x, h / 2, e.z]} rot={rotAngle(e.rot)} />;
}

export function GhostQuarter() {
  const buildings = useShowcase((s) => s.buildings);
  const env = useShowcase((s) => s.env);
  return (
    <>
      {buildings.filter((b) => b.kind === 'residential').map((b) => <GhostBuilding key={b.id} b={b} />)}
      {env.map((e) => <GhostEnv key={e.id} e={e} />)}
    </>
  );
}

/* ---------- конструкции уровня ---------- */

function useMat(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const m = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...opts }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => m.dispose(), [m]);
  return m;
}

const rectBox = (r: { x0: number; x1: number; z0: number; z1: number }) => ({
  size: [r.x1 - r.x0, r.z1 - r.z0] as [number, number],
  cx: (r.x0 + r.x1) / 2,
  cz: (r.z0 + r.z1) / 2,
});

const dummy = new THREE.Object3D();

/** Стрелки и осевая разметка проездов: instanced плоские фигуры. */
function Markings({ geo, y }: { geo: ParkingGeometry; y: number }) {
  const arrowRef = useRef<THREE.InstancedMesh>(null);
  const dashRef = useRef<THREE.InstancedMesh>(null);
  const arrows = useMemo(() => {
    const out: { x: number; z: number; yaw: number }[] = [];
    const dashes: { x: number; z: number; alongZ: boolean }[] = [];
    for (const a of geo.aisles) {
      const w = a.x1 - a.x0;
      const d = a.z1 - a.z0;
      const alongZ = d > w;
      const len = alongZ ? d : w;
      const n = Math.max(1, Math.floor(len / 14));
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + (i + 0.5) * (len / n);
        const cx = (a.x0 + a.x1) / 2;
        const cz = (a.z0 + a.z1) / 2;
        // две полосы: одна вперёд, другая назад
        if (alongZ) {
          out.push({ x: cx - 1.5, z: cz + t, yaw: Math.PI }, { x: cx + 1.5, z: cz + t, yaw: 0 });
        } else {
          out.push({ x: cx + t, z: cz - 1.5, yaw: Math.PI / 2 }, { x: cx + t, z: cz + 1.5, yaw: -Math.PI / 2 });
        }
      }
      const nd = Math.floor(len / 3);
      for (let i = 0; i < nd; i++) {
        const t = -len / 2 + (i + 0.5) * (len / nd);
        dashes.push({ x: (a.x0 + a.x1) / 2 + (alongZ ? 0 : t), z: (a.z0 + a.z1) / 2 + (alongZ ? t : 0), alongZ });
      }
    }
    return { arrows: out, dashes };
  }, [geo.aisles]);
  const arrowGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 1.3); s.lineTo(0.9, 0.2); s.lineTo(0.3, 0.2); s.lineTo(0.3, -1.3); s.lineTo(-0.3, -1.3); s.lineTo(-0.3, 0.2); s.lineTo(-0.9, 0.2); s.closePath();
    const g = new THREE.ShapeGeometry(s);
    g.rotateX(-Math.PI / 2); // форма в XZ, острие — к +Z? ShapeGeometry: +y → -z после поворота
    g.rotateY(Math.PI);
    return g;
  }, []);
  useLayoutEffect(() => {
    const a = arrowRef.current;
    if (a) {
      arrows.arrows.forEach((p, i) => {
        dummy.position.set(p.x, y + 0.02, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        a.setMatrixAt(i, dummy.matrix);
      });
      a.instanceMatrix.needsUpdate = true;
    }
    const d = dashRef.current;
    if (d) {
      arrows.dashes.forEach((p, i) => {
        dummy.position.set(p.x, y + 0.02, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.alongZ ? 0.14 : 1.4, 1, p.alongZ ? 1.4 : 0.14);
        dummy.updateMatrix();
        d.setMatrixAt(i, dummy.matrix);
      });
      d.instanceMatrix.needsUpdate = true;
    }
    invalidate();
  }, [arrows, y, arrowGeo]);
  return (
    <>
      <instancedMesh ref={arrowRef} args={[arrowGeo, undefined, Math.max(1, arrows.arrows.length)]} raycast={noRay} frustumCulled={false}>
        <meshBasicMaterial color="#e8edf3" transparent opacity={0.85} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={dashRef} args={[undefined, undefined, Math.max(1, arrows.dashes.length)]} raycast={noRay} frustumCulled={false}>
        <planeGeometry args={[1, 1]} onUpdate={(g) => g.rotateX(-Math.PI / 2)} />
        <meshBasicMaterial color="#f5c542" transparent opacity={0.8} />
      </instancedMesh>
    </>
  );
}

function Columns({ geo, y }: { geo: ParkingGeometry; y: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const mat = useMat('#cfd3d9', { roughness: 0.7 });
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    geo.columns.forEach((c, i) => {
      dummy.position.set(c[0], y + geo.clear / 2, c[1]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(geo.columnSize, geo.clear, geo.columnSize);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [geo, y]);
  return (
    <instancedMesh ref={ref} args={[undefined, mat, Math.max(1, geo.columns.length)]} raycast={noRay} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
    </instancedMesh>
  );
}

function Level({ site, level, y }: { site: ParkingSite; level: number; y: number }) {
  const { geo } = site;
  const w = geo.width;
  const d = geo.depth;
  const slab = useMat('#8d9299', { transparent: true, opacity: 0.55, depthWrite: false });
  const wall = useMat('#9aa6b8', { transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const asphalt = useMat('#454a52', { transparent: true, opacity: 0.9 });
  const tech = useMat('#6b6f76');
  const stair = useMat('#d2b377');
  const lift = useMat('#6366f1', { transparent: true, opacity: 0.88 });
  const h = geo.levelHeight;
  const t = geo.wall;
  return (
    <group position={[0, y, 0]}>
      <mesh position={[0, -0.15, 0]} material={slab} raycast={noRay} renderOrder={1}><boxGeometry args={[w + 2 * t, 0.3, d + 2 * t]} /></mesh>
      {/* стены по контуру */}
      <mesh position={[0, h / 2, -d / 2 - t / 2]} material={wall} raycast={noRay} renderOrder={4}><boxGeometry args={[w + 2 * t, h, t]} /></mesh>
      <mesh position={[0, h / 2, d / 2 + t / 2]} material={wall} raycast={noRay} renderOrder={4}><boxGeometry args={[w + 2 * t, h, t]} /></mesh>
      <mesh position={[-w / 2 - t / 2, h / 2, 0]} material={wall} raycast={noRay} renderOrder={4}><boxGeometry args={[t, h, d]} /></mesh>
      <mesh position={[w / 2 + t / 2, h / 2, 0]} material={wall} raycast={noRay} renderOrder={4}><boxGeometry args={[t, h, d]} /></mesh>
      {geo.aisles.map((a, i) => {
        const r = rectBox(a);
        return <mesh key={i} position={[r.cx, 0.012, r.cz]} rotation-x={-Math.PI / 2} material={asphalt} raycast={noRay} renderOrder={2}><planeGeometry args={r.size} /></mesh>;
      })}
      {geo.tech.map((a, i) => {
        const r = rectBox(a);
        return <mesh key={i} position={[r.cx, 0.02, r.cz]} rotation-x={-Math.PI / 2} material={tech} raycast={noRay}><planeGeometry args={r.size} /></mesh>;
      })}
      <Markings geo={geo} y={0} />
      <Columns geo={geo} y={0} />
      {geo.stairs.map((a, i) => {
        const r = rectBox(a);
        return <mesh key={i} position={[r.cx, geo.clear / 2, r.cz]} material={stair} raycast={noRay}><boxGeometry args={[r.size[0], geo.clear, r.size[1]]} /></mesh>;
      })}
      {geo.lifts.map((a) => {
        const r = rectBox(a);
        return <mesh key={a.label} position={[r.cx, geo.clear / 2, r.cz]} material={lift} raycast={noRay}><boxGeometry args={[r.size[0], geo.clear, r.size[1]]} /></mesh>;
      })}
      {/* внутренняя рампа вниз на следующий уровень */}
      {geo.innerRamps.filter((r) => r.from === level).map((r, i) => {
        const dy = floorYOf(geo, r.to) - floorYOf(geo, r.from);
        return <InnerRamp key={i} geo={geo} ramp={r} drop={dy} gap={0} />;
      })}
    </group>
  );
}

/** Наклонная плита между уровнями; drop — перепад (отрицательный) от верха рампы. */
function InnerRamp({ geo, ramp, drop, gap }: { geo: ParkingGeometry; ramp: ParkingGeometry['innerRamps'][number]; drop: number; gap: number }) {
  const mat = useMat('#3a3f46');
  const up = innerRampUp(geo, ramp);
  const len = ramp.z1 - ramp.z0;
  const dy = drop - gap;
  const ang = Math.atan2(Math.abs(dy), len);
  const sign = up === 'z0' ? 1 : -1;
  const r = rectBox(ramp);
  const slopeLen = Math.hypot(len, dy);
  return (
    <mesh position={[r.cx, dy / 2 + 0.02, r.cz]} rotation-x={sign * ang} material={mat} raycast={noRay} renderOrder={3}>
      <boxGeometry args={[r.size[0], 0.2, slopeLen]} />
    </mesh>
  );
}

/* ---------- наружная рампа и портал ---------- */

function OuterRamp({ site }: { site: ParkingSite }) {
  const { geo } = site;
  const r = geo.ramp;
  const mat = useMat('#3a3f46');
  const wallMat = useMat('#a9afb8');
  const frame = useMat('#c9ced6');
  const end = r.side === 'end';
  const len = r.length;
  const depth = r.depth;
  const y1 = floorYOf(geo, 1);
  const wallShape = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, y1); s.lineTo(len, 0); s.lineTo(len, 0.9); s.lineTo(0, 0.9); s.closePath();
    return s;
  }, [len, y1]);
  const ang = Math.atan2(-y1, len);
  const zc = (r.z0 + r.z1) / 2;
  const edge = end ? geo.width / 2 : -geo.width / 2;
  const p = r.portal;
  const pw = p.z1 - p.z0;
  const px = end ? (p.x0 + p.x1) / 2 : (p.x0 + p.x1) / 2;
  useLabel(`ramp-${site.building.id}`, (() => {
    const [wx, wz] = parkToWorld(site.building, (end ? r.x1 : r.x0) + (end ? 3 : -3), zc);
    return { pos: [wx, 3.4, wz], text: 'Въезд', className: PILL_SMALL, maxDist: 400 };
  })());
  return (
    <>
      <group position={[edge, 0, zc]} rotation-y={end ? 0 : Math.PI}>
        <mesh position={[len / 2, y1 / 2 - 0.1, 0]} rotation-z={ang} material={mat} raycast={noRay} renderOrder={3}>
          <boxGeometry args={[Math.hypot(len, -y1), 0.25, r.width]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[0, 0, s * (r.width / 2 + 0.15)]} material={wallMat} raycast={noRay}>
            <extrudeGeometry args={[wallShape, { depth: 0.3, bevelEnabled: false }]} />
          </mesh>
        )).map((m, i) => <group key={i} position={[0, 0, i === 0 ? -0.15 : -0.15]}>{m}</group>)}
      </group>
      {/* портал: рамка из двух стоек и перемычки над въездом */}
      <group position={[px, 0, (p.z0 + p.z1) / 2]} rotation-y={0}>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[0, 1.6, (s * (pw - 0.4)) / 2]} material={frame} raycast={noRay}><boxGeometry args={[(p.x1 - p.x0) * 0.35, 3.2, 0.4]} /></mesh>
        ))}
        <mesh position={[0, 3.2, 0]} material={frame} raycast={noRay}><boxGeometry args={[(p.x1 - p.x0) * 0.35, 0.4, pw]} /></mesh>
      </group>
      <group visible={false} position={[0, -depth, 0]} />
    </>
  );
}

/* ---------- места и машины ---------- */

const SPOT_BASE = Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, new THREE.Color(v.color)])) as Record<Unit['status'], THREE.Color>;
const DIM = new THREE.Color('#2a3140');
const WHITE = new THREE.Color('#ffffff');
const SEL = new THREE.Color('#818cf8');
const tmpC = new THREE.Color();

function spotColor(u: Unit, matched: boolean, hover: boolean, selected: boolean, out: THREE.Color) {
  out.copy(SPOT_BASE[u.status]);
  if (!matched) out.lerp(DIM, 0.78);
  if (hover) out.lerp(WHITE, 0.45);
  if (selected) out.copy(SEL);
  return out;
}

function Spots({ site, spots, explode }: { site: ParkingSite; spots: Unit[]; explode: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const matchIds = useShowcase((s) => s.matchIds);
  const hoverId = useShowcase((s) => s.hoverId);
  const selectedId = useShowcase((s) => s.selectedId);
  const setHover = useShowcase((s) => s.setHover);
  const select = useShowcase((s) => s.select);
  const openPlan = useShowcase((s) => s.openParkingPlan);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.88, toneMapped: false }), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    spots.forEach((u, i) => {
      const r = spotRect(u);
      if (!r) return;
      dummy.position.set(r.cx, floorYOf(site.geo, u.floor) + levelOffset(u.floor, explode) + 0.04, r.cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(r.w - 0.14, 0.06, r.d - 0.14);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.count = spots.length;
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    invalidate();
  }, [spots, site, explode]);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    spots.forEach((u, i) => m.setColorAt(i, spotColor(u, matchIds.has(u.id), u.id === hoverId, u.id === selectedId, tmpC)));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    invalidate();
  }, [spots, matchIds, hoverId, selectedId]);
  const idOf = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId === undefined ? undefined : spots[e.instanceId]);
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, mat, Math.max(1, spots.length)]}
      frustumCulled={false}
      renderOrder={7}
      onPointerMove={(e) => {
        const u = idOf(e);
        if (!u) return;
        e.stopPropagation();
        setHover(u.id, { x: e.clientX, y: e.clientY });
      }}
      onPointerOut={() => setHover(null)}
      onClick={(e) => {
        const u = idOf(e);
        if (!u || e.delta > 5) return;
        e.stopPropagation();
        select(u.id);
        openPlan(u.floor, u.id);
      }}
    >
      <boxGeometry args={[1, 1, 1]} />
    </instancedMesh>
  );
}

function useCarCatalogLocal() {
  return useCarCatalog();
}

/** Склеивает все меши модели в одну геометрию: центр по x/z, низ на y = 0. */
export function mergeCarScene(scene: THREE.Object3D): { geometry: THREE.BufferGeometry; material: THREE.Material } | null {
  scene.updateWorldMatrix(true, true);
  const geos: THREE.BufferGeometry[] = [];
  let material: THREE.Material | null = null;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (g.index) g = g.toNonIndexed();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    geos.push(g);
    material ??= Array.isArray(m.material) ? m.material[0] : m.material;
  });
  if (!geos.length || !material) return null;
  const geometry = mergeGeometries(geos, false);
  if (!geometry) return null;
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox!;
  geometry.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  return { geometry, material: (material as THREE.Material).clone() };
}

interface CarItem {
  u: Unit;
  tint: number;
}

function CarGroup({ file, scale, items, site, explode }: { file: string; scale: [number, number, number]; items: CarItem[]; site: ParkingSite; explode: boolean }) {
  const gltf = useGLTF(`/static/models/${CARS_SET}/${file}`);
  const part = useMemo(() => mergeCarScene(gltf.scene), [gltf.scene]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const matchIds = useShowcase((s) => s.matchIds);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m || !part) return;
    items.forEach(({ u, tint }, i) => {
      const r = spotRect(u);
      if (!r) return;
      dummy.position.set(r.cx, floorYOf(site.geo, u.floor) + levelOffset(u.floor, explode) + 0.07, r.cz);
      dummy.rotation.set(0, carYaw(u), 0);
      dummy.scale.set(...scale);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      tmpC.set(CAR_TINTS[tint]);
      if (!matchIds.has(u.id)) tmpC.multiplyScalar(0.45);
      m.setColorAt(i, tmpC);
    });
    m.count = items.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    invalidate();
  }, [items, part, scale, site, explode, matchIds]);
  if (!part) return null;
  return <instancedMesh ref={ref} args={[part.geometry, part.material, Math.max(1, items.length)]} frustumCulled={false} raycast={noRay} renderOrder={8} />;
}

function Cars({ site, spots, explode }: { site: ParkingSite; spots: Unit[]; explode: boolean }) {
  const cat = useCarCatalogLocal().data;
  const groups = useMemo(() => {
    if (!cat) return [];
    const models = cat.use.parked.filter((k) => cat.models[k]);
    const by = new Map<string, CarItem[]>();
    for (const u of spots) {
      if (u.status === 'free') continue;
      const c = carFor(u.number, models);
      const l = by.get(c.model);
      if (l) l.push({ u, tint: c.tint });
      else by.set(c.model, [{ u, tint: c.tint }]);
    }
    return [...by.entries()].map(([k, items]) => ({ k, items, model: cat.models[k] }));
  }, [cat, spots]);
  return (
    <>
      {groups.map((g) => (
        <CarGroup key={g.k} file={g.model.file} scale={g.model.scale} items={g.items} site={site} explode={explode} />
      ))}
    </>
  );
}

/* ---------- сборка ---------- */

/** Надпись над лифтом: «Лифт A·2». */
function LiftLabels({ site, y }: { site: ParkingSite; y: number }) {
  return (
    <>
      {site.geo.lifts.map((l) => (
        <LiftLabel key={l.label} site={site} lift={l} y={y} />
      ))}
    </>
  );
}
function LiftLabel({ site, lift, y }: { site: ParkingSite; lift: ParkingGeometry['lifts'][number]; y: number }) {
  const [wx, wz] = parkToWorld(site.building, (lift.x0 + lift.x1) / 2, (lift.z0 + lift.z1) / 2);
  useLabel(`lift-${lift.label}`, { pos: [wx, y + site.geo.clear + 0.6, wz], text: `Лифт ${lift.label}`, className: PILL_SMALL, maxDist: 150 });
  return null;
}

export function ParkingXray({ site }: { site: ParkingSite }) {
  const units = useShowcase((s) => s.units);
  const levelSel = useShowcase((s) => s.parkingLevel);
  const explode = useShowcase((s) => s.parkingExplode);
  const b = site.building;
  const levels = site.geo.levels.map((l) => l.level).filter((l) => levelSel === 'all' || levelSel === l);
  const spots = useMemo(
    () => units.filter((u) => u.buildingId === b.id && u.category === 'parking' && (levelSel === 'all' || u.floor === levelSel)),
    [units, b.id, levelSel],
  );
  const topLevel = levels[0] ?? 1;
  return (
    <>
      <group position={[b.x, 0, b.z]} rotation-y={rotAngle(b.rot)}>
        {levels.map((l) => (
          <Level key={l} site={site} level={l} y={floorYOf(site.geo, l) + levelOffset(l, explode)} />
        ))}
        <OuterRamp site={site} />
        <Spots site={site} spots={spots} explode={explode} />
        <Suspense fallback={null}>
          <Cars site={site} spots={spots} explode={explode} />
        </Suspense>
      </group>
      <LiftLabels site={site} y={floorYOf(site.geo, topLevel) + levelOffset(topLevel, explode)} />
    </>
  );
}

export { trenchPolygon };

/** Въезд в паркинг на обычном виде: полотно рампы и портал над землёй (сама рампа уходит под землю). */
export function RampMouth({ site }: { site: ParkingSite }) {
  const { geo, building: b } = site;
  const r = geo.ramp;
  const asphalt = useMat('#30343b');
  const frame = useMat('#cfd3d9');
  const dark = useMat('#0b1220');
  const p = r.portal;
  const pw = p.z1 - p.z0;
  const end = r.side === 'end';
  const zc = (r.z0 + r.z1) / 2;
  const [wx, wz] = parkToWorld(b, end ? r.x1 + 2 : r.x0 - 2, zc);
  useLabel(`ramp-${b.id}`, { pos: [wx, 4.2, wz], text: 'Въезд в паркинг', className: PILL_SMALL, maxDist: 220 });
  const px = end ? r.x1 - 1.2 : r.x0 + 1.2;
  return (
    <group position={[b.x, 0, b.z]} rotation-y={rotAngle(b.rot)}>
      <mesh position={[(r.x0 + r.x1) / 2, 0.215, zc]} rotation-x={-Math.PI / 2} material={asphalt} receiveShadow raycast={noRay}><planeGeometry args={[r.x1 - r.x0, r.z1 - r.z0]} /></mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[px, 1.5, zc + (s * (pw - 0.4)) / 2]} material={frame} castShadow raycast={noRay}><boxGeometry args={[1.2, 3, 0.4]} /></mesh>
      ))}
      <mesh position={[px, 3.2, zc]} material={frame} castShadow raycast={noRay}><boxGeometry args={[1.2, 0.5, pw]} /></mesh>
      <mesh position={[px + (end ? -0.7 : 0.7), 1.4, zc]} material={dark} raycast={noRay}><boxGeometry args={[0.1, 2.8, pw - 0.8]} /></mesh>
    </group>
  );
}
