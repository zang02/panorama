/* Окружение v1.13 на общих модулях ZHK3D: горы на горизонте, движение машин и пешеходов у коммерции, метки подходящих вариантов. */
import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ZHK3D } from '../../lib/zhk3d';
import { PIVOT_Y, buildingTop, unitAnchor } from '../../lib/layout';
import { siteStreets } from '../../lib/context';
import { neighborBuildings, neighborEnv } from '../../lib/district';
import { extraOn } from '../../lib/filters';
import { isTouchEvent, markUnitTap } from '../../lib/input';
import { STATUS } from '../../lib/status';
import { useProfile, useQuality } from '../../lib/quality';
import { cityMap, cityRadius } from '../../lib/citymap';
import { isSceneMode, useShowcase } from '../store';
import { focusOn } from './views';

/** Горы (Geo.mountainsDeg): рельеф начинается у края земли, поэтому не закрывает район. */
export const Mountains = memo(function Mountains() {
  const geo = useShowcase((s) => s.complex?.geo);
  const buildings = useShowcase((s) => s.buildings);
  const env = useShowcase((s) => s.env);
  const neighbors = useShowcase((s) => s.neighbors);
  const cityR = cityRadius(useProfile(), useQuality((s) => s.mobile), useQuality((s) => s.eco));
  const mesh = useMemo(() => {
    if (!ZHK3D.mountains.has(geo) || !buildings.length) return null;
    const { bounds } = siteStreets(buildings, env, neighborBuildings(neighbors));
    return ZHK3D.mountains.build(THREE, { geo, cx: bounds.cx, cz: bounds.cz, inner: Math.max(420, bounds.radius + 240, cityMap().covers(geo) ? cityR : 0) * 0.98, ground: 0xc3ccd0, gain: 0.95 });
  }, [geo, buildings, env, neighbors, cityR]);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useEffect(() => {
    if (!mesh) return;
    camera.far = Math.max(camera.far, (mesh.userData.outer as number) * 1.7);
    camera.updateProjectionMatrix();
    invalidate();
    return () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    };
  }, [mesh, camera]);
  return mesh ? <primitive object={mesh} /> : null;
});

/** Движение: сцена рисуется по запросу, поэтому кадры движения (~30 в секунду) запрашивает таймер, пока витрина видна. Тени при этом обновляются дважды в секунду. */
export const Traffic = memo(function Traffic() {
  const buildings = useShowcase((s) => s.buildings);
  const units = useShowcase((s) => s.units);
  const env = useShowcase((s) => s.env);
  const neighbors = useShowcase((s) => s.neighbors);
  const complex = useShowcase((s) => s.complex);
  const mode = useShowcase((s) => s.mode);
  const state = useShowcase((s) => s.traffic);
  const heat = useShowcase((s) => s.footfall);
  const q = useProfile();
  const gl = useThree((s) => s.gl);
  const seed = complex?.district || complex?.id;
  // коммерция со стороны двора — по корпусам; статусы квартир на движение не влияют
  const yard = useMemo(() => [...new Set(units.filter((u) => u.category === 'commercial' && u.side === 'back').map((u) => u.buildingId))].sort().join(','), [units]);
  const sim = useMemo(() => {
    const own = buildings.filter((b) => b.kind === 'residential');
    if (!own.some((b) => !!b.geometry)) return null;
    const all = [...env, ...neighborEnv(env, neighbors)];
    const nb = neighborBuildings(neighbors);
    const { roads } = siteStreets(buildings, env, nb);
    const s = ZHK3D.traffic.build(THREE, {
      ring: { x0: roads.xs[0], x1: roads.xs[roads.xs.length - 1], z0: roads.zs[0], z1: roads.zs[roads.zs.length - 1] },
      off: 1.2, buildings: [...own, ...nb], units: yard ? yard.split(',').map((buildingId) => ({ category: 'commercial', side: 'back', buildingId })) : [],
      lanes: all.filter((e) => e.type === 'lane'), promenades: all.filter((e) => e.type === 'promenade'), loops: all.filter((e) => e.type === 'lake_park').map((e) => ZHK3D.lakeLoop(e, useShowcase.getState().envCatalog)),
      seed, density: q.density, y: { road: 0.17, lane: 0.27, walk: 0.24 }, shadow: false,
    });
    (window as unknown as Record<string, unknown>).__traffic = s;
    return s;
  }, [buildings, env, neighbors, yard, seed, q.density]);
  useEffect(() => () => sim?.dispose(), [sim]);
  useEffect(() => {
    sim?.setHeat(heat);
    sim?.setMoving(state !== 'off');
    invalidate();
  }, [sim, heat, state]);
  const run = !!sim && state === 'on' && isSceneMode(mode) && !q.eco;
  useEffect(() => {
    if (!run) return;
    const t = window.setInterval(() => { if (!document.hidden) invalidate(); }, 33);
    return () => {
      window.clearInterval(t);
      gl.shadowMap.autoUpdate = true;
      invalidate();
    };
  }, [run, gl]);
  const last = useRef(0);
  useFrame((_, dt) => {
    if (!run || !sim) return;
    sim.update(dt);
    const now = performance.now();
    gl.shadowMap.autoUpdate = mode === 'sun';
    if (now - last.current > 500) { last.current = now; gl.shadowMap.needsUpdate = true; }
  });
  return sim ? <primitive object={sim.group} /> : null;
});

