/* Земля и благоустройство: макетное основание, газон площадки, улицы с разметкой, деревья по периметру. */
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate } from '@react-three/fiber';
import { siteStreets } from '../../lib/context';
import { groundTexture } from '../../lib/textures';
import { useShowcase } from '../store';
import { Tree } from './Env';
import { Courtyard } from './Courtyard';
import { findParking, trenchPolygon } from '../../lib/parking';
import { parkToWorld } from './ParkingXray';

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
  const { roads, lawn, bounds } = st;
  const sectional = buildings.some((b) => !!b.geometry);
  const R = 420;
  const xray = useShowcase((s) => s.mode === 'parking');
  const site = useMemo(() => findParking(buildings), [buildings]);
  const discGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.absarc(bounds.cx, -bounds.cz, R, 0, Math.PI * 2, false);
    if (site) {
      const pts = trenchPolygon(site.geo, xray).map(([x, z]) => {
        const [wx, wz] = parkToWorld(site.building, x, z);
        return new THREE.Vector2(wx, -wz);
      });
      shape.holes.push(new THREE.Path(pts));
    }
    const g = new THREE.ShapeGeometry(shape, 64);
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - bounds.cx) / (2 * R) + 0.5, (pos.getY(i) + bounds.cz) / (2 * R) + 0.5);
    return g;
  }, [xray, site, bounds.cx, bounds.cz]);
  const lawnGeo = useMemo(() => {
    const x0 = lawn.cx - lawn.w / 2, z0 = lawn.cz - lawn.d / 2;
    const shape = new THREE.Shape();
    shape.moveTo(x0, -z0); shape.lineTo(x0 + lawn.w, -z0); shape.lineTo(x0 + lawn.w, -(z0 + lawn.d)); shape.lineTo(x0, -(z0 + lawn.d)); shape.closePath();
    if (site) {
      const pts = trenchPolygon(site.geo, false).map(([x, z]) => {
        const [wx, wz] = parkToWorld(site.building, x, z);
        return new THREE.Vector2(wx, -wz);
      });
      if (pts.every((p) => p.x > x0 + 0.2 && p.x < x0 + lawn.w - 0.2 && -p.y > z0 + 0.2 && -p.y < z0 + lawn.d - 0.2)) shape.holes.push(new THREE.Path(pts));
    }
    return new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
  }, [lawn.cx, lawn.cz, lawn.w, lawn.d, site]);
  useEffect(() => () => lawnGeo.dispose(), [lawnGeo]);
  useEffect(() => () => discGeo.dispose(), [discGeo]);
  const trees: [number, number, number][] = sectional ? [] : [
    [bounds.minX + 4, 0.2, bounds.maxZ - 12],
    [bounds.maxX - 6, 0.2, bounds.maxZ - 14],
    [bounds.minX + 6, 0.2, bounds.minZ + 10],
    [bounds.maxX - 8, 0.2, bounds.minZ + 8],
  ];
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow geometry={discGeo}>
        <meshStandardMaterial map={tex} roughness={1} />
      </mesh>
      {!xray && <mesh rotation-x={-Math.PI / 2} receiveShadow geometry={lawnGeo}>
        <meshStandardMaterial color="#6b9a5a" roughness={0.95} />
      </mesh>}
      {/* улицы с тротуарами и разметкой */}
      {roads.zs.map((z) => (
        <group key={`z${z}`}>
          <mesh position={[bounds.cx, 0.08, z]} receiveShadow>
            <boxGeometry args={[R * 1.6, 0.16, 9]} />
            <meshStandardMaterial color="#3a4048" roughness={0.9} />
          </mesh>
          {sectional && (
            <>
              <mesh position={[bounds.cx, 0.1, z - 6]} receiveShadow><boxGeometry args={[R * 1.6, 0.2, 3]} /><meshStandardMaterial color="#c9c6bd" roughness={0.95} /></mesh>
              <mesh position={[bounds.cx, 0.1, z + 6]} receiveShadow><boxGeometry args={[R * 1.6, 0.2, 3]} /><meshStandardMaterial color="#c9c6bd" roughness={0.95} /></mesh>
            </>
          )}
          <Dashes axis="x" fixed={z} from={bounds.cx - 140} to={bounds.cx + 140} />
        </group>
      ))}
      {roads.xs.map((x) => (
        <group key={`x${x}`}>
          <mesh position={[x, 0.08, bounds.cz]} receiveShadow>
            <boxGeometry args={[9, 0.16, R * 1.6]} />
            <meshStandardMaterial color="#3a4048" roughness={0.9} />
          </mesh>
          {sectional && (
            <>
              <mesh position={[x - 6, 0.1, bounds.cz]} receiveShadow><boxGeometry args={[3, 0.2, R * 1.6]} /><meshStandardMaterial color="#c9c6bd" roughness={0.95} /></mesh>
              <mesh position={[x + 6, 0.1, bounds.cz]} receiveShadow><boxGeometry args={[3, 0.2, R * 1.6]} /><meshStandardMaterial color="#c9c6bd" roughness={0.95} /></mesh>
            </>
          )}
          <Dashes axis="z" fixed={x} from={bounds.cz - 140} to={bounds.cz + 140} />
        </group>
      ))}
      {sectional && !xray && <Courtyard />}
      {trees.map((p, i) => <Tree key={i} position={p} scale={1.15} seed={i + 10} />)}
    </group>
  );
}

export const Ground = memo(GroundImpl);
