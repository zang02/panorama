/* Объекты района: 10 типов процедурных моделей (как js/env/*.js прототипа), готовые модели Kenney и «инсталляция» по CSS. */
import { memo, useMemo } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import type { EnvObject } from '../../api/client';
import { ENV_TYPES, PIVOT_Y, rotAngle, type Vec3 } from '../../lib/layout';
import { useInstallationStyle } from '../../lib/installation';
import { hash01 } from './appearance';
import { PILL, PILL_SMALL, useLabel } from './labels';
import { ZHK3D } from '../../lib/zhk3d';
import { stop } from './Residential';
import { ModelBoundary } from './ModelBoundary';
import { useShowcase } from '../store';

const std = (color: number, roughness = 0.8, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, ...extra });

/** Общие материалы и геометрии сцены района. */
const M = {
  trunk: std(0x5a3a1a),
  leaf: [std(0x2f7d37, 0.85), std(0x3f8f45, 0.85), std(0x276b30, 0.9)],
  glass: new THREE.MeshStandardMaterial({ color: 0x9ad8f0, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.55, envMapIntensity: 1.3 }),
  cap: std(0x334155),
  fence: std(0x8a8f96, 0.6),
  wood: std(0x7a5230),
  lawn: std(0x3f7d3a, 0.95),
  red: std(0xef4444),
  blue: std(0x3b82f6),
  steel: std(0x64748b),
};
const G = {
  trunk: new THREE.CylinderGeometry(0.14, 0.2, 1.2, 7),
  crown: new THREE.IcosahedronGeometry(1.1, 1),
  post: new THREE.BoxGeometry(0.08, 0.9, 0.08),
};

export function Tree({ position, scale = 1, seed = 0 }: { position: Vec3; scale?: number; seed?: number }) {
  const leaf = M.leaf[Math.floor(hash01(String(seed + position[0] * 7 + position[2])) * M.leaf.length)];
  return (
    <group position={position} scale={scale}>
      <mesh geometry={G.trunk} material={M.trunk} position={[0, 0.6, 0]} castShadow raycast={() => null} />
      <mesh geometry={G.crown} material={leaf} position={[0, 1.9, 0]} scale={[1, 1.15, 1]} castShadow raycast={() => null} />
      <mesh geometry={G.crown} material={leaf} position={[0.55, 1.45, 0.2]} scale={0.7} castShadow raycast={() => null} />
    </group>
  );
}

function Box({ size, pos, material, cast = true, rot }: { size: Vec3; pos: Vec3; material: THREE.Material; cast?: boolean; rot?: Vec3 }) {
  return (
    <mesh position={pos} rotation={rot} material={material} castShadow={cast} receiveShadow raycast={() => null}>
      <boxGeometry args={size} />
    </mesh>
  );
}

/** Здание района (больница, школа, магазин, жилой дом): корпус, парапет, ленты окон. */
function Building({ e }: { e: EnvObject }) {
  const cfg = ENV_TYPES[e.type];
  const body = useMemo(() => std(cfg.color, 0.78), [cfg.color]);
  const rows = Math.max(1, Math.round(cfg.h / 2.2) - 1);
  return (
    <group>
      <mesh position={[0, cfg.h / 2, 0]} material={body} castShadow receiveShadow onPointerMove={stop} onClick={stop}>
        <boxGeometry args={[cfg.w, cfg.h, cfg.d]} />
      </mesh>
      <Box size={[cfg.w + 0.3, 0.3, cfg.d + 0.3]} pos={[0, cfg.h + 0.1, 0]} material={M.cap} />
      {Array.from({ length: rows }, (_, i) => (
        <Box key={i} size={[cfg.w * 0.8, 0.8, 0.08]} pos={[0, (i + 1) * 2.2, cfg.d / 2 + 0.02]} material={M.glass} cast={false} />
      ))}
      {e.type === 'hospital' && (
        <>
          <Box size={[0.5, 1.6, 0.2]} pos={[0, cfg.h * 0.75, cfg.d / 2 + 0.12]} material={M.red} cast={false} />
          <Box size={[1.6, 0.5, 0.2]} pos={[0, cfg.h * 0.75, cfg.d / 2 + 0.12]} material={M.red} cast={false} />
        </>
      )}
    </group>
  );
}

function Courtyard() {
  const w = 12;
  const d = 10;
  const posts = useMemo(() => {
    const out: Vec3[] = [];
    for (let x = -w / 2; x <= w / 2; x += 1.5) out.push([x, 0.55, -d / 2], [x, 0.55, d / 2]);
    for (let z = -d / 2 + 1.5; z < d / 2; z += 1.5) out.push([-w / 2, 0.55, z], [w / 2, 0.55, z]);
    return out;
  }, []);
  return (
    <group>
      <Box size={[w, 0.2, d]} pos={[0, 0.12, 0]} material={M.lawn} cast={false} />
      {posts.map((p, i) => <mesh key={i} geometry={G.post} material={M.fence} position={p} castShadow raycast={() => null} />)}
      <Tree position={[-3, 0.2, -2]} seed={1} />
      <Tree position={[3, 0.2, 2]} scale={1.1} seed={2} />
      <Tree position={[3, 0.2, -3]} scale={0.9} seed={3} />
      <Box size={[2, 0.1, 0.5]} pos={[0, 0.5, 0]} material={M.wood} />
    </group>
  );
}

