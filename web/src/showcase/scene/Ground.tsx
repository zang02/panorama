/* Земля и благоустройство: макетное основание, газон площадки, улицы с разметкой, деревья по периметру. */
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate } from '@react-three/fiber';
import { siteStreets } from '../../lib/context';
import { groundTexture } from '../../lib/textures';
import { useShowcase } from '../store';
import { Tree } from './Env';

const dummy = new THREE.Object3D();

function Dashes({ from, to, fixed, axis }: { from: number; to: number; fixed: number; axis: 'x' | 'z' }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = Math.floor((to - from) / 7) + 1;
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    for (let i = 0; i < n; i++) {
      const v = from + i * 7;
      dummy.position.set(axis === 'x' ? v : fixed, 0.1, axis === 'x' ? fixed : v);
      dummy.scale.set(axis === 'x' ? 3.4 : 0.3, 1, axis === 'x' ? 0.3 : 3.4);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [from, n, fixed, axis]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} raycast={() => null} frustumCulled={false}>
      <boxGeometry args={[1, 0.02, 1]} />
      <meshStandardMaterial color="#e9eef2" roughness={0.8} />
    </instancedMesh>
  );
}

function GroundImpl() {
  const buildings = useShowcase((s) => s.buildings);
  const env = useShowcase((s) => s.env);
  const st = useMemo(() => siteStreets(buildings, env), [buildings, env]);
  const tex = useMemo(() => groundTexture('#c3c8c0', '#c9d3dc'), []);
  useEffect(() => () => tex.dispose(), [tex]);
  const { roadX, roadZ, lawn, bounds } = st;
  const R = 420;
  const trees: [number, number, number][] = [
    [bounds.minX + 4, 0.2, bounds.maxZ - 12],
    [bounds.maxX - 6, 0.2, bounds.maxZ - 14],
    [bounds.minX + 6, 0.2, bounds.minZ + 10],
    [bounds.maxX - 8, 0.2, bounds.minZ + 8],
  ];
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow position={[bounds.cx, 0, bounds.cz]}>
        <circleGeometry args={[R, 64]} />
        <meshStandardMaterial map={tex} roughness={1} />
      </mesh>
      <mesh position={[lawn.cx, 0.1, lawn.cz]} receiveShadow>
        <boxGeometry args={[lawn.w, 0.2, lawn.d]} />
        <meshStandardMaterial color="#6b9a5a" roughness={0.95} />
      </mesh>
      {/* улицы: широкая вдоль фасадов и поперечная */}
      <mesh position={[bounds.cx, 0.08, roadZ]} receiveShadow>
        <boxGeometry args={[R * 1.6, 0.16, 9]} />
        <meshStandardMaterial color="#3a4048" roughness={0.9} />
      </mesh>
      <mesh position={[roadX, 0.08, bounds.cz]} receiveShadow>
        <boxGeometry args={[9, 0.16, R * 1.6]} />
        <meshStandardMaterial color="#3a4048" roughness={0.9} />
      </mesh>
      <Dashes axis="x" fixed={roadZ} from={bounds.cx - 140} to={bounds.cx + 140} />
      <Dashes axis="z" fixed={roadX} from={bounds.cz - 140} to={bounds.cz + 140} />
      {trees.map((p, i) => <Tree key={i} position={p} scale={1.15} seed={i + 10} />)}
    </group>
  );
}

export const Ground = memo(GroundImpl);
