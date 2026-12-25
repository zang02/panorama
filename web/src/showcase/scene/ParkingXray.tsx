/* Режим «Паркинг»: прозрачный квартал и подземные уровни — плиты, стены, колонны, проезды, рампы, лифты, места и машины. */
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate, type ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { mergeBufferGeometries as mergeGeometries } from 'three-stdlib';
import type { Building, EnvObject, ParkingGeometry, Unit } from '../../api/client';
import { ENV_TYPES, geoOf, rotAngle } from '../../lib/layout';
import {
  CAR_TINTS, LANE_OFFSET, carFor, carYaw, floorYOf, isParkingUnit, laneMarks, rampDownLabel, rampLanes, rampUpLabel, spotRect, storageDoor, trenchPolygon, type ParkingSite,
} from '../../lib/parking';
import { plural } from '../../lib/format';
import { applyPhoto, planeMetersUV, scaleBoxUV, type PhotoOpts } from '../../lib/textures';
import { STATUS } from '../../lib/status';
import { ModelBoundary } from './ModelBoundary';
import { useShowcase } from '../store';
import { isTouchEvent, markUnitTap } from '../../lib/input';
import { PILL_SMALL, useLabel } from './labels';
import { useCarCatalog } from './Fleet';
import { serverUrl } from '../../lib/base';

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
  if (!cfg || e.type === 'courtyard' || e.type === 'installation' || e.type === 'fence' || e.type === 'gate' || e.type === 'driveway') return null;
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

/** Материал с фото-текстурой (CC0) поверх процедурного цвета; при ?tex=0 и сбое загрузки остаётся прежний. */
function usePhotoMat(color: string, photo: string, photoOpts: PhotoOpts, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const m = useMemo(() => applyPhoto(new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...opts }), photo, photoOpts), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => m.dispose(), [m]);
  return m;
}

/** Плоскость и параллелепипед с UV в метрах (тайл фото-текстуры по каталогу). */
function PlaneM({ size }: { size: [number, number] }) {
  const g = useMemo(() => planeMetersUV(new THREE.PlaneGeometry(size[0], size[1]), size[0], size[1]), [size[0], size[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => g.dispose(), [g]);
  return <primitive object={g} attach="geometry" />;
}
function BoxM({ args }: { args: [number, number, number] }) {
  const g = useMemo(() => scaleBoxUV(new THREE.BoxGeometry(...args), args[0], args[1], args[2], 1), [args[0], args[1], args[2]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => g.dispose(), [g]);
  return <primitive object={g} attach="geometry" />;
}

const rectBox = (r: { x0: number; x1: number; z0: number; z1: number }) => ({
  size: [r.x1 - r.x0, r.z1 - r.z0] as [number, number],
  cx: (r.x0 + r.x1) / 2,
  cz: (r.z0 + r.z1) / 2,
});

const dummy = new THREE.Object3D();
const tmpCol = new THREE.Color();

/** Стрелка полосы: острие к +Z (поворот вокруг Y: направление (dx, dz) → atan2(dx, dz)). */
const arrowGeo = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 1.4); s.lineTo(0.95, 0.2); s.lineTo(0.34, 0.2); s.lineTo(0.34, -1.4); s.lineTo(-0.34, -1.4); s.lineTo(-0.34, 0.2); s.lineTo(-0.95, 0.2); s.closePath();
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  g.rotateY(Math.PI);
  return g;
})();
const flatPlane = (() => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
})();

const KIND_COLOR = { aisle: '#e8edf3', entry: '#86efac', link: '#38bdf8' } as const;

interface Inst {
  x: number;
  y?: number;
  z: number;
  yaw?: number;
  sx?: number;
  sz?: number;
  color?: string;
}

