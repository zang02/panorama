/* 3D-сцена витрины: небо, солнце, мягкие тени, корпуса, район, городской контекст, камера. */
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, Sky } from '@react-three/drei';
import * as THREE from 'three';
import type { Building, Unit } from '../../api/client';
import { PIVOT_Y, buildingTop, siteBounds } from '../../lib/layout';
import { useShowcase } from '../store';
import { CameraRig } from './CameraRig';
import { City } from './City';
import { EnvObjects } from './Env';
import { Ground } from './Ground';
import { Fleet } from './Fleet';
import { LabelLayer, LabelProjector, PILL, useLabel } from './labels';
import { Markers } from './Markers';
import { Parking } from './Parking';
import { GhostQuarter, ParkingXray } from './ParkingXray';
import { findParking } from '../../lib/parking';
import { unitTappedSince } from '../../lib/input';
import { useProfile, useQuality } from '../../lib/quality';
import { resetView } from './views';
import { Residential } from './Residential';

const FOG = '#d4e2ef';

function Lights() {
  const buildings = useShowcase((s) => s.buildings);
  const env = useShowcase((s) => s.env);
  const b = useMemo(() => siteBounds(buildings, env), [buildings, env]);
  const s = Math.max(60, b.radius + 22);
  const sun = useMemo(() => new THREE.Vector3(0.55, 0.62, 0.42).normalize(), []);
  const q = useProfile();
  return (
    <>
      <hemisphereLight args={['#dcecff', '#8a8f86', 0.5]} />
      <directionalLight
        key={q.shadowMap}
        position={[b.cx + sun.x * 160, sun.y * 160, b.cz + sun.z * 160]}
        target-position={[b.cx, 0, b.cz]}
        intensity={2.1}
        color="#fff2dc"
        castShadow={q.shadows}
        shadow-mapSize={[q.shadowMap, q.shadowMap]}
        shadow-camera-left={-s}
        shadow-camera-right={s}
        shadow-camera-top={s}
        shadow-camera-bottom={-s}
        shadow-camera-near={20}
        shadow-camera-far={380}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-radius={3}
      />
      <directionalLight position={[-60, 40, -50]} intensity={0.35} color="#a8c8ff" />
    </>
  );
}

function BuildingLabel({ b }: { b: Building }) {
  useLabel(`b-${b.id}`, { pos: [b.x, PIVOT_Y + buildingTop(b) + 2.4, b.z], text: b.name, className: PILL });
  return null;
}

function BuildingLabels() {
  const buildings = useShowcase((s) => s.buildings);
  return <>{buildings.map((b) => <BuildingLabel key={b.id} b={b} />)}</>;
}

function Buildings() {
  const buildings = useShowcase((s) => s.buildings);
  const units = useShowcase((s) => s.units);
  const byBuilding = useMemo(() => {
    const m = new Map<string, Unit[]>();
    for (const u of units) {
      const l = m.get(u.buildingId);
      if (l) l.push(u);
      else m.set(u.buildingId, [u]);
    }
    return m;
  }, [units]);
  return (
    <>
      {buildings.map((b) =>
        b.kind === 'parking' ? (
          <Parking key={b.id} building={b} units={byBuilding.get(b.id) ?? []} />
        ) : (
          <Residential key={b.id} building={b} units={byBuilding.get(b.id) ?? []} />
        ),
      )}
    </>
  );
}

/** Следит за частотой кадров, пока камера движется (палец на сцене, перелёт), и снижает качество на ступень, если держится ниже ~26 кадров/с.
    Простой между кадрами (frameloop=demand) не считается: учитываются только непрерывные кадры. */
const interact = { until: 0 };
function PerfGuard() {
  const win = useRef<{ n: number; sum: number; skip: number; slow: number }>({ n: 0, sum: 0, skip: 8, slow: 0 });
  const command = useShowcase((s) => s.camera);
  useEffect(() => {
    if (command) interact.until = performance.now() + 3000;
  }, [command]);
  useFrame((_, dt) => {
    const now = performance.now();
    const w = win.current;
    if (now > interact.until || dt > 1.5) {
      w.n = w.sum = w.slow = 0;
      w.skip = 8;
      return;
    }
    if (w.skip > 0) { w.skip--; return; } // первые кадры после покоя: компиляция шейдеров, загрузка
    w.n++;
    w.sum += dt;
    if (w.n < 30) return;
    const avg = w.sum / w.n;
    w.n = w.sum = 0;
    w.slow = avg > 1 / 26 ? w.slow + 1 : 0;
    if (w.slow >= 2 && useQuality.getState().degrade()) {
      w.slow = 0;
      w.skip = 12;
    }
  });
  return null;
}

