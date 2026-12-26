/* Город вокруг района (этап 17): дома и улицы OpenStreetMap одним общим модулем ZHK3D.cityModel вместо условных кварталов. */
import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { cityModel, cityRadius, type CityData } from '../../lib/citymap';
import { neighborBuildings, neighborEnv } from '../../lib/district';
import { streetGap, STREET_TAIL } from '../../lib/context';
import { useProfile, useQuality } from '../../lib/quality';
import { useShowcase } from '../store';

/** «Макет» — светлые бумажные дома, «Текстуры» — цветные. */
const MATTE = { walls: [0xcdc8bd, 0xc2bdb1, 0xd6d2c8, 0xb9b4a8], roofs: [0xb0aca2, 0xa7a399, 0xbab6ac], tiles: [0xb59c8a, 0xa8998c, 0x9da3a7], built: 0xa3a897, park: 0x7fa467, wood: 0x6f965a, sport: 0x90b077, water: 0x6ba6cc, road: 0x777b80, big: 0x5f646a, path: 0x9a968b };
const COLOR = { built: 0x98a088, park: 0x6f9b55, wood: 0x5f8c49, sport: 0x84ab68, water: 0x5599c6, road: 0x6d7176, big: 0x55595f, path: 0x918d82 };

export const CityModel = memo(function CityModel({ data }: { data: CityData }) {
  const geo = useShowcase((s) => s.complex?.geo);
  const buildings = useShowcase((s) => s.buildings);
  const env = useShowcase((s) => s.env);
  const neighbors = useShowcase((s) => s.neighbors);
  const catalog = useShowcase((s) => s.envCatalog);
  const style = useShowcase((s) => s.cityStyle);
  const q = useProfile();
  const mobile = useQuality((s) => s.mobile);
  const eco = useQuality((s) => s.eco);
  const invalidate = useThree((s) => s.invalidate);
  const radius = cityRadius(q, mobile, eco);
  const ring = streetGap(neighbors.length > 0) + 4.5, tail = neighbors.length ? STREET_TAIL.district : STREET_TAIL.city;
  const group = useMemo(
    () => (buildings.length ? cityModel().build(THREE, { data, geo, buildings: [...buildings, ...neighborBuildings(neighbors)], env: [...env, ...neighborEnv(env, neighbors)], catalog, spur: tail - ring, ring, radius, y: 0.02, pal: style === 'matte' ? MATTE : COLOR }) : null),
    [data, geo, buildings, env, neighbors, catalog, radius, style, ring, tail],
  );
  useEffect(() => {
    invalidate();
    (window as unknown as { __city?: unknown }).__city = group?.userData ?? null;
    return () => { (group?.userData as { dispose?: () => void } | undefined)?.dispose?.(); };
  }, [group, invalidate]);
  return group ? <primitive object={group} /> : null;
});