/** Плоские фигуры разметки одним вызовом отрисовки (instanced). */
function Instances({ geometry, items, opacity = 0.9, order = 3, testId }: { geometry: THREE.BufferGeometry; items: Inst[]; opacity?: number; order?: number; testId?: string }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((p, i) => {
      dummy.position.set(p.x, p.y ?? 0.03, p.z);
      dummy.rotation.set(0, p.yaw ?? 0, 0);
      dummy.scale.set(p.sx ?? 1, 1, p.sz ?? 1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, tmpCol.set(p.color ?? '#ffffff'));
    });
    m.count = items.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    invalidate();
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, Math.max(1, items.length)]} raycast={noRay} frustumCulled={false} renderOrder={order} name={testId}>
      <meshBasicMaterial transparent opacity={opacity} side={THREE.DoubleSide} depthWrite={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </instancedMesh>
  );
}

/** Разметка проездов уровня по geo.lanes: осевой пунктир, стрелки обеих полос, подсветка подхода к рампе. */
function LaneMarkings({ geo, level }: { geo: ParkingGeometry; level: number }) {
  const marks = useMemo(() => laneMarks(geo, level), [geo, level]);
  const setLaneArrows = useShowcase((s) => s.setLaneArrows);
  const arrows = useMemo<Inst[]>(() => marks.arrows.map((a) => ({ x: a.x, z: a.z, yaw: Math.atan2(a.dx, a.dz), sx: 1.1, sz: 1.1, color: KIND_COLOR[a.kind] })), [marks]);
  const dashes = useMemo<Inst[]>(() => marks.dashes.map((d) => ({ x: d.x, y: 0.028, z: d.z, sx: d.alongZ ? 0.16 : 1.5, sz: d.alongZ ? 1.5 : 0.16, color: '#f5c542' })), [marks]);
  const bands = useMemo<Inst[]>(() => marks.bands.map((b) => ({ x: b.cx, y: 0.02, z: b.cz, sx: b.w, sz: b.d, color: '#38bdf8' })), [marks]);
  useEffect(() => {
    setLaneArrows(level, arrows.length);
    return () => setLaneArrows(level, 0);
  }, [level, arrows.length, setLaneArrows]);
  return (
    <>
      <Instances geometry={flatPlane} items={bands} opacity={0.22} order={2} />
      <Instances geometry={flatPlane} items={dashes} opacity={0.85} />
      <Instances geometry={arrowGeo} items={arrows} opacity={0.9} order={4} />
    </>
  );
}

function Columns({ geo, y }: { geo: ParkingGeometry; y: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const mat = usePhotoMat('#cfd3d9', 'concrete-smooth', { uvMeters: 2, tint: 0.3, normal: false }, { roughness: 0.7 });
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

/** Плита пола уровня; под спуском на следующий уровень в ней проём. */
function FloorSlab({ geo, holes, material }: { geo: ParkingGeometry; holes: { x0: number; x1: number; z0: number; z1: number }[]; material: THREE.Material }) {
  const w = geo.width + 2 * geo.wall;
  const d = geo.depth + 2 * geo.wall;
  const g = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, -d / 2); s.lineTo(w / 2, -d / 2); s.lineTo(w / 2, d / 2); s.lineTo(-w / 2, d / 2); s.closePath();
    for (const h of holes) {
      const p = new THREE.Path();
      p.moveTo(h.x0, h.z0); p.lineTo(h.x0, h.z1); p.lineTo(h.x1, h.z1); p.lineTo(h.x1, h.z0); p.closePath();
      s.holes.push(p);
    }
    const e = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false });
    e.rotateX(Math.PI / 2); // (x, y, z) → (x, −z, y): контур по z, толщина вниз от 0 до −0.3
    return e;
  }, [w, d, holes]);
  useEffect(() => () => g.dispose(), [g]);
  return <mesh geometry={g} material={material} raycast={noRay} renderOrder={1} />;
}

/* ---------- кладовые: ячейки со стенками и дверью ---------- */