function Installation({ e }: { e: EnvObject }) {
  const s = useInstallationStyle(e);
  const mat = useMemo(() => {
    const c = new THREE.Color(s.color);
    return new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.2, emissive: c, emissiveIntensity: s.glow });
  }, [s.color, s.glow]);
  const geo = useMemo(() => {
    switch (s.shape) {
      case 'cylinder': return new THREE.CylinderGeometry(s.w / 2, s.w / 2, s.h, 28);
      case 'sphere': return new THREE.SphereGeometry(Math.max(s.w, s.d) / 2, 28, 18);
      case 'cone': return new THREE.ConeGeometry(s.w / 2, s.h, 28);
      case 'torus': return new THREE.TorusGeometry(Math.max(s.w, s.h) / 2, 0.22, 14, 40);
      default: return new THREE.BoxGeometry(s.w, s.h, s.d);
    }
  }, [s.shape, s.w, s.h, s.d]);
  useLabel(`inst-${e.id}`, { pos: [e.x, s.h + 2, e.z], text: s.label || e.name, className: `zhk-inst-label zhk-o-${e.id}`, maxDist: 90 });
  const y = (s.shape === 'torus' ? s.h / 2 + 0.2 : s.h / 2) + 0.2;
  return (
    <group>
      <mesh geometry={geo} material={mat} position={[0, y, 0]} castShadow raycast={() => null} />
    </group>
  );
}

/** Модель Kenney: масштаб из каталога, основание — на земле, центр — в начале координат объекта. */
export function KenneyModel(p: Parameters<typeof KenneyModelRaw>[0]) {
  return <ModelBoundary><KenneyModelRaw {...p} /></ModelBoundary>;
}
function KenneyModelRaw({ url, scale, matte, cast = true }: { url: string; scale: number; matte?: THREE.Material; cast?: boolean }) {
  const { scene } = useGLTF(url, false);
  const { obj, offset } = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.castShadow = cast;
        m.receiveShadow = true;
        if (matte) m.material = matte;
      }
    });
    const box = new THREE.Box3().setFromObject(clone);
    const c = box.getCenter(new THREE.Vector3());
    return { obj: clone, offset: [-c.x, -box.min.y, -c.z] as Vec3 };
  }, [scene, matte, cast]);
  return (
    <group scale={scale}>
      <primitive object={obj} position={offset} />
    </group>
  );
}

function Label({ e, y }: { e: EnvObject; y: number }) {
  useLabel(`env-${e.id}`, { pos: [e.x, y, e.z], text: e.name, className: PILL_SMALL, maxDist: 150 });
  return null;
}

/** Объект района из общего модуля ZHK3D: реальные габариты по каталогу, вывеска, деревья, ограда. */
function ModuleEnv({ e, all: allProp }: { e: EnvObject; all?: EnvObject[] }) {
  const catalog = useShowcase((s) => s.envCatalog);
  const own = useShowcase((s) => s.env);
  const all = allProp ?? own;
  const obj = useMemo(() => {
    // {all: env} — общий модуль считает стыки бордюров проездов по всему списку объектов района
    const g = ZHK3D.buildEnv(THREE, e, catalog, { all });
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.raycast = () => null;
      }
    });
    return g;
  }, [e, catalog, all]);
  const r = useMemo(() => ZHK3D.resolve(e, catalog), [e, catalog]);
  const focus = useShowcase((s) => s.focusEnvId === e.id);
  const h = (r.floors ? r.floors * r.floorHeight : r.h ?? 4) + 2;
  useLabel(`env-${e.id}`, YARD_TYPES.has(e.type) && !focus ? null : { pos: [e.x, h + (focus ? 4 : 0), e.z], text: e.name, className: focus ? PILL : PILL_SMALL, maxDist: focus ? 600 : AMENITY.has(e.type) ? 80 : 170 });
  return <primitive object={obj} />;
}

const YARD_TYPES = new Set<string>(['fence', 'gate', 'driveway']);
/** Дворовые площадки: подписи только при приближении. */
const AMENITY = new Set<string>(['amphitheater', 'playground', 'lounge', 'bbq', 'guard']);

/** Объекты района на газоне площадки ЖК с секциями: земля газона лежит на отметке 0,2 м, поэтому уличные покрытия и скверы приподнимаются на неё. */
export const LIFTED = new Set<string>(['lane', 'promenade', 'park', 'sports', 'guest_parking']);

function EnvItem({ e, all, sectional }: { e: EnvObject; all?: EnvObject[]; sectional?: boolean }) {
  const cfg = ENV_TYPES[e.type] ?? ENV_TYPES.house;
  let inner: React.ReactNode;
  if (ZHK3D.handles(e.type)) inner = <ModuleEnv e={e} all={all} />;
  else if (e.type === 'courtyard') inner = <Courtyard />;
  else if (e.type === 'installation') inner = <Installation e={e} />;
  else if (YARD_TYPES.has(e.type)) return null; // ограждение/въезд/проезд рисует общий модуль ZHK3D (когда он их поддерживает)
  else inner = <Building e={e} />;
  const showLabel = !ZHK3D.handles(e.type) && e.type !== 'installation' && e.type !== 'courtyard';
  return (
    <group position={[e.x, sectional && LIFTED.has(e.type) ? PIVOT_Y : 0, e.z]} rotation-y={rotAngle(e.rot)}>
      {inner}
      {showLabel && <Label e={e} y={cfg.h + 1.6} />}
    </group>
  );
}

function EnvImpl({ env, all }: { env: EnvObject[]; all?: EnvObject[]; useDefaults?: boolean }) {
  const sectional = useShowcase((s) => s.buildings.some((b) => !!b.geometry));
  return (
    <group>
      {env.map((e) => (
        <EnvItem key={e.id} e={e} all={all} sectional={sectional} />
      ))}
    </group>
  );
}

export const EnvObjects = memo(EnvImpl);
