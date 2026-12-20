/* Район Arena City в сцене: метки очередей над квадратами активного ЖК, соседние ЖК контекстом
   (упрощённые объёмы корпусов; полная детализация — только ?q=high), метки-переключатели над соседями. */
import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Building, Complex } from '../../api/client';
import { ZHK3D } from '../../lib/zhk3d';
import { PIVOT_Y, buildingTop, geoOf, siteBounds } from '../../lib/layout';
import { buildMassing } from '../../lib/massing';
import { neighborBuildings, neighborEnv } from '../../lib/district';
import { phaseBounds, phaseBuildings, phaseTitle, phasesOf } from '../../lib/phases';
import { useQuality } from '../../lib/quality';
import { useShowcase } from '../store';
import { YardsOf } from './Courtyard';
import { EnvObjects } from './Env';
import { PILL_BUILDING, PILL_NEIGHBOR, PILL_NEIGHBOR_COMPACT, PILL_PHASE, PILL_PHASE_COMPACT, useLabel } from './labels';
import { useMediaQuery } from '../ui/common';
import { shortComplexName } from '../../lib/phases';
import { stageLine } from '../../lib/finance';

/** Узкий экран (< 768 px): подписи сокращаются. */
const useNarrow = () => useMediaQuery('(max-width: 767px)');
import { SectionalBuilding } from './SectionalBuilding';

function PhaseLabel({ phase }: { phase: string }) {
  const buildings = useShowcase((s) => s.buildings);
  const name = useShowcase((s) => s.complex?.name ?? '');
  const active = useShowcase((s) => s.filters.phases.includes(phase));
  const narrow = useNarrow();
  const b = useMemo(() => phaseBounds(buildings, phase), [buildings, phase]);
  const stage = useMemo(() => stageLine(phaseBuildings(buildings, phase)[0]), [buildings, phase]);
  const top = useMemo(() => Math.max(...phaseBuildings(buildings, phase).map(buildingTop)), [buildings, phase]);
  useLabel(`ph-${phase}`, {
    pos: [b.cx, PIVOT_Y + top + 9, b.cz],
    text: narrow ? phase : phaseTitle(name, phase),
    title: narrow ? `${phaseTitle(name, phase)} · ${stage}` : `${phaseTitle(name, phase)} · ${stage}`,
    sub: narrow ? undefined : stage,
    className: (narrow ? PILL_PHASE_COMPACT : PILL_PHASE) + (active ? ' !bg-emerald-600/90 ring-emerald-200/70' : ''),
    action: `phase:${phase}`,
    testId: 'phase-label',
  });
  return null;
}

/** Метки очередей «Arena City Park A» над квадратами. */
export function PhaseLabels() {
  const buildings = useShowcase((s) => s.buildings);
  const phases = useMemo(() => phasesOf(buildings), [buildings]);
  return <>{phases.map((p) => <PhaseLabel key={p} phase={p} />)}</>;
}

/** Мелкие метки корпусов («A1»): видны при приближении. */
export function BuildingCodeLabel({ id }: { id: string }) {
  const b = useShowcase((s) => s.buildings.find((x) => x.id === id));
  useLabel(`b-${id}`, b ? { pos: [b.x, PIVOT_Y + buildingTop(b) + 1.6, b.z], text: b.code || b.name, className: PILL_BUILDING, maxDist: 150 } : null);
  return null;
}

function NeighborLabel({ n }: { n: Complex }) {
  const bs = useMemo(() => n.buildings.filter((b) => b.kind === 'residential'), [n]);
  const bounds = useMemo(() => siteBounds(bs, []), [bs]);
  const top = useMemo(() => Math.max(10, ...bs.map(buildingTop)), [bs]);
  const narrow = useNarrow();
  useLabel(`nb-${n.id}`, { pos: [bounds.cx, PIVOT_Y + top + 30, bounds.cz], text: narrow ? shortComplexName(n.name).replace(/^Arena City\s+/i, '') : n.name, title: narrow ? n.name : undefined, className: narrow ? PILL_NEIGHBOR_COMPACT : PILL_NEIGHBOR, action: `complex:${n.id}`, testId: 'neighbor-label' });
  return null;
}

/** Одна метка «ЖК «…»» над каждым соседом; клик — переключение на этот ЖК. */
export function NeighborLabels() {
  const neighbors = useShowcase((s) => s.neighbors);
  return <>{neighbors.map((n) => <NeighborLabel key={n.id} n={n} />)}</>;
}

/** Объёмы корпусов соседей: общий модуль ZHK3D.massingMany (стены с текстурой окон и кровли — два меша на весь ЖК), без статусов и событий. */
function Massing({ buildings }: { buildings: Parameters<typeof buildMassing>[0] }) {
  const group = useMemo(() => {
    if (!ZHK3D?.massingMany) return null;
    const g = ZHK3D.massingMany(THREE, buildings, { y0: PIVOT_Y });
    g.traverse((o) => { (o as THREE.Mesh).raycast = () => null; });
    return g;
  }, [buildings]);
  useEffect(() => () => {
    group?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
  }, [group]);
  return group ? <primitive object={group} /> : null;
}

/** ?q=high: подробные корпуса (стены, цоколь, обрамление, входные группы) с лентами окон поверх — без квартир и событий. */
function Detailed({ buildings }: { buildings: Building[] }) {
  const geo = useMemo(() => buildMassing(buildings, { walls: false }), [buildings]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 }), []);
  useEffect(() => () => geo?.dispose(), [geo]);
  return (
    <>
      {buildings.map((b) => <SectionalBuilding key={b.id} building={b} geo={geoOf(b)!} units={noUnits} />)}
      {geo && <mesh geometry={geo} material={mat} raycast={() => null} frustumCulled={false} />}
    </>
  );
}

const noUnits: never[] = [];

function NeighborImpl({ n, full }: { n: Complex; full: boolean }) {
  const res = useMemo(() => n.buildings.filter((b) => b.kind === 'residential' && geoOf(b)), [n]);
  return (
    <group name={`neighbor-${n.id}`} data-neighbor={n.id}>
      {full ? <Detailed buildings={res} /> : <Massing buildings={res} />}
      <YardsOf buildings={res} env={n.env} variant="neighbor" />
    </group>
  );
}
const Neighbor = memo(NeighborImpl);

/** Соседние ЖК района и их внешние объекты (улицы, аллеи, общие здания) без повторов. */
export function Neighbors() {
  const neighbors = useShowcase((s) => s.neighbors);
  const env = useShowcase((s) => s.env);
  const full = useQuality((s) => s.forced && s.level === 'high');
  const extraEnv = useMemo(() => neighborEnv(env, neighbors), [env, neighbors]);
  const all = useMemo(() => [...env, ...extraEnv], [env, extraEnv]);
  if (!neighbors.length) return null;
  return (
    <>
      {neighbors.map((n) => <Neighbor key={n.id} n={n} full={full} />)}
      <EnvObjects env={extraEnv} all={all} />
    </>
  );
}

export { neighborBuildings };