const WALL_T = 0.15;
const DOOR_H = 2.05;
const STORAGE_WALL = new THREE.Color('#d4d9e2');
const tagTexture = (() => {
  let t: THREE.CanvasTexture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#312e81';
    g.beginPath();
    g.roundRect(6, 6, 116, 116, 22);
    g.fill();
    g.strokeStyle = '#c7d2fe';
    g.lineWidth = 6;
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = '800 88px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('К', 64, 70);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
})();

interface Box3 { x: number; y: number; z: number; sx: number; sy: number; sz: number }

/** Стенки, перемычка, дверь и бирка ячеек кладовых уровня. Цвет — по статусу, как у мест. */
function StorageCells({ geo, storages }: { geo: ParkingGeometry; storages: Unit[] }) {
  const matchIds = useShowcase((s) => s.matchIds);
  const hoverId = useShowcase((s) => s.hoverId);
  const selectedId = useShowcase((s) => s.selectedId);
  const wallsRef = useRef<THREE.InstancedMesh>(null);
  const doorsRef = useRef<THREE.InstancedMesh>(null);
  const tagsRef = useRef<THREE.InstancedMesh>(null);
  const storageWallMat = usePhotoMat('#ffffff', 'concrete-smooth', { uvMeters: 2.5, tint: 0.2, normal: false }, { roughness: 0.85, metalness: 0.02 });
  const H = geo.clear;
  const parts = useMemo(() => {
    const walls: { b: Box3; i: number }[] = [];
    const doors: { b: Box3; i: number }[] = [];
    const tags: { x: number; y: number; z: number; sign: number; i: number }[] = [];
    storages.forEach((u, i) => {
      const r = spotRect(u);
      const door = storageDoor(u);
      if (!r || !door) return;
      const t = WALL_T;
      const w = r.x1 - r.x0;
      const d = r.z1 - r.z0;
      const sign = door.sign;
      const frontZ = sign === 1 ? r.z1 : r.z0;
      const backZ = sign === 1 ? r.z0 : r.z1;
      const wz = (z: number, inward: number) => z - sign * inward; // сдвиг внутрь ячейки
      walls.push({ i, b: { x: r.cx, y: H / 2, z: wz(backZ, -t / 2), sx: w, sy: H, sz: t } });
      walls.push({ i, b: { x: r.x0 + t / 2, y: H / 2, z: r.cz, sx: t, sy: H, sz: d } });
      walls.push({ i, b: { x: r.x1 - t / 2, y: H / 2, z: r.cz, sx: t, sy: H, sz: d } });
      const fz = wz(frontZ, t / 2);
      const lw = door.cx - door.w / 2 - r.x0;
      const rw = r.x1 - (door.cx + door.w / 2);
      walls.push({ i, b: { x: r.x0 + lw / 2, y: H / 2, z: fz, sx: lw, sy: H, sz: t } });
      walls.push({ i, b: { x: r.x1 - rw / 2, y: H / 2, z: fz, sx: rw, sy: H, sz: t } });
      walls.push({ i, b: { x: door.cx, y: (H + DOOR_H) / 2, z: fz, sx: door.w, sy: H - DOOR_H, sz: t } });
      doors.push({ i, b: { x: door.cx, y: DOOR_H / 2, z: fz, sx: door.w - 0.04, sy: DOOR_H, sz: 0.06 } });
      tags.push({ i, x: r.x0 + lw / 2, y: 1.45, z: frontZ + sign * 0.02, sign });
    });
    return { walls, doors, tags };
  }, [storages, H]);
  const colorOf = (u: Unit, base: THREE.Color, out: THREE.Color, mix: number) => {
    out.copy(SPOT_BASE[u.status]).lerp(base, mix);
    if (!matchIds.has(u.id)) out.lerp(DIM, 0.7);
    if (u.id === hoverId) out.lerp(WHITE, 0.4);
    if (u.id === selectedId) out.lerp(SEL, 0.7);
    return out;
  };
  useLayoutEffect(() => {
    const w = wallsRef.current;
    if (w) {
      parts.walls.forEach(({ b }, k) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        w.setMatrixAt(k, dummy.matrix);
      });
      w.count = parts.walls.length;
      w.instanceMatrix.needsUpdate = true;
      w.computeBoundingSphere();
    }
    const d = doorsRef.current;
    if (d) {
      parts.doors.forEach(({ b }, k) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        d.setMatrixAt(k, dummy.matrix);
      });
      d.count = parts.doors.length;
      d.instanceMatrix.needsUpdate = true;
      d.computeBoundingSphere();
    }
    const tg = tagsRef.current;
    if (tg) {
      parts.tags.forEach((p, k) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.sign === 1 ? 0 : Math.PI, 0);
        dummy.scale.set(0.58, 0.58, 1);
        dummy.updateMatrix();
        tg.setMatrixAt(k, dummy.matrix);
      });
      tg.count = parts.tags.length;
      tg.instanceMatrix.needsUpdate = true;
      tg.computeBoundingSphere();
    }
    invalidate();
  }, [parts]);
  useLayoutEffect(() => {
    const w = wallsRef.current;
    if (w) {
      parts.walls.forEach(({ i }, k) => w.setColorAt(k, colorOf(storages[i], STORAGE_WALL, tmpC, 0.62)));
      if (w.instanceColor) w.instanceColor.needsUpdate = true;
    }
    const d = doorsRef.current;
    if (d) {
      parts.doors.forEach(({ i }, k) => d.setColorAt(k, colorOf(storages[i], WHITE, tmpC, 0.0)));
      if (d.instanceColor) d.instanceColor.needsUpdate = true;
    }
    const tg = tagsRef.current;
    if (tg) {
      parts.tags.forEach(({ i }, k) => tg.setColorAt(k, tmpC.set('#ffffff').lerp(DIM, matchIds.has(storages[i].id) ? 0 : 0.7)));
      if (tg.instanceColor) tg.instanceColor.needsUpdate = true;
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts, matchIds, hoverId, selectedId, storages]);
  if (!storages.length) return null;
  return (
    <>
      <instancedMesh ref={wallsRef} args={[undefined, undefined, Math.max(1, parts.walls.length)]} raycast={noRay} frustumCulled={false} castShadow={false} name="storage-walls">
        <boxGeometry args={[1, 1, 1]} />
        <primitive object={storageWallMat} attach="material" />
      </instancedMesh>
      <instancedMesh ref={doorsRef} args={[undefined, undefined, Math.max(1, parts.doors.length)]} raycast={noRay} frustumCulled={false} name="storage-doors">
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.5} metalness={0.25} />
      </instancedMesh>
      <instancedMesh ref={tagsRef} args={[undefined, undefined, Math.max(1, parts.tags.length)]} raycast={noRay} frustumCulled={false} renderOrder={9} name="storage-tags">
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={tagTexture()} transparent toneMapped={false} side={THREE.DoubleSide} />
      </instancedMesh>
    </>
  );
}

