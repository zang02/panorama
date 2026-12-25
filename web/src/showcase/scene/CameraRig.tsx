/* Камера: OrbitControls с ограничениями, плавные перелёты по командам из стора, автооблёт. */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { flybyRig, siteBounds } from '../../lib/layout';
import { districtExtent } from '../../lib/district';
import { phasesOf } from '../../lib/phases';
import { useShowcase } from '../store';
import { PRESETS, viewAt } from './views';
import { camPose } from './pose';
import { needleAngle } from '../ui/Compass';
import { geoOfComplex } from '../../lib/sun';

interface Tween {
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  t: number;
  dur: number;
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

export function CameraRig() {
  const controls = useRef<OrbitControlsImpl>(null);
  const tween = useRef<Tween | null>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const insets = useShowcase((s) => s.insets);
  const buildings = useShowcase((s) => s.buildings);
  const env = useShowcase((s) => s.env);
  const complexId = useShowcase((s) => s.complexId);
  const command = useShowcase((s) => s.camera);
  const autoRotate = useShowcase((s) => s.autoRotate);
  const buildingsKey = buildings.map((b) => b.id).join(',');
  const neighbors = useShowcase((s) => s.neighbors);
  // район: камера и панорамирование — по всему району (активный ЖК и соседи); ЖК с очередями — по корпусам, объекты улиц длиннее квартала
  const bounds = useMemo(() => (neighbors.length || phasesOf(buildings).length ? districtExtent(buildings, env, neighbors) : siteBounds(buildings, env)), [buildings, env, neighbors]);
  const rig = useMemo(() => flybyRig(buildings), [buildings]);
  const scene = useThree((s) => s.scene);
  // дальняя плоскость — с запасом за концом тумана района (соседи подгружаются после создания камеры)
  useEffect(() => {
    camera.far = Math.max(2400, bounds.radius * 7 * 1.5, camera.far);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, bounds.radius, invalidate]);
  // отладочный доступ для e2e: дальность камеры, туман, пределы орбиты
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__cam = () => {
      const c = controls.current;
      const f = scene.fog as THREE.Fog | null;
      return { pos: camera.position.toArray(), target: c?.target.toArray(), maxDistance: c?.maxDistance, far: camera.far, fogNear: f?.near, fogFar: f?.far, radius: bounds.radius, cx: bounds.cx, cz: bounds.cz };
    };
  }, [camera, scene, bounds]);

  const wv = useShowcase((s) => s.windowView !== null);
  // центр кадра смещается в свободную от панелей область
  useEffect(() => {
    if (wv) { // «Вид из окна» — на весь экран
      tween.current = null;
      camera.clearViewOffset();
      invalidate();
      return;
    }
    const shift = (insets.left - insets.right) / 2;
    camera.setViewOffset(size.width, size.height, -shift, insets.bottom / 2, size.width, size.height);
    invalidate();
  }, [camera, size.width, size.height, insets.left, insets.right, insets.bottom, wv]);

  const start = (pos: [number, number, number], target: [number, number, number], dur = 1.3) => {
    const c = controls.current;
    if (!c) return;
    tween.current = {
      fromPos: camera.position.clone(),
      toPos: new THREE.Vector3(...pos),
      fromTarget: c.target.clone(),
      toTarget: new THREE.Vector3(...target),
      t: 0,
      dur,
    };
    invalidate();
  };

  // первый показ ЖК: камера в точке «Обзор», въезд издалека
  useEffect(() => {
    const c = controls.current;
    if (!c || !complexId) return;
    const o = PRESETS[0];
    const v = viewAt(buildings, o.az, o.el, o.k);
    const far = viewAt(buildings, o.az - 40, o.el + 14, o.k * 1.5);
    camera.position.set(...far.pos);
    c.target.set(...far.target);
    start(v.pos, v.target, 2.2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complexId, buildingsKey]);

  useEffect(() => {
    if (command) start(command.pos, command.target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command?.id]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const cancel = () => (tween.current = null);
    c.addEventListener('start', cancel);
    return () => c.removeEventListener('start', cancel);
  }, []);

  useEffect(() => {
    if (controls.current) controls.current.autoRotate = autoRotate && !wv;
    invalidate();
  }, [autoRotate, wv]);

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c || useShowcase.getState().windowView) return; // камерой управляет «Вид из окна»
    const tw = tween.current;
    if (tw) {
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const e = ease(tw.t);
      camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
      c.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
      if (tw.t >= 1) tween.current = null;
    }
    // панорамирование не уходит далеко от застройки
    const dx = c.target.x - bounds.cx;
    const dz = c.target.z - bounds.cz;
    const lim = bounds.radius + 12;
    const d = Math.hypot(dx, dz);
    if (d > lim) {
      c.target.x = bounds.cx + (dx / d) * lim;
      c.target.z = bounds.cz + (dz / d) * lim;
    }
    c.update();
    // компас: поза камеры и угол стрелки «С» (север сцены с учётом northDeg ЖК)
    camPose.pos = [camera.position.x, camera.position.y, camera.position.z];
    camPose.target = [c.target.x, c.target.y, c.target.z];
    const deg = needleAngle(camPose.pos, camPose.target, geoOfComplex(useShowcase.getState().complex).northDeg);
    if (Math.abs(deg - useShowcase.getState().compassDeg) > 0.2) useShowcase.setState({ compassDeg: deg });
    if (tween.current || c.autoRotate) invalidate();
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enabled={!wv}
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2 - 0.03}
      minDistance={9}
      maxDistance={Math.max(rig.R * 2.2, bounds.radius * 3.2)}
      autoRotateSpeed={0.7}
      zoomSpeed={0.8}
    />
  );
}
