/* «Вид из окна» внутри 3D-сцены: пока store.windowView задан, камерой управляет общий модуль ZHK3D.windowView (окна комнат, осмотр, зум). */
import { useEffect } from 'react';
import type { PerspectiveCamera } from 'three';
import { useThree } from '@react-three/fiber';
import { PIVOT_Y } from '../../lib/layout';
import { unitLabel } from '../../lib/numbering';
import { geoOfComplex } from '../../lib/sun';
import { useShowcase } from '../store';
import type { WindowViewHandle } from '../../lib/windowview';

export function WindowView() {
  const id = useShowcase((s) => s.windowView);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!id) return;
    const st = useShowcase.getState();
    const unit = st.unitById.get(id);
    const building = st.buildings.find((b) => b.id === unit?.buildingId);
    let alive = true;
    const done = () => { if (alive) useShowcase.getState().setWindowView(null); };
    let v: WindowViewHandle | null = null;
    // модуль раскладок комнат загружается вместе с первым открытием
    if (!unit || !building) return done();
    void import('../../lib/windowview').then(({ windowView }) => {
      if (!alive) return;
      v = windowView().open({ unit, building, buildings: st.buildings, geo: geoOfComplex(st.complex), label: unitLabel(unit), camera, baseY: PIVOT_Y, invalidate: () => invalidate(), onClose: done });
      if (!v) return done();
      (window as unknown as { __windowView?: unknown }).__windowView = v;
    });
    return () => {
      alive = false;
      v?.close();
      delete (window as unknown as { __windowView?: unknown }).__windowView;
    };
  }, [id, camera, invalidate]);
  return null;
}