/** Потеря контекста WebGL (телефон выгрузил вкладку из памяти): не падаем, а ждём восстановления и перерисовываем. */
function ContextGuard() {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const el = gl.domElement;
    const lost = (e: Event) => e.preventDefault();
    const back = () => invalidate();
    el.addEventListener('webglcontextlost', lost);
    el.addEventListener('webglcontextrestored', back);
    return () => {
      el.removeEventListener('webglcontextlost', lost);
      el.removeEventListener('webglcontextrestored', back);
    };
  }, [gl, invalidate]);
  return null;
}

export default function Scene3D() {
  const q = useProfile();
  const tap = useRef<{ t: number; x: number; y: number } | null>(null);
  const downAt = useRef<{ x: number; y: number; t: number } | null>(null);
  const hovering = useShowcase((s) => s.hoverId !== null);
  const setHover = useShowcase((s) => s.setHover);
  const select = useShowcase((s) => s.select);
  const env = useShowcase((s) => s.env);
  const sectional = useShowcase((s) => s.buildings.some((b) => !!b.geometry));
  const xray = useShowcase((s) => s.mode === 'parking');
  const buildingsAll = useShowcase((s) => s.buildings);
  const site = useMemo(() => findParking(buildingsAll), [buildingsAll]);
  const down = useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      className="absolute inset-0"
      style={{ cursor: hovering ? 'pointer' : 'grab' }}
      onPointerDown={(e) => {
        down.current = { x: e.clientX, y: e.clientY };
        downAt.current = { x: e.clientX, y: e.clientY, t: performance.now() };
        interact.until = Infinity;
      }}
      onPointerUp={(e) => {
        interact.until = performance.now() + 800;
        // двойной тап по пустому месту (не по квартире) возвращает камеру в исходное положение
        const d = downAt.current;
        downAt.current = null;
        if (e.pointerType !== 'touch' || !d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 350) {
          tap.current = null;
          return;
        }
        const t0 = d.t;
        window.setTimeout(() => {
          if (unitTappedSince(t0)) { tap.current = null; return; }
          const p = tap.current;
          if (p && t0 - p.t < 350 && Math.hypot(d.x - p.x, d.y - p.y) < 40) {
            tap.current = null;
            resetView();
          } else tap.current = { t: t0, x: d.x, y: d.y };
        }, 0);
      }}
      onPointerLeave={(e) => e.pointerType !== 'touch' && setHover(null)}
      data-testid="scene"
      data-quality={q.level}
      data-eco={q.eco ? '1' : '0'}
      data-dpr={q.dpr}
    >
      <Canvas
        frameloop="demand"
        shadows="percentage"
        dpr={[1, q.dpr]}
        camera={{ fov: 42, near: 0.5, far: 1400, position: [60, 40, 70] }}
        gl={{ antialias: q.antialias, powerPreference: 'high-performance' }}
        onPointerMissed={(e) => {
          const d = down.current;
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
          select(null);
          useShowcase.getState().clearPreview();
        }}
      >
        <fog attach="fog" args={[FOG, 150, 520]} />
        <Sky distance={4500} sunPosition={[55, 62, 42]} turbidity={3.2} rayleigh={1.1} mieCoefficient={0.004} mieDirectionalG={0.8} />
        <Environment resolution={128} frames={1} environmentIntensity={0.75}>
          <color attach="background" args={['#a9c6e2']} />
          <Lightformer form="rect" intensity={2.4} position={[0, 12, 0]} rotation-x={Math.PI / 2} scale={[60, 60, 1]} color="#eef5ff" />
          <Lightformer form="rect" intensity={1.7} position={[-14, 5, 10]} rotation-y={Math.PI / 2} scale={[40, 9, 1]} color="#fff0d8" />
          <Lightformer form="rect" intensity={1.1} position={[14, 4, -12]} rotation-y={-Math.PI / 2} scale={[40, 9, 1]} color="#cfe3ff" />
          <Lightformer form="rect" intensity={0.5} position={[0, 2, 16]} scale={[40, 6, 1]} color="#ffffff" />
        </Environment>
        <Lights />
        <Ground />
        {xray && site ? (
          <>
            <GhostQuarter />
            <ParkingXray site={site} />
          </>
        ) : (
          <>
            <Buildings />
            <EnvObjects env={sectional ? env.filter((e) => e.type !== 'courtyard') : env} />
            <Fleet />
            <Suspense fallback={null}>
              <City />
            </Suspense>
            <BuildingLabels />
            <Markers />
          </>
        )}
        <LabelProjector />
        <CameraRig />
        <PerfGuard />
        <ContextGuard />
      </Canvas>
      <LabelLayer />
    </div>
  );
}
