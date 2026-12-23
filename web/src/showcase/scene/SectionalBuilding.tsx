/* Секционный корпус (контракт 1.2): статика из sectional.ts + интерактивные окна квартир (Cells). */
import { terraces } from '../../lib/terraces';
import { TerraceMarks } from './TerraceMarks';
import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Building, Unit } from '../../api/client';
import { MATERIALS, PIVOT_Y, rotAngle, type BuildingGeometry } from '../../lib/layout';
import { Cells, type CellPlacement } from './Cells';
import { applyPhoto, TILE_M } from '../../lib/textures';
import { glassMaterial, groundCladding, wallMaterial } from './materials';
import { buildSectional } from './sectional';
import { ZHK3D } from '../../lib/zhk3d';
import { useShowcase } from '../store';

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/** Входные группы с пандусами у каждого входа geometry.entrances (общий модуль ZHK3D.buildPorch). */
function Porches({ geo }: { geo: BuildingGeometry }) {
  const catalog = useShowcase((s) => s.envCatalog) as { porch?: unknown } | null;
  const items = useMemo(() => {
    if (!ZHK3D.buildPorch) return [];
    return (geo.entrances ?? []).map((en) => {
      const sec = geo.sections.find((x) => x.index === en.section);
      const c = (en.from + en.to) / 2;
      const mid = sec ? (sec.x0 + sec.x1) / 2 : 0;
      const back = en.side !== 'front';
      const worldDir: 1 | -1 = c < mid ? -1 : 1;
      const obj = ZHK3D.buildPorch!(THREE, catalog?.porch, { rampDir: back ? ((-worldDir) as 1 | -1) : worldDir, doorW: en.to - en.from });
      obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.raycast = () => null; }
      });
      return { key: `${en.section}-${en.side}-${en.from}`, obj, pos: [c, 0, back ? -geo.depth / 2 : geo.depth / 2] as [number, number, number], ry: back ? Math.PI : 0 };
    });
  }, [geo, catalog]);
  return <>{items.map((i) => <primitive key={i.key} object={i.obj} position={i.pos} rotation-y={i.ry} />)}</>;
}

function SectionalImpl({ building: b, geo, units }: { building: Building; geo: BuildingGeometry; units: Unit[] }) {
  const model = useMemo(() => buildSectional(geo, units), [geo, units]);
  useEffect(() => () => {
    const { panes: _p, terraceTex: _t, ...geos } = model;
    Object.values(geos).forEach((g) => g.dispose());
  }, [model]);

  const m = MATERIALS[b.material] ?? MATERIALS.glass;
  const wall = useMemo(() => wallMaterial(b.material, b.color), [b.material, b.color]);
  const base = useMemo(() => {
    // цоколь: светлая кладка (CC0) с тем же оттенком, что у фасада; без фото — цвет фасада, смешанный с обрамлением
    const col = new THREE.Color(b.color ?? m.core).lerp(new THREE.Color(m.trim), 0.5);
    return applyPhoto(new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 }), 'stone-masonry', { uvMeters: TILE_M, tint: 0.4 });
  }, [b.material, b.color, m.trim]);
  const plinth = useMemo(() => groundCladding(b), [b.material, b.groundMaterial, b.color]);
  const trim = useMemo(() => applyPhoto(new THREE.MeshStandardMaterial({ color: new THREE.Color(m.trim).lerp(new THREE.Color(0xf2efe8), 0.62), roughness: 0.6, metalness: 0.05 }), 'concrete-smooth', { uvMeters: TILE_M, tint: 0.5, normal: false }), [m.trim]);
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x151c27, roughness: 0.35, metalness: 0.3 }), []);
  const glass = useMemo(() => glassMaterial(b.material, 0.55), [b.material]);
  const roof = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.95 }), []);
  const signs = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x222222 }), []);

  const terrace = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), []);
  const terraceMats = useMemo(() => model.terraceTex.map(({ tex }) => applyPhoto(new THREE.MeshStandardMaterial({ color: terraces().TEX_REF[tex], vertexColors: true, roughness: 0.95 }), tex, { uvMeters: TILE_M, tint: tex === 'terrace-wood' ? 0.7 : 0.25 })), [model]);
  useEffect(() => () => { model.terraceTex.forEach((t) => t.geometry.dispose()); terraceMats.forEach((m) => m.dispose()); }, [model, terraceMats]);

  const placements = useMemo<CellPlacement[]>(() => model.panes.map((p) => ({ position: p.position, scale: p.scale })), [model]);
  const owners = useMemo(() => model.panes.map((p) => p.unit), [model]);

  return (
    <group position={[b.x, PIVOT_Y, b.z]} rotation-y={rotAngle(b.rot)}>
      {/* оболочки перекрывают лучи к окнам за корпусом, чтобы клик не «проваливался» сквозь здание */}
      <mesh geometry={model.wall} material={wall} castShadow receiveShadow onPointerMove={stop} onClick={stop} />
      <mesh geometry={model.base} material={base} castShadow receiveShadow onPointerMove={stop} onClick={stop} />
      <mesh geometry={model.plinth} material={plinth} castShadow receiveShadow onPointerMove={stop} onClick={stop} />
      <mesh geometry={model.trim} material={trim} castShadow receiveShadow raycast={() => null} />
      <mesh geometry={model.roof} material={roof} receiveShadow raycast={() => null} />
      <mesh geometry={model.dark} material={dark} raycast={() => null} />
      <mesh geometry={model.signs} material={signs} raycast={() => null} />
      <mesh geometry={model.terrace} material={terrace} castShadow receiveShadow raycast={() => null} />
      {model.terraceTex.map((t, i) => <mesh key={t.tex} geometry={t.geometry} material={terraceMats[i]} castShadow receiveShadow raycast={() => null} />)}
      <mesh geometry={model.glass} material={glass} raycast={() => null} />
      <Porches geo={geo} />
      <Cells building={b} units={units} placements={placements} owners={owners} />
      <TerraceMarks geo={geo} units={units} />
    </group>
  );
}

export const SectionalBuilding = memo(SectionalImpl);
