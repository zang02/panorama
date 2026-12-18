/* Солнце в сцене: направление, цвет и сила света по высоте, цвет неба и тумана, диск солнца. Вне режима «Солнце» — прежний свет. */
import { useMemo } from 'react';
import * as THREE from 'three';
import { useShowcase } from '../store';
import { sunVector } from '../../lib/sun';
import { useSunTime } from '../ui/SunPanel';

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const WARM = new THREE.Color('#ff8f4a');
const DAY = new THREE.Color('#fff2dc');
const FOG_LOW = new THREE.Color('#e9b98f');
const FOG_DAY = new THREE.Color('#d4e2ef');

export interface SunScene {
  on: boolean;
  /** Единичный вектор на солнце в сцене. */
  dir: THREE.Vector3;
  alt: number;
  color: THREE.Color;
  intensity: number;
  hemi: number;
  env: number;
  fog: THREE.Color;
  turbidity: number;
  rayleigh: number;
}

const OFF: SunScene = {
  on: false,
  dir: new THREE.Vector3(0.55, 0.62, 0.42).normalize(),
  alt: 40,
  color: new THREE.Color('#fff2dc'),
  intensity: 2.1,
  hemi: 0.5,
  env: 0.75,
  fog: new THREE.Color('#d4e2ef'),
  turbidity: 3.2,
  rayleigh: 1.1,
};

export function useSunScene(): SunScene {
  const on = useShowcase((s) => s.mode === 'sun');
  const t = useSunTime();
  return useMemo(() => {
    if (!on) return OFF;
    const [x, y, z] = sunVector(t.az, t.alt, t.geo.northDeg);
    const k = smooth(0, 30, t.alt); // 0 — у горизонта, 1 — высоко
    return {
      on: true,
      dir: new THREE.Vector3(x, y, z).normalize(),
      alt: t.alt,
      color: WARM.clone().lerp(DAY, smooth(0, 22, t.alt)),
      intensity: 0.55 + 1.75 * smooth(0, 24, t.alt),
      hemi: 0.22 + 0.3 * k,
      env: 0.32 + 0.43 * k,
      fog: FOG_LOW.clone().lerp(FOG_DAY, smooth(0, 20, t.alt)),
      turbidity: 3.2 + 6 * (1 - k),
      rayleigh: 1.1 + 1.6 * (1 - k),
    };
  }, [on, t.az, t.alt, t.geo.northDeg]);
}

/** Диск солнца на небе: яркий круг в направлении dir, не затуманивается. */
export function SunDisc({ sun, center }: { sun: SunScene; center: [number, number] }) {
  if (!sun.on || sun.alt <= -0.5) return null;
  const d = 1150;
  return (
    <mesh position={[center[0] + sun.dir.x * d, sun.dir.y * d, center[1] + sun.dir.z * d]} renderOrder={5} raycast={() => null} data-testid="sun-disc">
      <sphereGeometry args={[34, 24, 12]} />
      <meshBasicMaterial color={sun.alt < 8 ? '#ffb069' : '#fff7d6'} fog={false} toneMapped={false} />
    </mesh>
  );
}