function Level({ site, level, y, storages }: { site: ParkingSite; level: number; y: number; storages: Unit[] }) {
  const { geo } = site;
  const w = geo.width;
  const d = geo.depth;
  const slab = usePhotoMat('#8d9299', 'concrete-rough', { tint: 0.55, normal: false }, { transparent: true, opacity: 0.55, depthWrite: false });
  const wall = usePhotoMat('#9aa6b8', 'concrete-smooth', { tint: 0.5, normal: false }, { transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const asphalt = usePhotoMat('#454a52', 'concrete-rough', { tint: 0.5, normal: false }, { transparent: true, opacity: 0.9 });
  const tech = usePhotoMat('#6b6f76', 'cladding-grey', { tint: 0.6, normal: false });
  const stair = useMat('#d2b377');
  const lift = useMat('#6366f1', { transparent: true, opacity: 0.88 });
  const h = geo.levelHeight;
  const t = geo.wall;
  const holes = useMemo(() => geo.innerRamps.filter((r) => r.from === level).map((r) => ({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 })), [geo, level]);
  return (
    <group position={[0, y, 0]}>
      <FloorSlab geo={geo} holes={holes} material={slab} />
      {/* стены по контуру */}
      <mesh position={[0, h / 2, -d / 2 - t / 2]} material={wall} raycast={noRay} renderOrder={4}><BoxM args={[w + 2 * t, h, t]} /></mesh>
      <mesh position={[0, h / 2, d / 2 + t / 2]} material={wall} raycast={noRay} renderOrder={4}><BoxM args={[w + 2 * t, h, t]} /></mesh>
      <mesh position={[-w / 2 - t / 2, h / 2, 0]} material={wall} raycast={noRay} renderOrder={4}><BoxM args={[t, h, d]} /></mesh>
      <mesh position={[w / 2 + t / 2, h / 2, 0]} material={wall} raycast={noRay} renderOrder={4}><BoxM args={[t, h, d]} /></mesh>
      {geo.aisles.map((a, i) => {
        const r = rectBox(a);
        const cut = holes.some((q) => a.x1 > q.x0 && a.x0 < q.x1 && a.z1 > q.z0 && a.z0 < q.z1);
        if (cut) return <AisleCut key={i} a={a} holes={holes} mat={asphalt} />;
        return <mesh key={i} position={[r.cx, 0.012, r.cz]} rotation-x={-Math.PI / 2} material={asphalt} raycast={noRay} renderOrder={2}><PlaneM size={r.size} /></mesh>;
      })}
      {geo.tech.map((a, i) => {
        const r = rectBox(a);
        return <mesh key={i} position={[r.cx, 0.02, r.cz]} rotation-x={-Math.PI / 2} material={tech} raycast={noRay}><PlaneM size={r.size} /></mesh>;
      })}
      <LaneMarkings geo={geo} level={level} />
      <Columns geo={geo} y={0} />
      {geo.stairs.map((a, i) => {
        const r = rectBox(a);
        return <mesh key={i} position={[r.cx, geo.clear / 2, r.cz]} material={stair} raycast={noRay}><boxGeometry args={[r.size[0], geo.clear, r.size[1]]} /></mesh>;
      })}
      {geo.lifts.map((a) => {
        const r = rectBox(a);
        return <mesh key={a.label} position={[r.cx, geo.clear / 2, r.cz]} material={lift} raycast={noRay}><boxGeometry args={[r.size[0], geo.clear, r.size[1]]} /></mesh>;
      })}
      <StorageCells geo={geo} storages={storages} />
    </group>
  );
}

/** Проезд уровня без части, попавшей в проём рампы: остаются куски по сторонам от проёма вдоль проезда. */
function AisleCut({ a, holes, mat }: { a: { x0: number; x1: number; z0: number; z1: number }; holes: { x0: number; x1: number; z0: number; z1: number }[]; mat: THREE.Material }) {
  let pieces = [a];
  for (const h of holes) {
    pieces = pieces.flatMap((p) => {
      if (!(p.x1 > h.x0 && p.x0 < h.x1 && p.z1 > h.z0 && p.z0 < h.z1)) return [p];
      const out = [];
      if (p.x0 < h.x0) out.push({ ...p, x1: h.x0 });
      if (p.x1 > h.x1) out.push({ ...p, x0: h.x1 });
      const x0 = Math.max(p.x0, h.x0);
      const x1 = Math.min(p.x1, h.x1);
      if (p.z0 < h.z0) out.push({ x0, x1, z0: p.z0, z1: h.z0 });
      if (p.z1 > h.z1) out.push({ x0, x1, z0: h.z1, z1: p.z1 });
      return out;
    });
  }
  return (
    <>
      {pieces.map((p, i) => {
        const r = rectBox(p);
        return <mesh key={i} position={[r.cx, 0.012, r.cz]} rotation-x={-Math.PI / 2} material={mat} raycast={noRay} renderOrder={2}><PlaneM size={r.size} /></mesh>;
      })}
    </>
  );
}

/** Внутренняя рампа между уровнями: двухполосная плита с уклоном, боковыми стенками, разметкой и стрелками спуска и подъёма. */
function InnerRamp({ site, ramp, levels, explode }: { site: ParkingSite; ramp: ParkingGeometry['innerRamps'][number]; levels: number[]; explode: boolean }) {
  const { geo, building: b } = site;
  const deck = usePhotoMat('#2b4a6b', 'concrete-rough', { tint: 0.45, normal: false });
  const curb = usePhotoMat('#aeb4bf', 'stone-blocks', { tint: 0.5 }, { roughness: 0.75 });
  const hazard = useMat('#f5c542', { roughness: 0.6 });
  const rl = rampLanes(geo, ramp);
  const topY = floorYOf(geo, ramp.from) + levelOffset(ramp.from, explode);
  const botY = floorYOf(geo, ramp.to) + levelOffset(ramp.to, explode);
  const dy = botY - topY;
  const len = rl.length;
  const slopeLen = Math.hypot(len, dy);
  const ang = Math.atan2(-dy, len);
  const showFrom = levels.includes(ramp.from);
  const showTo = levels.includes(ramp.to);
  const LO = LANE_OFFSET * 1.1;
  const items = useMemo(() => {
    const dashes: Inst[] = [];
    const nd = Math.floor(slopeLen / 3);
    for (let i = 0; i < nd; i++) dashes.push({ x: 0, y: 0.03, z: ((i + 0.5) * slopeLen) / nd, sx: 0.16, sz: 1.5, color: '#f5c542' });
    const arrows: Inst[] = [];
    const na = Math.max(2, Math.floor(slopeLen / 7));
    for (let i = 0; i < na; i++) {
      const z = ((i + 0.5) * slopeLen) / na + 0.4;
      arrows.push({ x: -LO, y: 0.04, z, yaw: 0, sx: 1.15, sz: 1.15, color: '#38bdf8' }); // спуск: по +z (вниз)
      arrows.push({ x: LO, y: 0.04, z: z - 0.8, yaw: Math.PI, sx: 1.15, sz: 1.15, color: '#e8edf3' }); // подъём: к верху
    }
    return { dashes, arrows };
  }, [slopeLen, LO]);
  const [tx, tz] = parkToWorld(b, rl.cx, rl.topZ + rl.dir * 1.5);
  const [bx, bz] = parkToWorld(b, rl.cx, rl.bottomZ - rl.dir * 1.5);
  useLabel(`ramp-down-${ramp.from}`, showFrom ? { pos: [tx, topY + geo.clear + 0.9, tz], text: rampDownLabel(ramp.to), className: PILL_SMALL, maxDist: 220 } : null);
  useLabel(`ramp-up-${ramp.to}`, showTo ? { pos: [bx, botY + geo.clear + 0.9, bz], text: rampUpLabel(ramp.from), className: PILL_SMALL, maxDist: 220 } : null);
  if (!showFrom && !showTo) return null;
  const wd = rl.width;
  return (
    <group position={[rl.cx, topY + 0.02, rl.topZ]} rotation-y={rl.dir === 1 ? 0 : Math.PI} name="inner-ramp" userData={{ from: ramp.from, to: ramp.to }}>
      <group rotation-x={ang}>
        <mesh position={[0, -0.12, slopeLen / 2]} material={deck} raycast={noRay} renderOrder={3}><BoxM args={[wd - 0.6, 0.24, slopeLen]} /></mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[(s * (wd - 0.3)) / 2, 0.45, slopeLen / 2]} material={curb} raycast={noRay} renderOrder={3}><BoxM args={[0.3, 1.1, slopeLen]} /></mesh>
        ))}
        {/* полоса у верхней кромки: здесь начинается спуск */}
        <mesh position={[0, 0.03, 0.35]} material={hazard} raycast={noRay} renderOrder={4}><boxGeometry args={[wd - 0.6, 0.04, 0.5]} /></mesh>
        <mesh position={[0, 0.03, slopeLen - 0.25]} material={hazard} raycast={noRay} renderOrder={4}><boxGeometry args={[wd - 0.6, 0.04, 0.3]} /></mesh>
        <Instances geometry={flatPlane} items={items.dashes} opacity={0.95} order={5} />
        <Instances geometry={arrowGeo} items={items.arrows} opacity={0.95} order={6} />
      </group>
    </group>
  );
}

