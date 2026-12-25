/* Инстансированные ячейки объектов (окна квартир, места паркинга): один InstancedMesh на группу,
   цвет и свечение — по ячейкам; наведение и клик определяются по instanceId. */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { invalidate, type ThreeEvent } from '@react-three/fiber';
import type { Building, Unit } from '../../api/client';
import { useShowcase } from '../store';
import { isTouchEvent, markUnitTap } from '../../lib/input';
import { emitAttribute, windowMaterial } from './materials';
import { paintUnit, type Paint } from './appearance';

export interface CellPlacement {
  position: [number, number, number];
  scale: [number, number, number];
}

interface Props {
  building: Building;
  units: Unit[];
  placements: CellPlacement[];
  /** Индекс квартиры (в units) для каждой ячейки; по умолчанию i-я ячейка — i-я квартира. У секционных корпусов окон больше, чем квартир. */
  owners?: number[];
  /** Блоки, которые не должны перекрывать ячейки при выборе мышью. */
  noShadow?: boolean;
}

const dummy = new THREE.Object3D();
const paint: Paint = { color: new THREE.Color(), emit: new THREE.Color() };

export function Cells({ building, units, placements, owners, noShadow }: Props) {
  const count = placements.length;
  const ownerOf = (i: number) => (owners ? owners[i] : i);
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.setAttribute('aEmit', emitAttribute(Math.max(1, count)));
    return g;
  }, [count]);
  const material = useMemo(() => windowMaterial(), []);
  const cellsById = useMemo(() => {
    const m = new Map<string, number[]>();
    for (let i = 0; i < count; i++) {
      const u = units[owners ? owners[i] : i];
      if (!u) continue;
      const l = m.get(u.id);
      if (l) l.push(i);
      else m.set(u.id, [i]);
    }
    return m;
  }, [units, owners, count]);

  const matchIds = useShowcase((s) => s.matchIds);
  const colorMode = useShowcase((s) => s.colorMode);
  const sunMap = useShowcase((s) => (s.mode === 'sun' ? s.sunClass : null));
  const hoverId = useShowcase((s) => s.hoverId);
  const selectedId = useShowcase((s) => s.selectedId);
  const wv = useShowcase((s) => s.windowView !== null); // «Вид из окна»: стёкла обычного цвета, без статусов и выделения
  const prev = useRef<{ hover: string | null; selected: string | null }>({ hover: null, selected: null });

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    placements.forEach((p, i) => {
      dummy.position.set(...p.position);
      dummy.scale.set(...p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
  }, [placements, count]);

  const apply = (mesh: THREE.InstancedMesh, i: number, hover: string | null, selected: string | null, matched: Set<string>, mode: typeof colorMode) => {
    const u = units[ownerOf(i)];
    paintUnit(u, wv ? { colorMode: 'plain', matched: false, hovered: false, selected: false, material: building.material } : { colorMode: mode, matched: matched.has(u.id), hovered: u.id === hover, selected: u.id === selected, material: building.material, sun: sunMap?.get(u.id) ?? null }, paint);
    mesh.setColorAt(i, paint.color);
    const emit = mesh.geometry.getAttribute('aEmit') as THREE.InstancedBufferAttribute;
    emit.setXYZ(i, paint.emit.r, paint.emit.g, paint.emit.b);
  };

  // полная перекраска: режим, фильтры, состав объектов
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < count; i++) apply(mesh, i, hoverId, selectedId, matchIds, colorMode);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    (mesh.geometry.getAttribute('aEmit') as THREE.BufferAttribute).needsUpdate = true;
    prev.current = { hover: hoverId, selected: selectedId };
    invalidate();
    // hover и selected обрабатывает следующий эффект
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [units, matchIds, colorMode, building.material, geometry, sunMap, wv]);

  // точечная перекраска: только старый и новый объект наведения/выбора
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const touched = new Set([prev.current.hover, prev.current.selected, hoverId, selectedId]);
    let any = false;
    for (const id of touched) {
      const list = id ? cellsById.get(id) : undefined;
      if (!list) continue;
      for (const i of list) apply(mesh, i, hoverId, selectedId, matchIds, colorMode);
      any = true;
    }
    prev.current = { hover: hoverId, selected: selectedId };
    if (any) {
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      (mesh.geometry.getAttribute('aEmit') as THREE.BufferAttribute).needsUpdate = true;
      invalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoverId, selectedId]);

  const setHover = useShowcase((s) => s.setHover);
  const tapUnit = useShowcase((s) => s.tapUnit);
  const idOf = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId === undefined ? undefined : units[ownerOf(e.instanceId)]?.id);

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, Math.max(1, count)]}
      frustumCulled={false}
      castShadow={!noShadow}
      onPointerMove={(e) => {
        if (isTouchEvent(e)) return; // палец: подсветка и план только по касанию (tapUnit), без hover
        const id = idOf(e);
        if (!id) return;
        e.stopPropagation();
        setHover(id, { x: e.clientX, y: e.clientY });
      }}
      onPointerOut={(e) => !isTouchEvent(e) && setHover(null)}
      onClick={(e) => {
        const id = idOf(e);
        if (!id || e.delta > 5) return;
        e.stopPropagation();
        markUnitTap();
        tapUnit(id);
      }}
    />
  );
}