/** Метки подходящих вариантов: при включённых условиях «Дополнительно» видны и сквозь дома; клик — выбор и перелёт. */
export function Pins() {
  const f = useShowcase((s) => s.filters);
  const ids = useShowcase((s) => s.matchIds);
  const units = useShowcase((s) => s.units);
  const buildings = useShowcase((s) => s.buildings);
  const on = extraOn(f);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const group = useMemo(() => {
    if (!on) return null;
    const by = new Map(buildings.map((b) => [b.id, b]));
    const list = units.filter((u) => (u.category === 'apartment' || u.category === 'commercial') && ids.has(u.id)).flatMap((u) => {
      const b = by.get(u.buildingId);
      if (!b) return [];
      const { pos, normal } = unitAnchor(b, u);
      return [{ id: u.id, building: b.id, x: pos[0] + normal[0] * 0.4, y: pos[1], z: pos[2] + normal[2] * 0.4, color: STATUS[u.status].color, free: u.status === 'free' }];
    });
    const tops = Object.fromEntries(buildings.filter((b) => b.kind === 'residential').map((b) => [b.id, [b.x, PIVOT_Y + buildingTop(b) + 1, b.z] as [number, number, number]]));
    return ZHK3D.pins.build(THREE, list, tops);
  }, [on, ids, units, buildings]);
  const hit = useMemo(() => {
    const o = new THREE.Object3D();
    o.raycast = (rc: THREE.Raycaster, out: THREE.Intersection[]) => {
      if (!group) return;
      const px = ((camera.fov * Math.PI) / 180) / Math.max(1, size.height);
      const p = ZHK3D.pins.pickRay(THREE, group, rc.ray, px * (group.userData.mode === 'building' ? 20 : 12));
      if (p) out.push({ distance: 0.01, point: new THREE.Vector3(p.x, p.y, p.z), object: o, pin: p } as unknown as THREE.Intersection);
    };
    return o;
  }, [group, camera, size.height]);
  useEffect(() => {
    invalidate();
    (window as unknown as Record<string, unknown>).__pins = group;
    return () => { if (group) ZHK3D.pins.dispose(group); };
  }, [group]);
  if (!group) return null;
  const pinOf = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.intersections.find((i) => i.object === hit) as unknown as { pin?: { id: string; n: number } } | undefined)?.pin;
  return (
    <>
      <primitive object={group} />
      <primitive
        object={hit}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => { if (isTouchEvent(e)) return; e.stopPropagation(); const p = pinOf(e); if (p?.n === 1) useShowcase.getState().setHover(p.id, { x: e.clientX, y: e.clientY }); }}
        onPointerOut={(e: ThreeEvent<PointerEvent>) => { if (!isTouchEvent(e)) useShowcase.getState().setHover(null); }}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 5) return;
          e.stopPropagation();
          const p = pinOf(e), st = useShowcase.getState(), u = p && st.unitById.get(p.id), b = u && st.buildings.find((x) => x.id === u.buildingId);
          if (!u || !b) return;
          markUnitTap();
          st.tapUnit(u.id);
          const v = focusOn(b, u);
          st.flyTo(v.pos, v.target);
        }}
      />
    </>
  );
}