/* ---------- наружная рампа и портал ---------- */

export function OuterRamp({ site, label = true }: { site: ParkingSite; label?: boolean }) {
  const { geo } = site;
  const r = geo.ramp;
  const mat = usePhotoMat('#3a3f46', 'concrete-rough', { tint: 0.4, normal: false });
  const wallMat = usePhotoMat('#a9afb8', 'stone-blocks', { tint: 0.5 });
  const frame = usePhotoMat('#c9ced6', 'concrete-smooth', { tint: 0.4 });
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
  const slope = Math.hypot(len, -y1);
  const outerMarks = useMemo(() => {
    const dashes: Inst[] = [];
    const nd = Math.floor(slope / 3);
    for (let i = 0; i < nd; i++) dashes.push({ x: -slope / 2 + ((i + 0.5) * slope) / nd, y: 0, z: 0, sx: 1.5, sz: 0.16, color: '#f5c542' });
    const arrows: Inst[] = [];
    const na = Math.max(2, Math.floor(slope / 9));
    for (let i = 0; i < na; i++) {
      const x = -slope / 2 + ((i + 0.5) * slope) / na;
      arrows.push({ x, y: 0.01, z: -LANE_OFFSET * 1.1, yaw: -Math.PI / 2, sx: 1.15, sz: 1.15, color: '#86efac' }); // к зданию, вниз
      arrows.push({ x, y: 0.01, z: LANE_OFFSET * 1.1, yaw: Math.PI / 2, sx: 1.15, sz: 1.15, color: '#e8edf3' }); // на улицу
    }
    return { dashes, arrows };
  }, [slope]);
  const zc = (r.z0 + r.z1) / 2;
  const edge = end ? geo.width / 2 : -geo.width / 2;
  const p = r.portal;
  const pw = p.z1 - p.z0;
  const px = end ? (p.x0 + p.x1) / 2 : (p.x0 + p.x1) / 2;
  useLabel(`ramp-${site.building.id}`, !label ? null : (() => {
    const [wx, wz] = parkToWorld(site.building, (end ? r.x1 : r.x0) + (end ? 3 : -3), zc);
    return { pos: [wx, 3.4, wz], text: 'Въезд', className: PILL_SMALL, maxDist: 400 };
  })());
  return (
    <>
      <group position={[edge, 0, zc]} rotation-y={end ? 0 : Math.PI}>
        <mesh position={[len / 2, y1 / 2 - 0.1, 0]} rotation-z={ang} material={mat} raycast={noRay} renderOrder={3}>
          <BoxM args={[Math.hypot(len, -y1), 0.25, r.width]} />
        </mesh>
        {/* разметка полотна: осевой пунктир и стрелки въезда и выезда */}
        <group position={[len / 2, y1 / 2 - 0.1 + 0.13, 0]} rotation-z={ang}>
          <Instances geometry={flatPlane} items={outerMarks.dashes} opacity={0.9} order={5} />
          <Instances geometry={arrowGeo} items={outerMarks.arrows} opacity={0.95} order={6} />
        </group>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[0, 0, s * (r.width / 2 + 0.15)]} material={wallMat} raycast={noRay}>
            <extrudeGeometry args={[wallShape, { depth: 0.3, bevelEnabled: false }]} />
          </mesh>
        )).map((m, i) => <group key={i} position={[0, 0, i === 0 ? -0.15 : -0.15]}>{m}</group>)}
      </group>
      {/* портал: рамка из двух стоек и перемычки над въездом */}
      <group position={[px, 0, (p.z0 + p.z1) / 2]} rotation-y={0}>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[0, 1.6, (s * (pw - 0.4)) / 2]} material={frame} raycast={noRay}><BoxM args={[(p.x1 - p.x0) * 0.35, 3.2, 0.4]} /></mesh>
        ))}
        <mesh position={[0, 3.2, 0]} material={frame} raycast={noRay}><BoxM args={[(p.x1 - p.x0) * 0.35, 0.4, pw]} /></mesh>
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
  const tapUnit = useShowcase((s) => s.tapUnit);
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
        if (isTouchEvent(e)) return;
        const u = idOf(e);
        if (!u) return;
        e.stopPropagation();
        setHover(u.id, { x: e.clientX, y: e.clientY });
      }}
      onPointerOut={(e) => !isTouchEvent(e) && setHover(null)}
      onClick={(e) => {
        const u = idOf(e);
        if (!u || e.delta > 5) return;
        e.stopPropagation();
        markUnitTap();
        if (tapUnit(u.id)) openPlan(u.floor, u.id);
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
  const gltf = useGLTF(serverUrl(`/static/models/${CARS_SET}/${file}`));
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
        <ModelBoundary key={g.k}><CarGroup file={g.model.file} scale={g.model.scale} items={g.items} site={site} explode={explode} /></ModelBoundary>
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
  const items = useMemo(
    () => units.filter((u) => u.buildingId === b.id && isParkingUnit(u) && (levelSel === 'all' || u.floor === levelSel)),
    [units, b.id, levelSel],
  );
  const spots = useMemo(() => items.filter((u) => u.category === 'parking'), [items]);
  const topLevel = levels[0] ?? 1;
  return (
    <>
      <group position={[b.x, 0, b.z]} rotation-y={rotAngle(b.rot)}>
        {levels.map((l) => (
          <Level key={l} site={site} level={l} y={floorYOf(site.geo, l) + levelOffset(l, explode)} storages={items.filter((u) => u.category === 'storage' && u.floor === l)} />
        ))}
        {site.geo.innerRamps.map((r) => <InnerRamp key={`${r.from}-${r.to}`} site={site} ramp={r} levels={levels} explode={explode} />)}
        <OuterRamp site={site} />
        <Spots site={site} spots={items} explode={explode} />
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
export function RampMouth({ site, force }: { site: ParkingSite; force?: boolean }) {
  const { geo, building: b } = site;
  const r = geo.ramp;
  const units = useShowcase((s) => s.units);
  const free = useMemo(() => units.filter((u) => u.buildingId === b.id && u.category === 'parking' && u.status === 'free').length, [units, b.id]);
  const freeStorages = useMemo(() => units.filter((u) => u.buildingId === b.id && u.category === 'storage' && u.status === 'free').length, [units, b.id]);
  const xray = useShowcase((s) => s.mode === 'parking');
  const end = r.side === 'end';
  const zc = (r.z0 + r.z1) / 2;
  const [wx, wz] = parkToWorld(b, end ? r.x1 - 2 : r.x0 + 2, zc);
  useLabel(`ramp-${b.id}`, xray ? null : { pos: [wx, 5.2, wz], text: xray ? '' : `Подземный паркинг${b.phase ? ' ' + b.code : ''} · ${geo.levels.length} ${plural(geo.levels.length, ['уровень', 'уровня', 'уровней'])} · ${free} ${plural(free, ['место', 'места', 'мест'])} · ${freeStorages} ${plural(freeStorages, ['кладовая', 'кладовые', 'кладовых'])} свободно`, className: PILL_SMALL, maxDist: 260, action: `parking:${b.id}`, testId: 'parking-entrance-label' });
  if (xray && !force) return null;
  return (
    <group position={[b.x, 0, b.z]} rotation-y={rotAngle(b.rot)}>
      <OuterRamp site={site} label={false} />
    </group>
  );
}
