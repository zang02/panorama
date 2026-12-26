/* Земля и благоустройство: макетное основание, газон площадки, улицы с разметкой, деревья по периметру. */
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate } from '@react-three/fiber';
import { siteStreets, STREET_TAIL } from '../../lib/context';
import { applyPhoto, scaleBoxUV, groundTexture, roadTopUV, usePhotoReady } from '../../lib/textures';
import { useShowcase } from '../store';
import { Tree } from './Env';
import { Courtyard } from './Courtyard';
import { trenchPolygon } from '../../lib/parking';
import { neighborBuildings } from '../../lib/district';
import { useParkingSite, useParkingSites } from '../parkingSite';
import { cityMap, cityRadius } from '../../lib/citymap';
import { useProfile, useQuality } from '../../lib/quality';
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
  const neighbors = useShowcase((s) => s.neighbors);
  const extra = useMemo(() => neighborBuildings(neighbors), [neighbors]);
  const st = useMemo(() => siteStreets(buildings, env, extra), [buildings, env, extra]);
  const tex = useMemo(() => groundTexture('#c3c8c0', '#c9d3dc'), []);
  useEffect(() => () => tex.dispose(), [tex]);
  const { roads, lawn, bounds } = st;
  // основание шире района, чтобы край не был виден; с городом вокруг — шире города
  const geo = useShowcase((s) => s.complex?.geo);
  const cityR = cityRadius(useProfile(), useQuality((s) => s.mobile), useQuality((s) => s.eco));
  const R = Math.max(420, bounds.radius + 240, cityMap().covers(geo) ? cityR * 2.2 : 0);
  const asphaltOn = usePhotoReady('asphalt-road');
  const asphalt = useMemo(() => applyPhoto(new THREE.MeshStandardMaterial({ color: '#3a4048', roughness: 0.9 }), 'asphalt-road', { uvMeters: 1, tint: 0.1 }), []);
  const walk = useMemo(() => applyPhoto(new THREE.MeshStandardMaterial({ color: '#c9c6bd', roughness: 0.95 }), 'concrete-rough', { tint: 0.5 }), []);
  const grass = useMemo(() => applyPhoto(new THREE.MeshStandardMaterial({ color: '#6b9a5a', roughness: 0.95 }), 'grass', { tint: 0.35 }), []);
  // улицы: у одиночного ЖК — как раньше (длинные полосы), в районе — на всю его длину и ещё по 60 м за угол
  const tail = extra.length ? STREET_TAIL.district : cityMap().covers(geo) ? STREET_TAIL.city : null;
  const spanX = tail ? bounds.maxX - bounds.minX + 2 * tail : R * 1.6;
  const spanZ = tail ? bounds.maxZ - bounds.minZ + 2 * tail : R * 1.6;
  const walkX = useMemo(() => scaleBoxUV(new THREE.BoxGeometry(spanX, 0.2, 3), spanX, 0.2, 3, 1), [spanX]);
  const walkZ = useMemo(() => scaleBoxUV(new THREE.BoxGeometry(3, 0.2, spanZ), 3, 0.2, spanZ, 1), [spanZ]);
  const roadGeoX = useMemo(() => roadTopUV(new THREE.BoxGeometry(spanX, 0.16, 9), 'x', 9, 6), [spanX]);
  const roadGeoZ = useMemo(() => roadTopUV(new THREE.BoxGeometry(9, 0.16, spanZ), 'z', 9, 6), [spanZ]);
  const sectional = buildings.some((b) => !!b.geometry);
  const xray = useShowcase((s) => s.mode === 'parking');
  const sites = useParkingSites();
  const selected = useParkingSite();
  const discGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.absarc(bounds.cx, -bounds.cz, R, 0, Math.PI * 2, false);
    for (const site of sites) {
      // в режиме «Паркинг» открыто тело выбранного паркинга; у остальных — только проём рампы
      const pts = trenchPolygon(site.geo, xray && site.building.id === selected?.building.id).map(([x, z]) => {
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
  }, [xray, sites, selected, bounds.cx, bounds.cz, R]);
  const lawnGeo = useMemo(() => {
    const x0 = lawn.cx - lawn.w / 2, z0 = lawn.cz - lawn.d / 2;
    const shape = new THREE.Shape();
    shape.moveTo(x0, -z0); shape.lineTo(x0 + lawn.w, -z0); shape.lineTo(x0 + lawn.w, -(z0 + lawn.d)); shape.lineTo(x0, -(z0 + lawn.d)); shape.closePath();
    for (const site of sites) {
      const pts = trenchPolygon(site.geo, false).map(([x, z]) => {
        const [wx, wz] = parkToWorld(site.building, x, z);
        return new THREE.Vector2(wx, -wz);
      });
      if (pts.every((p) => p.x > x0 + 0.2 && p.x < x0 + lawn.w - 0.2 && -p.y > z0 + 0.2 && -p.y < z0 + lawn.d - 0.2)) shape.holes.push(new THREE.Path(pts));
    }
    return new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
  }, [lawn.cx, lawn.cz, lawn.w, lawn.d, sites]);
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
        <primitive object={grass} attach="material" />
      </mesh>}
      {/* улицы с тротуарами и разметкой */}
      {roads.zs.map((z) => (
        <group key={`z${z}`}>
          <mesh position={[bounds.cx, 0.08, z]} receiveShadow geometry={roadGeoX} material={asphalt} />
          {sectional && (
            <>
              <mesh position={[bounds.cx, 0.1, z - 6]} receiveShadow><primitive object={walkX} attach="geometry" /><primitive object={walk} attach="material" /></mesh>
              <mesh position={[bounds.cx, 0.1, z + 6]} receiveShadow><primitive object={walkX} attach="geometry" /><primitive object={walk} attach="material" /></mesh>
            </>
          )}
          {!asphaltOn && <Dashes axis="x" fixed={z} from={bounds.cx - spanX / 2} to={bounds.cx + spanX / 2} />}
        </group>
      ))}
      {roads.xs.map((x) => (
        <group key={`x${x}`}>
          <mesh position={[x, 0.08, bounds.cz]} receiveShadow geometry={roadGeoZ} material={asphalt} />
          {sectional && (
            <>
              <mesh position={[x - 6, 0.1, bounds.cz]} receiveShadow><primitive object={walkZ} attach="geometry" /><primitive object={walk} attach="material" /></mesh>
              <mesh position={[x + 6, 0.1, bounds.cz]} receiveShadow><primitive object={walkZ} attach="geometry" /><primitive object={walk} attach="material" /></mesh>
            </>
          )}
          {!asphaltOn && <Dashes axis="z" fixed={x} from={bounds.cz - spanZ / 2} to={bounds.cz + spanZ / 2} />}
        </group>
      ))}
      {sectional && !xray && <Courtyard />}
      {trees.map((p, i) => <Tree key={i} position={p} scale={1.15} seed={i + 10} />)}
    </group>
  );
}

export const Ground = memo(GroundImpl);
