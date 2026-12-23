/* Доступ к общему модулю 3D-вида квартиры в разрезе ZHK3D.interior (frontend-proto/js/shared/interior3d.js, подключён побочным импортом, как env3d/sun).
   Модуль — обычный скрипт под three.js r13x: берёт THREE и THREE.OrbitControls из глобальной области, поэтому кладём туда копию пространства имён three. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Group } from 'three';
import type { Building, Unit } from '../api/client';
import '@shared/roomlayout.js';
import '@shared/interior-assets.js';
import '@shared/terraces.js';
import '@shared/interior3d.js';

// модуль читает THREE лениво (при вызове build/viewer), поэтому достаточно положить его сюда при загрузке
(globalThis as unknown as { THREE: unknown }).THREE = { ...THREE, OrbitControls };

export interface InteriorOpts {
  /** «С мебелью»: пример расстановки. */
  furniture?: boolean;
  labels?: boolean;
}
export interface InteriorViewer {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  group: Group | null;
  set(o: { finish?: string; furniture?: boolean }): InteriorViewer;
  rotate(dir: 1 | -1): void;
  stats(): { geometries: number; textures: number; calls: number; triangles: number };
  render(): void;
  dispose(): number;
  readonly disposed: boolean;
}
export interface InteriorApi {
  build(unit: Unit, building: Building | null | undefined, finish: string | null, opts?: InteriorOpts): Group;
  dispose(group: Group): void;
  finishesOf(unit: Unit): string[];
  viewer(container: HTMLElement, o: { unit: Unit; building?: Building | null; finish?: string | null; furniture?: boolean; labels?: boolean; background?: string | false; onChange?: (v: InteriorViewer) => void }): InteriorViewer;
  FURNITURE: Record<string, unknown>;
}
export const interior = (): InteriorApi => (globalThis as unknown as { ZHK3D: { interior: InteriorApi } }).ZHK3D.interior;
