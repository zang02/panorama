/* Карта города (этап 17): открывает общий модуль ZHK3D.cityMap поверх витрины, пока задано store.cityMap. */
import { useEffect } from 'react';
import type { Building } from '../../api/client';
import { cityMap, type MapComplex } from '../../lib/citymap';
import { unitLabel } from '../../lib/numbering';
import { formatPriceShort } from '../../lib/format';
import { buildingTop, geoOf } from '../../lib/layout';
import { useComplexes } from '../data';
import { useShowcase } from '../store';

function flyToBuilding(b: Building) {
  const a = (b.rot * Math.PI) / 180, L = geoOf(b)?.length ?? 30, H = buildingTop(b), r = Math.max(L, H) * 1.15 + 22;
  useShowcase.getState().flyTo([b.x + Math.sin(a) * r + Math.cos(a) * L * 0.35, H * 0.85 + 14, b.z + Math.cos(a) * r - Math.sin(a) * L * 0.35], [b.x, H * 0.42, b.z]);
}

export default function CityMapHost() {
  const req = useShowcase((s) => s.cityMap);
  const list = useComplexes().data;
  useEffect(() => {
    if (!req) return;
    const st = useShowcase.getState();
    const own = st.complex;
    if (!own) return;
    const unit = req.unit ? st.unitById.get(req.unit) ?? null : null;
    const building = unit ? st.buildings.find((b) => b.id === unit.buildingId) ?? null : null;
    const full: MapComplex[] = [own, ...st.neighbors];
    const rest = (list ?? []).filter((c) => c.geo && !full.some((f) => f.id === c.id)).map((c) => ({ id: c.id, name: c.name, geo: c.geo, buildings: [], env: [] }));
    const counts: Record<string, number> = {};
    for (const u of st.units) if (u.status === 'free' && (u.category === 'apartment' || u.category === 'commercial') && st.matchIds.has(u.id)) counts[u.buildingId] = (counts[u.buildingId] ?? 0) + 1;
    let alive = true;
    const m = cityMap().open({
      complexes: [...full, ...rest], complexId: own.id, unit, building, buildings: st.buildings, counts,
      label: unit ? unitLabel(unit) : '', sub: unit && building ? `${building.name}, ${unit.floor} этаж` : '',
      stats: (b) => {
        const free = st.units.filter((u) => u.buildingId === b.id && u.category === 'apartment' && u.status === 'free');
        return free.length ? `Свободно квартир: ${free.length}, от ${formatPriceShort(Math.min(...free.map((u) => u.price)))}` : '';
      },
      onOpen3d: (cid, bid) => {
        const s = useShowcase.getState();
        if (cid !== s.complexId) return s.setComplexId(cid);
        s.set({ mode: 'scene' });
        const b = bid && s.buildings.find((x) => x.id === bid);
        if (b) flyToBuilding(b);
      },
      onClose: () => { if (alive) useShowcase.getState().openMap(null); },
    });
    (window as unknown as { __cityMap?: unknown }).__cityMap = m;
    return () => {
      alive = false;
      m.close();
      delete (window as unknown as { __cityMap?: unknown }).__cityMap;
    };
    // список ЖК нужен только в момент открытия
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);
  return null;
}
