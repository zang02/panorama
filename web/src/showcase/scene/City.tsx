/* Городской контекст вокруг ЖК: кварталы Kenney в стиле «макет» (светлый матовый материал) или с родными текстурами. */
import { Suspense, memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { contextRing, type ContextItem } from '../../lib/context';
import { modelUrl } from '../data';
import { neighborBuildings } from '../../lib/district';
import { useShowcase } from '../store';
import { KenneyModel } from './Env';
import { CityModel } from './CityModel';
import { cityMap, useCityData } from '../../lib/citymap';

const SET = 'kenney-city-commercial';

function Item({ it, matte, scale }: { it: ContextItem; matte?: THREE.Material; scale: number }) {
  const far = it.tier === 'far';
  return (
    <group position={[it.x, 0, it.z]} rotation-y={it.rot} scale={far ? [2.1, 1.35, 2.1] : 1}>
      <KenneyModel url={modelUrl(`${SET}/${it.model}`)} scale={scale} matte={matte} cast={!far} />
    </group>
  );
}

/** Есть карта места — настоящие дома вокруг; нет — условные кварталы Kenney. */
function CityImpl() {
  const geo = useShowcase((s) => s.complex?.geo);
  const data = useCityData(geo);
  if (cityMap().covers(geo)) return data ? <CityModel data={data} /> : null;
  return <ContextCity />;
}

function ContextCity() {
  const complexId = useShowcase((s) => s.complexId);
  const buildings = useShowcase((s) => s.buildings);
  const env = useShowcase((s) => s.env);
  const catalog = useShowcase((s) => s.catalogs[SET]);
  const style = useShowcase((s) => s.cityStyle);
  const envCatalog = useShowcase((s) => s.envCatalog);
  const neighbors = useShowcase((s) => s.neighbors);
  const items = useMemo(
    () => (catalog && complexId ? contextRing(complexId, buildings, env, catalog.context, envCatalog, neighborBuildings(neighbors)) : []),
    [catalog, complexId, buildings, env, envCatalog, neighbors],
  );
  const matte = useMemo(
    () => (style === 'matte' ? new THREE.MeshStandardMaterial({ color: 0xd8d4cb, roughness: 1, metalness: 0 }) : undefined),
    [style],
  );
  useEffect(() => {
    const seen = new Set(items.map((i) => i.model));
    seen.forEach((m) => useGLTF.preload(modelUrl(`${SET}/${m}`), false));
  }, [items]);
  if (!catalog) return null;
  return (
    <group>
      {items.map((it) => (
        <Suspense key={it.id} fallback={null}>
          <Item it={it} matte={matte} scale={catalog.scale} />
        </Suspense>
      ))}
    </group>
  );
}

export const City = memo(CityImpl);
